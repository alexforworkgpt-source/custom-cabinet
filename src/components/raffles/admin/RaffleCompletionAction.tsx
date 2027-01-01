import { useEffect, useRef, useState } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminRaffleDetail } from '@/api/raffles';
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
import { usePermissionStore } from '@/store/permissions';
import { completionMessage, raffleErrorMessage } from '@/utils/raffle';
import { tokenStorage } from '@/utils/token';
import { Field, Message } from './ui';
import { listRaffleCarryTargets } from './carryTargets';

export function RaffleCompletionAction({
  raffle,
  disabled,
}: {
  raffle: AdminRaffleDetail;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useDialogFocusRestore(trigger);
  const pending = useRef(false);
  const openingSignal = useRef<AbortSignal | null>(null);
  const key = ['admin-raffle', raffle.id];
  const mutationKey = [...key, 'write'];
  const busy = useIsMutating({ mutationKey }) > 0;
  const carryAllowed =
    raffle.carry_over_mode === 'carry' || raffle.winner_carry_over_mode === 'carry';
  // Bot resolves a null request target to the configured target.
  // Burning without a target is only an option when there is no configured target.
  const hasConfiguredTarget = raffle.carry_over_target_id != null;
  const showTargetChoice = carryAllowed || hasConfiguredTarget;
  const canComplete = canEdit && raffle.status === 'frozen';
  useEffect(() => {
    if (!canComplete) setOpen(false);
  }, [canComplete]);
  const targets = useQuery({
    queryKey: ['admin-raffles', 'carry-targets', 'eligible'],
    queryFn: ({ signal }) => listRaffleCarryTargets(signal),
    enabled: open && canComplete && showTargetChoice,
    staleTime: 0,
    select: (items) => items.filter((item) => item.id !== raffle.id),
  });
  const selected = targets.data?.find((item) => String(item.id) === selection);
  const selectionValid =
    (!hasConfiguredTarget && selection === '') ||
    (!!selected && !targets.isError && !targets.isFetching);
  const allowed = () => {
    const current = client.getQueryData<AdminRaffleDetail>(key);
    return (
      usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit') &&
      current?.status === 'frozen'
    );
  };
  const mutation = useMutation({
    mutationKey,
    mutationFn: async ({ target, signal }: { target: number | null; signal: AbortSignal }) => {
      const current = client.getQueryData<AdminRaffleDetail>(key);
      if (
        signal.aborted ||
        !allowed() ||
        (target === null && current?.carry_over_target_id != null)
      )
        return;
      return adminRafflesApi.complete(raffle.id, target);
    },
    onSuccess: async (result, { signal }) => {
      if (!result || signal.aborted) return;
      setOpen(false);
      setFeedback({ ok: true, text: completionMessage(result, t) });
      client.setQueryData<AdminRaffleDetail>(
        key,
        (current) => current && { ...current, status: result.status },
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['admin-raffles'] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-winners', raffle.id] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-log', raffle.id] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-live', raffle.id] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-stats', raffle.id] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-participants', raffle.id] }),
        client.invalidateQueries({ queryKey: ['admin-raffle-accruals', raffle.id] }),
        client.invalidateQueries({ queryKey: ['raffles'] }),
        client.invalidateQueries({ queryKey: ['raffles-summary'] }),
        client.invalidateQueries({ queryKey: ['raffle', raffle.id] }),
        client.invalidateQueries({ queryKey: ['raffle-tickets', raffle.id] }),
      ]);
    },
    onError: async (err, { signal }) => {
      if (signal.aborted) return;
      setOpen(false);
      setFeedback({ ok: false, text: raffleErrorMessage(err, t) });
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['admin-raffles', 'carry-targets'] }),
      ]);
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  const ask = () => {
    if (disabled || busy || pending.current || !allowed()) return;
    openingSignal.current = tokenStorage.sessionSignal;
    setSelection(raffle.carry_over_target_id != null ? String(raffle.carry_over_target_id) : '');
    setOpen(true);
  };
  const submit = () => {
    const signal = openingSignal.current;
    if (
      !signal ||
      signal.aborted ||
      !open ||
      !selectionValid ||
      disabled ||
      pending.current ||
      client.isMutating({ mutationKey }) > 0 ||
      !allowed()
    )
      return;
    pending.current = true;
    setFeedback(null);
    mutation.mutate({ target: showTargetChoice ? (selected?.id ?? null) : null, signal });
  };
  const closeIfIdle = () => {
    if (!pending.current) setOpen(false);
  };
  useTransientOverlayBackHandler(open && canComplete, closeIfIdle);
  if (!canEdit || (!canComplete && !feedback)) return null;
  return (
    <div className="space-y-3">
      {canComplete && (
        <button
          ref={trigger}
          type="button"
          className="btn-primary w-full sm:w-auto"
          disabled={disabled || busy}
          onClick={ask}
        >
          {t('admin.raffles.actions.complete')}
        </button>
      )}
      {feedback && <Message ok={feedback.ok}>{feedback.text}</Message>}
      <Dialog
        open={open && canComplete}
        onOpenChange={(value) => {
          if (!value) closeIfIdle();
        }}
      >
        <DialogContent {...restoreFocus} showCloseButton={!mutation.isPending}>
          <DialogHeader>
            <DialogTitle>{t('admin.raffles.actions.complete')}</DialogTitle>
            <DialogDescription>{t('admin.raffles.confirm.complete')}</DialogDescription>
          </DialogHeader>
          {showTargetChoice ? (
            <Field
              label={t('admin.raffles.form.carryTarget')}
              hint={t('admin.raffles.form.carryTargetHint')}
            >
              <select
                className="input"
                value={selection}
                disabled={mutation.isPending}
                onChange={(e) => setSelection(e.target.value)}
              >
                {!hasConfiguredTarget && (
                  <option value="">{t('admin.raffles.form.carryTargetNone')}</option>
                )}
                {selection && !selected && (
                  <option value={selection} disabled>
                    #{selection}
                  </option>
                )}
                {targets.data?.map((item) => (
                  <option key={item.id} value={String(item.id)}>
                    #{item.id} {item.title}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <p className="text-sm text-dark-300">{t('admin.raffles.form.carryTargetNone')}</p>
          )}
          {hasConfiguredTarget && (
            <p className="text-sm text-dark-300">{t('admin.raffles.completeSavedTargetHint')}</p>
          )}
          {hasConfiguredTarget && !carryAllowed && (
            <p className="text-sm text-dark-300">{t('admin.raffles.completeBurnModesHint')}</p>
          )}
          {showTargetChoice && targets.isError && (
            <p role="alert" className="text-sm text-error-400">
              {t('admin.raffles.loadFailed')}
            </p>
          )}
          {showTargetChoice && targets.isFetching && (
            <p role="status" className="text-sm text-dark-400">
              {t('common.loading')}
            </p>
          )}
          {showTargetChoice &&
            !targets.isFetching &&
            !targets.isError &&
            selection &&
            !selected && (
              <p role="alert" className="text-sm text-error-400">
                {t('raffle.errors.carry_over_target_invalid')}
              </p>
            )}
          <DialogFooter className="gap-2">
            <Button variant="secondary" disabled={mutation.isPending} onClick={closeIfIdle}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={mutation.isPending || !selectionValid || !canComplete || disabled}
              onClick={submit}
            >
              {t('common.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
