import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminRafflesApi, type RaffleCreate } from '@/api/raffles';
import { RaffleSettingsForm } from '@/components/raffles/admin/RaffleSettingsForm';
import { emptyForm, formToPayload, validateForm } from '@/components/raffles/admin/raffleForm';
import { Message, PageHeader } from '@/components/raffles/admin/ui';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { raffleErrorMessage } from '@/utils/raffle';

export default function AdminRaffleCreate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const [form, setForm] = useState(emptyForm);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const pending = useRef(false);
  const create = useMutation({
    mutationFn: ({ data, signal }: { data: RaffleCreate; signal: AbortSignal }) =>
      signal.aborted ||
      tokenStorage.sessionSignal !== signal ||
      !usePermissionStore.getState().hasPermission('raffle:edit')
        ? Promise.resolve(undefined)
        : adminRafflesApi.create(data),
    onSuccess: (detail, { signal }) => {
      if (signal.aborted || !detail) return;
      client.setQueryData(['admin-raffle', detail.id], detail);
      client.invalidateQueries({ queryKey: ['admin-raffles'] });
      navigate(`/admin/raffles/${detail.id}`, { replace: true, state: { tab: 'thresholds' } });
    },
    onError: (err, { signal }) => {
      if (!signal.aborted) setError(raffleErrorMessage(err, t));
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  const submit = () => {
    if (!canEdit || uploading || pending.current) return;
    const invalid = validateForm(form);
    if (invalid) {
      setError(
        t(
          invalid === 'invalid_timezone'
            ? 'raffle.errors.invalid_timezone'
            : `admin.raffles.formError.${invalid}`,
        ),
      );
      return;
    }
    setError(null);
    pending.current = true;
    create.mutate({
      data: formToPayload(form) as RaffleCreate,
      signal: tokenStorage.sessionSignal,
    });
  };
  return (
    <div className="mx-auto max-w-3xl animate-fade-in space-y-6">
      <PageHeader
        title={t('admin.raffles.create')}
        subtitle={t('admin.raffles.createHint')}
        backTo="/admin/raffles"
      />
      <RaffleSettingsForm
        form={form}
        onChange={setForm}
        status="draft"
        realPaymentMethods={[]}
        readOnly={!canEdit || create.isPending}
        bannerPreview={bannerPreview}
        onBannerPreview={setBannerPreview}
        onUploadPending={setUploading}
      />
      {error && <Message ok={false}>{error}</Message>}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-secondary flex-1"
          onClick={() => navigate('/admin/raffles')}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={!canEdit || uploading || create.isPending}
          onClick={submit}
        >
          {t('admin.raffles.createSubmit')}
        </button>
      </div>
    </div>
  );
}
