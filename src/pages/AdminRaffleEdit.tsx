import { useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useQueryClient, useMutation, useIsMutating } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminRaffleDetail, type RaffleWriteFields } from '@/api/raffles';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { RaffleAdminNotices } from '@/components/raffles/admin/RaffleAdminNotices';
import { RaffleCompletionAction } from '@/components/raffles/admin/RaffleCompletionAction';
import { RaffleLifecycleActions } from '@/components/raffles/admin/RaffleLifecycleActions';
import {
  RaffleEditorTabs,
  editorTabs,
  type EditorTab,
} from '@/components/raffles/admin/RaffleEditorTabs';
import { LoadError, Message, Section } from '@/components/raffles/admin/ui';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { RaffleSettingsForm } from '@/components/raffles/admin/RaffleSettingsForm';
import { PrizesEditor } from '@/components/raffles/admin/PrizesEditor';
import { NotificationsEditor } from '@/components/raffles/admin/NotificationsEditor';
import { formFromDetail, formToPayload, validateForm } from '@/components/raffles/admin/raffleForm';
import { ThresholdsEditor, newThresholdRow } from '@/components/raffles/ThresholdsEditor';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorCode } from '@/utils/api-error';
import {
  diffFields,
  kopeksToRublesInput,
  parseThresholdRows,
  raffleErrorMessage,
  type ThresholdError,
} from '@/utils/raffle';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';

type Save = () => Promise<AdminRaffleDetail>;

function Editor({
  detail,
  tab,
  setTab,
  onError,
  onSaved,
  uploading,
  setUploading,
}: {
  detail: AdminRaffleDetail;
  tab: EditorTab;
  setTab: (tab: EditorTab) => void;
  onError: (error: unknown) => Promise<void>;
  onSaved: (detail: AdminRaffleDetail) => void;
  uploading: boolean;
  setUploading: (pending: boolean) => void;
}) {
  const { t } = useTranslation();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const [initial, setInitial] = useState(() => formFromDetail(detail));
  const [form, setForm] = useState(() => formFromDetail(detail));
  const [bannerPreview, setBannerPreview] = useState(detail.banner_url);
  const [rows, setRows] = useState(() =>
    detail.thresholds.map((th) =>
      newThresholdRow(kopeksToRublesInput(th.min_amount_kopeks), String(th.tickets)),
    ),
  );
  const [rowErrors, setRowErrors] = useState<Record<string, ThresholdError>>({});
  const [prizes, setPrizes] = useState(detail.prizes);
  const [rules, setRules] = useState(detail.notification_rules);
  const mutationKey = ['admin-raffle', detail.id, 'write'];
  const busy = useIsMutating({ mutationKey }) > 0;
  const [validation, setValidation] = useState<string | null>(null);
  const pending = useRef(false);
  const earlyStage = detail.status === 'draft' || detail.status === 'active';
  const save = useMutation({
    mutationKey,
    mutationFn: ({ run, signal }: { run: Save; signal: AbortSignal }) =>
      signal.aborted ||
      tokenStorage.sessionSignal !== signal ||
      !usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit')
        ? Promise.resolve(undefined)
        : run(),
    onSuccess: (next, { signal }) => {
      if (signal.aborted || !next) return;
      setBannerPreview(next.banner_url);
      setInitial(formFromDetail(next));
      setForm(formFromDetail(next));
      setRows(
        next.thresholds.map((th) =>
          newThresholdRow(kopeksToRublesInput(th.min_amount_kopeks), String(th.tickets)),
        ),
      );
      setPrizes(next.prizes);
      setRules(next.notification_rules);
      onSaved(next);
    },
    onError: (error, { signal }) => {
      if (!signal.aborted) return onError(error);
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  const submit = (run: Save) => {
    if (!canEdit || pending.current || busy || uploading) return;
    setValidation(null);
    pending.current = true;
    save.mutate({ run, signal: tokenStorage.sessionSignal });
  };
  const submitSettings = () => {
    const invalid = validateForm(form);
    if (invalid) {
      setValidation(
        t(
          invalid === 'invalid_timezone'
            ? 'raffle.errors.invalid_timezone'
            : `admin.raffles.formError.${invalid}`,
        ),
      );
      return;
    }
    const full = formToPayload(form);
    const changes: RaffleWriteFields = diffFields(formToPayload(initial), full);
    if (changes.timezone) {
      changes.accrual_starts_at = full.accrual_starts_at;
      changes.accrual_ends_at = full.accrual_ends_at;
      changes.draw_at = full.draw_at;
    }
    if (!Object.keys(changes).length) return;
    submit(() => adminRafflesApi.update(detail.id, detail.version, changes));
  };
  const submitThresholds = () => {
    if (!earlyStage) return;
    const result = parseThresholdRows(rows);
    setRowErrors(result.errors);
    if (Object.keys(result.errors).length === 0)
      submit(() => adminRafflesApi.putThresholds(detail.id, result.items));
  };
  const submitPrizes = () => {
    if (prizes.some((prize) => !Object.values(prize.title_i18n).some((value) => value?.trim()))) {
      setValidation(t('raffle.errors.prize_title_required'));
      return;
    }
    if (
      prizes.some(
        (prize) => !Number.isInteger(prize.quantity) || prize.quantity < 1 || prize.quantity > 1000,
      )
    ) {
      setValidation(t('raffle.errors.invalid_prize_quantity'));
      return;
    }
    submit(() => adminRafflesApi.putPrizes(detail.id, prizes));
  };
  const blocked = !canEdit || busy;
  const saveButton = (run: () => void) => (
    <button
      type="button"
      className="btn-primary w-full sm:w-auto"
      disabled={blocked || uploading}
      onClick={run}
    >
      {t('common.save')}
    </button>
  );
  return (
    <div className="space-y-4">
      <RaffleEditorTabs value={tab} onChange={setTab} disabled={uploading || busy} />
      {tab === 'settings' && (
        <>
          <RaffleSettingsForm
            form={form}
            onChange={setForm}
            status={detail.status}
            raffleId={detail.id}
            bannerPreview={bannerPreview}
            onBannerPreview={setBannerPreview}
            realPaymentMethods={detail.real_payment_methods}
            readOnly={blocked}
            onUploadPending={setUploading}
          />
          {canEdit && saveButton(submitSettings)}
        </>
      )}
      {tab === 'thresholds' && (
        <Section title={t('admin.raffles.thresholds.title')}>
          <p className="text-sm text-dark-400">{t('admin.raffles.thresholds.hint')}</p>
          <ThresholdsEditor
            rows={rows}
            onChange={setRows}
            errors={rowErrors}
            disabled={blocked || !earlyStage}
          />
          {canEdit && earlyStage && saveButton(submitThresholds)}
        </Section>
      )}
      {tab === 'prizes' && (
        <section className="space-y-3">
          <PrizesEditor
            prizes={prizes}
            onChange={setPrizes}
            textsOnly={!earlyStage}
            readOnly={blocked}
          />
          {canEdit && saveButton(submitPrizes)}
        </section>
      )}
      {tab === 'notifications' && (
        <section className="space-y-3">
          <NotificationsEditor
            raffleId={detail.id}
            rules={rules}
            onChange={setRules}
            readOnly={blocked}
          />
          {canEdit &&
            saveButton(() => submit(() => adminRafflesApi.putNotifications(detail.id, rules)))}
        </section>
      )}
      {validation && <Message ok={false}>{validation}</Message>}
    </div>
  );
}

export default function AdminRaffleEdit() {
  const { t } = useTranslation();
  const location = useLocation();
  const client = useQueryClient();
  const { id, valid, data, isLoading, isError, refetch } = useAdminRaffle();
  const [tab, setTab] = useState<EditorTab>(() => {
    const wanted = (location.state as { tab?: EditorTab } | null)?.tab;
    return wanted && editorTabs.includes(wanted) ? wanted : 'settings';
  });
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const onError = async (err: unknown) => {
    setFeedback({ ok: false, text: raffleErrorMessage(err, t) });
    if (getApiErrorCode(err) === 'version_mismatch') await refetch();
  };
  const onSaved = (next: AdminRaffleDetail) => {
    client.setQueryData(['admin-raffle', id], next);
    client.invalidateQueries({ queryKey: ['admin-raffles'] });
    setFeedback({ ok: true, text: t('admin.raffles.saved') });
  };
  if (!valid) return <Message ok={false}>{t('admin.raffles.loadFailed')}</Message>;
  if (isLoading) return <Skeleton variant="card" className="h-48" />;
  if (isError || !data) return <LoadError onRetry={() => refetch()} />;
  return (
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={data.title}
        status={data.status}
        published={data.is_published}
      />
      <RaffleLifecycleActions
        key={`lifecycle:${id}`}
        raffle={data}
        disabled={uploading}
        onSaved={onSaved}
        onError={onError}
      />
      <RaffleCompletionAction key={`completion:${id}`} raffle={data} disabled={uploading} />
      <RaffleAdminNotices raffle={data} />
      {feedback && <Message ok={feedback.ok}>{feedback.text}</Message>}
      <Editor
        key={`${id}:${data.version}`}
        detail={data}
        tab={tab}
        setTab={(next) => {
          setTab(next);
          setFeedback(null);
        }}
        onError={onError}
        onSaved={onSaved}
        uploading={uploading}
        setUploading={setUploading}
      />
    </div>
  );
}
