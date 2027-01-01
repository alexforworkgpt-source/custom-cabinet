import { useRef, useState } from 'react';
import { useMutation, useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminRaffleDetail, type CatchUpChoiceRequired } from '@/api/raffles';
import { Button } from '@/components/primitives/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/primitives/Dialog';
import { useDialogFocusRestore } from '@/hooks/useDialogFocusRestore';
import { useTransientOverlayBackHandler } from '@/providers/TransientOverlayBackProvider';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { catchUpChoiceFromError, formatDateTime } from '@/utils/raffle';

type Action = 'publish' | 'unpublish' | 'activate' | 'cancel' | 'freeze' | 'unfreeze';
type ConfirmAction = Exclude<Action, 'publish' | 'unpublish'>;

export function RaffleLifecycleActions({
  raffle,
  disabled,
  onSaved,
  onError,
}: {
  raffle: AdminRaffleDetail;
  disabled?: boolean;
  onSaved: (detail: AdminRaffleDetail) => void;
  onError: (error: unknown) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const canDraw = usePermissionStore((s) => s.hasPermission('raffle:draw'));
  const [confirmation, setConfirmation] = useState<ConfirmAction | null>(null);
  const [choice, setChoice] = useState<CatchUpChoiceRequired | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useDialogFocusRestore(trigger);
  const pending = useRef(false);
  const dialogSignal = useRef<AbortSignal | null>(null);
  const mutationKey = ['admin-raffle', raffle.id, 'write'];
  const busy = useIsMutating({ mutationKey }) > 0;
  const close = () => {
    setConfirmation(null);
    setChoice(null);
    dialogSignal.current = null;
  };
  const mutation = useMutation({
    mutationKey,
    mutationFn: async ({
      action,
      catchUp,
      signal,
    }: {
      action: Action;
      catchUp?: boolean;
      signal: AbortSignal;
    }) => {
      if (signal.aborted || tokenStorage.sessionSignal !== signal || !allowed(action)) return;
      if (action === 'publish') return adminRafflesApi.publish(raffle.id, catchUp);
      if (action === 'freeze') {
        await adminRafflesApi.freeze(raffle.id);
        if (signal.aborted || !usePermissionStore.getState().hasPermission('raffle:read')) return;
        return adminRafflesApi.get(raffle.id);
      }
      if (action === 'unfreeze') return adminRafflesApi.unfreeze(raffle.id);
      return adminRafflesApi.transition(raffle.id, action);
    },
    onSuccess: (next, { signal }) => {
      if (signal.aborted || !next) return;
      close();
      onSaved(next);
    },
    onError: async (err, { action, signal }) => {
      if (signal.aborted) return;
      const required = action === 'publish' ? catchUpChoiceFromError(err) : null;
      if (required) {
        dialogSignal.current = signal;
        setConfirmation(null);
        setChoice(required);
        return;
      }
      close();
      await onError(err);
      if (!signal.aborted)
        await client.invalidateQueries({ queryKey: ['admin-raffle', raffle.id] });
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  const allowed = (action: Action) => {
    const state = usePermissionStore.getState();
    if (!state.hasPermission('raffle:read')) return false;
    switch (action) {
      case 'publish':
        return (
          state.hasPermission('raffle:edit') &&
          raffle.status !== 'cancelled' &&
          !raffle.is_published
        );
      case 'unpublish':
        return (
          state.hasPermission('raffle:edit') && raffle.status !== 'cancelled' && raffle.is_published
        );
      case 'activate':
        return state.hasPermission('raffle:edit') && raffle.status === 'draft';
      case 'cancel':
        return (
          state.hasPermission('raffle:edit') &&
          ['draft', 'active', 'frozen'].includes(raffle.status)
        );
      case 'freeze':
        return (
          state.hasPermission('raffle:draw') && raffle.status === 'active' && raffle.is_published
        );
      case 'unfreeze':
        return state.hasPermission('raffle:draw') && raffle.status === 'frozen';
    }
  };
  const submit = (
    action: Action,
    catchUp?: boolean,
    signal: AbortSignal | null = tokenStorage.sessionSignal,
  ) => {
    if (
      !signal ||
      signal.aborted ||
      tokenStorage.sessionSignal !== signal ||
      disabled ||
      pending.current ||
      busy ||
      !allowed(action)
    )
      return;
    pending.current = true;
    mutation.mutate({ action, catchUp, signal });
  };
  const ask = (action: ConfirmAction, event: React.MouseEvent<HTMLButtonElement>) => {
    if (!allowed(action) || disabled || busy) return;
    trigger.current = event.currentTarget;
    dialogSignal.current = tokenStorage.sessionSignal;
    setConfirmation(action);
  };
  const closeIfIdle = () => {
    if (!pending.current) close();
  };
  useTransientOverlayBackHandler(!!(choice || confirmation), closeIfIdle);
  if (!canEdit && !canDraw) return null;
  const blocking = !!disabled || busy;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 [&>button]:flex-1 sm:[&>button]:flex-none">
        {canEdit && raffle.status !== 'cancelled' && (
          <button
            type="button"
            className="btn-secondary"
            disabled={blocking}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              submit(raffle.is_published ? 'unpublish' : 'publish');
            }}
          >
            {t(
              raffle.is_published
                ? 'admin.raffles.actions.unpublish'
                : 'admin.raffles.actions.publish',
            )}
          </button>
        )}
        {canEdit && raffle.status === 'draft' && (
          <button
            type="button"
            className="btn-primary"
            disabled={blocking}
            onClick={(e) => ask('activate', e)}
          >
            {t('admin.raffles.actions.activate')}
          </button>
        )}
        {canDraw && raffle.status === 'active' && (
          <button
            type="button"
            className="btn-primary"
            disabled={blocking || !raffle.is_published}
            onClick={(e) => ask('freeze', e)}
          >
            {t('admin.raffles.actions.freeze')}
          </button>
        )}
        {canDraw && raffle.status === 'frozen' && (
          <button
            type="button"
            className="btn-secondary"
            disabled={blocking}
            onClick={(e) => ask('unfreeze', e)}
          >
            {t('admin.raffles.actions.unfreeze')}
          </button>
        )}
        {canEdit && ['draft', 'active', 'frozen'].includes(raffle.status) && (
          <button
            type="button"
            className="btn-danger"
            disabled={blocking}
            onClick={(e) => ask('cancel', e)}
          >
            {t('admin.raffles.actions.cancel')}
          </button>
        )}
      </div>
      {canDraw && raffle.status === 'active' && !raffle.is_published && (
        <p className="text-xs text-warning-400">{t('admin.raffles.draw.unpublishedFreeze')}</p>
      )}
      <Dialog
        open={!!(choice || confirmation)}
        onOpenChange={(open) => {
          if (!open) closeIfIdle();
        }}
      >
        <DialogContent {...restoreFocus} showCloseButton={!mutation.isPending}>
          {choice ? (
            <>
              <DialogHeader>
                <DialogTitle>{t('admin.raffles.catchUp.title')}</DialogTitle>
                <DialogDescription>
                  {t('admin.raffles.catchUp.question', { count: choice.missed_payments })}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 text-sm text-dark-300">
                {choice.paused_from && choice.paused_until && (
                  <p>
                    {t('admin.raffles.catchUp.window', {
                      from: formatDateTime(choice.paused_from, i18n.language),
                      to: formatDateTime(choice.paused_until, i18n.language),
                    })}
                  </p>
                )}
                <p>{t('admin.raffles.catchUp.yesHint')}</p>
                <p>{t('admin.raffles.catchUp.noHint')}</p>
              </div>
              <DialogFooter className="gap-2">
                <Button variant="ghost" disabled={mutation.isPending} onClick={closeIfIdle}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="secondary"
                  disabled={mutation.isPending || !canEdit}
                  onClick={() => submit('publish', false, dialogSignal.current)}
                >
                  {t('admin.raffles.catchUp.no')}
                </Button>
                <Button
                  disabled={mutation.isPending || !canEdit}
                  onClick={() => submit('publish', true, dialogSignal.current)}
                >
                  {t('admin.raffles.catchUp.yes')}
                </Button>
              </DialogFooter>
            </>
          ) : (
            confirmation && (
              <>
                <DialogHeader>
                  <DialogTitle>{t(`admin.raffles.actions.${confirmation}`)}</DialogTitle>
                  <DialogDescription>
                    {t(`admin.raffles.confirm.${confirmation}`)}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2">
                  <Button variant="secondary" disabled={mutation.isPending} onClick={closeIfIdle}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    disabled={mutation.isPending || !allowed(confirmation)}
                    onClick={() => submit(confirmation, undefined, dialogSignal.current)}
                  >
                    {t('common.confirm')}
                  </Button>
                </DialogFooter>
              </>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
