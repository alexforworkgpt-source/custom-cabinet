import { useState, type Dispatch, type SetStateAction } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type CarryOverMode, type RaffleStatus } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { Toggle } from '@/components/admin/Toggle';
import { DateTimeField } from '@/components/DateTimeField';
import { UploadIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { isFieldEditable, raffleErrorMessage } from '@/utils/raffle';
import { METHOD_LABELS } from '@/constants/paymentMethods';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { I18nTextField } from '../I18nTextField';
import type { RaffleFormState } from './raffleForm';
import { Field, Section, SwitchRow } from './ui';
import { listRaffleCarryTargets } from './carryTargets';
import { RaffleProfileFields } from './RaffleProfileFields';

interface Props {
  form: RaffleFormState;
  onChange: Dispatch<SetStateAction<RaffleFormState>>;
  onUploadPending?: (pending: boolean) => void;
  status: RaffleStatus;
  raffleId?: number;
  bannerPreview: string | null;
  onBannerPreview: (url: string | null) => void;
  realPaymentMethods: string[];
  readOnly?: boolean;
}

const DATE_FIELDS = [
  { field: 'accrual_starts_at', defaultTime: '00:00' },
  { field: 'accrual_ends_at', defaultTime: '23:59' },
  { field: 'draw_at', defaultTime: '20:00' },
] as const;

export function RaffleSettingsForm({
  form,
  onChange,
  status,
  raffleId,
  bannerPreview,
  onBannerPreview,
  realPaymentMethods,
  readOnly,
  onUploadPending,
}: Props) {
  const { t } = useTranslation();
  const canRead = usePermissionStore((s) => s.hasPermission('raffle:read'));

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof RaffleFormState>(key: K, value: RaffleFormState[K]) =>
    onChange((current) => ({ ...current, [key]: value }));
  const locked = (field: string) => readOnly || !isFieldEditable(status, field);

  const { data: targets } = useQuery({
    queryKey: ['admin-raffles', 'carry-targets', 'eligible'],
    queryFn: ({ signal }) => listRaffleCarryTargets(signal),
    enabled: canRead && !locked('carry_over_target_id'),
    select: (items) => items.filter((r) => r.id !== raffleId),
  });

  const upload = async (file: File) => {
    if (uploading || locked('banner_media_path')) return;
    const signal = tokenStorage.sessionSignal;
    setUploadError(null);
    setUploading(true);
    onUploadPending?.(true);
    try {
      const result = await adminRafflesApi.uploadBanner(file);
      if (signal.aborted) return;
      onBannerPreview(result.url);
      set('banner_media_path', result.banner_media_path);
    } catch (err) {
      if (!signal.aborted) setUploadError(raffleErrorMessage(err, t));
    } finally {
      setUploading(false);
      onUploadPending?.(false);
    }
  };

  return (
    <div className="space-y-4">
      <Section title={t('admin.raffles.form.basics')}>
        <I18nTextField
          label={t('admin.raffles.form.title')}
          value={form.title_i18n}
          onChange={(v) => set('title_i18n', v)}
          disabled={locked('title_i18n')}
          maxLength={200}
        />
        <I18nTextField
          label={t('admin.raffles.form.description')}
          value={form.description_i18n}
          onChange={(v) => set('description_i18n', v)}
          multiline
          rows={6}
          hint={t('admin.raffles.form.htmlHint')}
          disabled={locked('description_i18n')}
        />
        <I18nTextField
          label={t('admin.raffles.form.rules')}
          value={form.rules_i18n}
          onChange={(v) => set('rules_i18n', v)}
          multiline
          rows={6}
          hint={t('admin.raffles.form.htmlHint')}
          disabled={locked('rules_i18n')}
        />
        <div className="space-y-2">
          <span className="block text-sm font-medium text-dark-300">
            {t('admin.raffles.form.banner')}
          </span>
          {bannerPreview && (
            <img
              src={resolveNewsMediaUrl(bannerPreview, true)}
              alt=""
              className="aspect-[3/1] w-full max-w-md rounded-xl object-cover"
            />
          )}
          {!locked('banner_media_path') && (
            <div className="flex flex-wrap gap-2">
              <label className="btn-secondary cursor-pointer">
                <UploadIcon className="h-4 w-4" />
                {uploading ? t('common.loading') : t('admin.raffles.form.uploadBanner')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) upload(file);
                    e.target.value = '';
                  }}
                />
              </label>
              {form.banner_media_path && (
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={uploading}
                  onClick={() => {
                    set('banner_media_path', null);
                    onBannerPreview(null);
                  }}
                >
                  {t('admin.raffles.form.removeBanner')}
                </button>
              )}
            </div>
          )}
          {uploadError && (
            <p role="alert" className="text-xs text-error-400">
              {uploadError}
            </p>
          )}
        </div>
        <Field label={t('admin.raffles.form.streamUrl')}>
          <input
            className="input"
            type="url"
            placeholder="https://"
            value={form.stream_url}
            disabled={locked('stream_url')}
            onChange={(e) => set('stream_url', e.target.value)}
          />
        </Field>
      </Section>

      <Section title={t('admin.raffles.form.dates')}>
        <Field label={t('admin.raffles.form.timezone')} hint={t('admin.raffles.form.timezoneHint')}>
          <input
            className="input"
            value={form.timezone}
            disabled={locked('timezone')}
            placeholder="Europe/Moscow"
            onChange={(e) => set('timezone', e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {DATE_FIELDS.map(({ field, defaultTime }) => (
            <Field key={field} group label={t(`admin.raffles.form.${field}`)}>
              <DateTimeField
                value={form[field]}
                onChange={(v) => set(field, v)}
                disabled={locked(field)}
                defaultTime={defaultTime}
                label={t(`admin.raffles.form.${field}`)}
                placeholder={t('admin.raffles.form.pickDate')}
                timeLabel={t('admin.raffles.form.time')}
              />
            </Field>
          ))}
        </div>
        <p className="text-xs text-dark-500">
          {t('admin.raffles.form.datesInZone', { tz: form.timezone || '—' })}
        </p>
      </Section>

      <RaffleProfileFields form={form} set={set} locked={locked} />

      <Section title={t('admin.raffles.form.accrual')}>
        <SwitchRow
          label={t('admin.raffles.form.countRecurrent')}
          hint={t('admin.raffles.form.countRecurrentHint')}
        >
          <Toggle
            checked={form.count_recurrent_payments}
            disabled={locked('count_recurrent_payments')}
            aria-label={t('admin.raffles.form.countRecurrent')}
            onChange={() => set('count_recurrent_payments', !form.count_recurrent_payments)}
          />
        </SwitchRow>
        <Field
          label={t('admin.raffles.form.maxTicketsPerUser')}
          hint={t('admin.raffles.form.maxTicketsPerUserHint')}
        >
          <input
            className="input"
            inputMode="numeric"
            value={form.max_tickets_per_user}
            disabled={locked('max_tickets_per_user')}
            placeholder={t('admin.raffles.form.maxTicketsUnlimited')}
            onChange={(e) => set('max_tickets_per_user', e.target.value)}
          />
        </Field>
      </Section>

      <Section title={t('admin.raffles.form.carry')}>
        {(['carry_over_mode', 'winner_carry_over_mode'] as const).map((field) => (
          <Field key={field} label={t(`admin.raffles.form.${field}`)}>
            <select
              className="input"
              value={form[field]}
              disabled={locked(field)}
              onChange={(e) => set(field, e.target.value as CarryOverMode)}
            >
              <option value="burn">{t('admin.raffles.carryMode.burn')}</option>
              <option value="carry">{t('admin.raffles.carryMode.carry')}</option>
            </select>
          </Field>
        ))}
        <Field
          label={t('admin.raffles.form.carryTarget')}
          hint={t('admin.raffles.form.carryTargetHint')}
        >
          <select
            className="input"
            value={form.carry_over_target_id}
            disabled={locked('carry_over_target_id')}
            onChange={(e) => set('carry_over_target_id', e.target.value)}
          >
            <option value="">{t('admin.raffles.form.carryTargetNone')}</option>
            {form.carry_over_target_id &&
              !targets?.some((r) => String(r.id) === form.carry_over_target_id) && (
                <option value={form.carry_over_target_id}>#{form.carry_over_target_id}</option>
              )}
            {targets?.map((r) => (
              <option key={r.id} value={String(r.id)}>
                #{r.id} {r.title}
              </option>
            ))}
          </select>
        </Field>
        <SwitchRow label={t('admin.raffles.form.onePrizePerUser')}>
          <Toggle
            checked={form.one_prize_per_user}
            disabled={locked('one_prize_per_user')}
            aria-label={t('admin.raffles.form.onePrizePerUser')}
            onChange={() => set('one_prize_per_user', !form.one_prize_per_user)}
          />
        </SwitchRow>
      </Section>

      <Section title={t('admin.raffles.form.other')}>
        <SwitchRow label={t('admin.raffles.form.excludeAdmins')}>
          <Toggle
            checked={form.exclude_admins}
            disabled={locked('exclude_admins')}
            aria-label={t('admin.raffles.form.excludeAdmins')}
            onChange={() => set('exclude_admins', !form.exclude_admins)}
          />
        </SwitchRow>
        <SwitchRow
          label={t('admin.raffles.form.publishNumbers')}
          hint={t('admin.raffles.form.publishNumbersHint')}
        >
          <Toggle
            checked={form.publish_numbers_after_draw}
            disabled={locked('publish_numbers_after_draw')}
            aria-label={t('admin.raffles.form.publishNumbers')}
            onChange={() => set('publish_numbers_after_draw', !form.publish_numbers_after_draw)}
          />
        </SwitchRow>
        <SwitchRow label={t('admin.raffles.form.autoFreeze')}>
          <Toggle
            checked={form.auto_freeze_enabled}
            disabled={locked('auto_freeze_minutes_before_draw')}
            aria-label={t('admin.raffles.form.autoFreeze')}
            onChange={() => set('auto_freeze_enabled', !form.auto_freeze_enabled)}
          />
        </SwitchRow>
        {form.auto_freeze_enabled && (
          <Field label={t('admin.raffles.form.autoFreezeMinutes')}>
            <input
              className="input"
              inputMode="numeric"
              value={form.auto_freeze_minutes}
              disabled={locked('auto_freeze_minutes_before_draw')}
              onChange={(e) => set('auto_freeze_minutes', e.target.value)}
            />
          </Field>
        )}
        {/* Способы оплаты известны только у созданного розыгрыша. */}
        {realPaymentMethods.length > 0 && (
          <Field
            group
            label={t('admin.raffles.form.excludedMethods')}
            hint={t('admin.raffles.form.excludedMethodsHint')}
          >
            <div className="flex flex-wrap gap-2">
              {realPaymentMethods.map((method) => {
                const checked = form.excluded_payment_methods.includes(method);
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={checked}
                    disabled={locked('excluded_payment_methods')}
                    onClick={() =>
                      set(
                        'excluded_payment_methods',
                        checked
                          ? form.excluded_payment_methods.filter((m) => m !== method)
                          : [...form.excluded_payment_methods, method],
                      )
                    }
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      checked
                        ? 'border-accent-500/40 bg-accent-500/15 text-accent-400'
                        : 'border-dark-700 bg-dark-900/40 text-dark-300 hover:border-dark-600',
                    )}
                  >
                    {METHOD_LABELS[method] ?? method}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
      </Section>
    </div>
  );
}
