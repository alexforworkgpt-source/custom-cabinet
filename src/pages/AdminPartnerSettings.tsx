import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { partnerApi, type PartnerSettingsUpdate } from '../api/partners';
import { AdminBackButton, backTo } from '../components/admin';
import { toNumber } from '../utils/inputHelpers';
import { omitEnvLocked } from '../utils/envLockedSettings';
import { SettingsIcon } from '@/components/icons';
import { EnvLockedBadge } from '@/components/admin/EnvLockedBadge';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';

type NumberOrEmpty = number | '';
const limits = [
  { field: 'withdrawal_earning_hold_days', label: 'earningHoldDays', max: 365 },
  { field: 'withdrawal_risk_confirm_threshold', label: 'riskConfirmThreshold', max: 100 },
] as const;

export default function AdminPartnerSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const {
    data: settings,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['partner-settings'],
    queryFn: partnerApi.getPartnerSettings,
  });
  const envLocked = new Set(settings?.env_locked ?? []);

  const [formData, setFormData] = useState<{
    referral_program_enabled: boolean;
    partner_section_visible: boolean;
    withdrawal_enabled: boolean;
    withdrawal_min_amount_kopeks: NumberOrEmpty;
    withdrawal_cooldown_days: NumberOrEmpty;
    withdrawal_requisites_text: string;
    withdrawal_earning_hold_days: NumberOrEmpty;
    withdrawal_risk_confirm_threshold: NumberOrEmpty;
  }>({
    referral_program_enabled: true,
    partner_section_visible: true,
    withdrawal_enabled: false,
    withdrawal_min_amount_kopeks: 100000,
    withdrawal_cooldown_days: 30,
    withdrawal_requisites_text: '',
    withdrawal_earning_hold_days: '',
    withdrawal_risk_confirm_threshold: '',
  });

  useEffect(() => {
    if (settings) {
      setFormData({
        referral_program_enabled: settings.referral_program_enabled,
        partner_section_visible: settings.partner_section_visible,
        withdrawal_enabled: settings.withdrawal_enabled,
        withdrawal_min_amount_kopeks: settings.withdrawal_min_amount_kopeks,
        withdrawal_cooldown_days: settings.withdrawal_cooldown_days,
        withdrawal_requisites_text: settings.withdrawal_requisites_text,
        withdrawal_earning_hold_days: settings.withdrawal_earning_hold_days ?? '',
        withdrawal_risk_confirm_threshold: settings.withdrawal_risk_confirm_threshold ?? '',
      });
    }
  }, [settings]);

  const updateMutation = useMutation({
    mutationFn: async (update: PartnerSettingsUpdate) => {
      await partnerApi.updatePartnerSettings(update);
      return partnerApi.getPartnerSettings();
    },
    onSuccess: (confirmedSettings) => {
      queryClient.setQueryData(['partner-settings'], confirmedSettings);
      queryClient.invalidateQueries({ queryKey: ['referral-terms'] });
      navigate('/admin/partners');
    },
  });

  // Validation
  const isMinAmountValid =
    formData.withdrawal_min_amount_kopeks !== '' &&
    formData.withdrawal_min_amount_kopeks >= 0 &&
    formData.withdrawal_min_amount_kopeks <= 100_000_000;
  const isCooldownValid =
    formData.withdrawal_cooldown_days !== '' &&
    formData.withdrawal_cooldown_days >= 0 &&
    formData.withdrawal_cooldown_days <= 365;
  const supported = limits.every(({ field }) => typeof settings?.[field] === 'number');
  const validLimit = (field: (typeof limits)[number]['field'], max: number) => {
    const value = formData[field];
    return (
      envLocked.has(field) ||
      (value !== '' && Number.isInteger(value) && value >= 0 && value <= max)
    );
  };
  const validLimits = !supported || limits.every(({ field, max }) => validLimit(field, max));
  const isValid =
    !formData.withdrawal_enabled || (isMinAmountValid && isCooldownValid && validLimits);

  const handleSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!isValid) return;
    const update: PartnerSettingsUpdate = {
      referral_program_enabled: formData.referral_program_enabled,
      partner_section_visible: formData.partner_section_visible,
      withdrawal_enabled: formData.withdrawal_enabled,
    };
    if (formData.withdrawal_enabled) {
      update.withdrawal_min_amount_kopeks = toNumber(formData.withdrawal_min_amount_kopeks, 100000);
      update.withdrawal_cooldown_days = toNumber(formData.withdrawal_cooldown_days, 30);
      update.withdrawal_requisites_text = formData.withdrawal_requisites_text;
      if (supported)
        for (const { field } of limits) {
          const value = formData[field];
          if (value !== '') update[field] = value;
        }
    }
    updateMutation.mutate(omitEnvLocked(update, envLocked));
  };

  if (isLoading) {
    return (
      <PageSkeleton variant="admin" leading={2} titleWidth="w-56" className="space-y-6">
        <Skeleton variant="card" className="h-96" />
      </PageSkeleton>
    );
  }

  if (error) {
    return (
      <div className="animate-fade-in">
        <div className="mb-6 flex items-center gap-3">
          <AdminBackButton to="/admin/partners" />
          <h1 className="text-xl font-semibold text-dark-100">{t('admin.partners.settings')}</h1>
        </div>
        <div className="rounded-xl border border-error-500/30 bg-error-500/10 p-6 text-center">
          <p className="text-error-400">{t('admin.partners.settingsLoadError')}</p>
          <button
            onClick={() => navigate('/admin/partners')}
            className="mt-4 text-sm text-dark-400 hover:text-dark-200"
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <AdminBackButton to="/admin/partners" />
        <div className="rounded-lg bg-accent-500/20 p-2 text-accent-400">
          <SettingsIcon className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-dark-100">{t('admin.partners.settings')}</h1>
          <p className="text-sm text-dark-400">{t('admin.partners.settingsSubtitle')}</p>
        </div>
      </div>

      {/* Уровни наград живут в своей таблице, а не в настройках выше: их
          настройка — отдельный экран с собственной моделью данных. */}
      <button
        type="button"
        onClick={() => navigate('/admin/partners/referral-levels', backTo(location))}
        className="card mb-6 flex w-full items-center justify-between text-left transition-colors hover:border-accent-500/40"
      >
        <div>
          <div className="font-medium text-dark-100">{t('admin.referralLevels.title')}</div>
          <div className="text-sm text-dark-500">{t('admin.referralLevels.subtitle')}</div>
        </div>
        <span aria-hidden="true" className="text-dark-500">
          →
        </span>
      </button>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Referral Program Section */}
        <div className="card">
          <h3 className="mb-4 text-lg font-semibold text-dark-100">
            {t('admin.partners.settingsSection.referralProgram')}
          </h3>

          {/* Program Enabled */}
          <div className="mb-4">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={formData.referral_program_enabled}
                disabled={envLocked.has('referral_program_enabled')}
                onChange={(e) =>
                  setFormData({ ...formData, referral_program_enabled: e.target.checked })
                }
                className="h-5 w-5 rounded border-dark-700 bg-dark-800 text-accent-500 focus:ring-2 focus:ring-accent-500 focus:ring-offset-0"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 font-medium text-dark-100">
                  {t('admin.partners.settingsFields.programEnabled')}
                  {envLocked.has('referral_program_enabled') && <EnvLockedBadge />}
                </div>
                <div className="text-sm text-dark-500">
                  {t('admin.partners.settingsFields.programEnabledDesc')}
                </div>
              </div>
            </label>
          </div>

          {/* Partner Section Visible */}
          <div>
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={formData.partner_section_visible}
                disabled={envLocked.has('partner_section_visible')}
                onChange={(e) =>
                  setFormData({ ...formData, partner_section_visible: e.target.checked })
                }
                className="h-5 w-5 rounded border-dark-700 bg-dark-800 text-accent-500 focus:ring-2 focus:ring-accent-500 focus:ring-offset-0"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 font-medium text-dark-100">
                  {t('admin.partners.settingsFields.partnerVisible')}
                  {envLocked.has('partner_section_visible') && <EnvLockedBadge />}
                </div>
                <div className="text-sm text-dark-500">
                  {t('admin.partners.settingsFields.partnerVisibleDesc')}
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Withdrawal Settings Section */}
        <div className="card">
          <h3 className="mb-4 text-lg font-semibold text-dark-100">
            {t('admin.partners.settingsSection.withdrawalSettings')}
          </h3>

          {/* Withdrawal Enabled */}
          <div className="mb-6">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={formData.withdrawal_enabled}
                disabled={envLocked.has('withdrawal_enabled')}
                onChange={(e) => setFormData({ ...formData, withdrawal_enabled: e.target.checked })}
                className="h-5 w-5 rounded border-dark-700 bg-dark-800 text-accent-500 focus:ring-2 focus:ring-accent-500 focus:ring-offset-0"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 font-medium text-dark-100">
                  {t('admin.partners.settingsFields.withdrawalEnabled')}
                  {envLocked.has('withdrawal_enabled') && <EnvLockedBadge />}
                </div>
                <div className="text-sm text-dark-500">
                  {t('admin.partners.settingsFields.withdrawalEnabledDesc')}
                </div>
              </div>
            </label>
          </div>

          {/* Min Amount */}
          <div className="mb-4">
            <label className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-dark-300">
              {t('admin.partners.settingsFields.minAmount')}
              {envLocked.has('withdrawal_min_amount_kopeks') && <EnvLockedBadge />}
            </label>
            <input
              type="number"
              min={0}
              max={100000000}
              value={formData.withdrawal_min_amount_kopeks}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '')
                  return setFormData({ ...formData, withdrawal_min_amount_kopeks: '' });
                const num = parseInt(val, 10);
                if (!Number.isNaN(num))
                  setFormData({ ...formData, withdrawal_min_amount_kopeks: num });
              }}
              className="input"
              disabled={
                !formData.withdrawal_enabled || envLocked.has('withdrawal_min_amount_kopeks')
              }
            />
            <p className="mt-1 text-xs text-dark-500">
              {t('admin.partners.settingsFields.minAmountDesc')}
            </p>
          </div>

          {/* Cooldown Days */}
          <div className="mb-4">
            <label className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-dark-300">
              {t('admin.partners.settingsFields.cooldownDays')}
              {envLocked.has('withdrawal_cooldown_days') && <EnvLockedBadge />}
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={formData.withdrawal_cooldown_days}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') return setFormData({ ...formData, withdrawal_cooldown_days: '' });
                const num = parseInt(val, 10);
                if (!Number.isNaN(num)) setFormData({ ...formData, withdrawal_cooldown_days: num });
              }}
              className="input"
              disabled={!formData.withdrawal_enabled || envLocked.has('withdrawal_cooldown_days')}
            />
            <p className="mt-1 text-xs text-dark-500">
              {t('admin.partners.settingsFields.cooldownDaysDesc')}
            </p>
          </div>

          {supported &&
            limits.map(({ field, label, max }) => (
              <div key={field} className="mb-4">
                <label
                  htmlFor={`ps-${label}`}
                  className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-dark-300"
                >
                  {t(`admin.partners.settingsFields.${label}`)}
                  {envLocked.has(field) && <EnvLockedBadge />}
                </label>
                <input
                  id={`ps-${label}`}
                  aria-describedby={`ps-${label}-hint`}
                  required
                  aria-invalid={formData.withdrawal_enabled && !validLimit(field, max)}
                  type="number"
                  min={0}
                  max={max}
                  value={formData[field]}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      [field]: e.target.value === '' ? '' : e.target.valueAsNumber,
                    })
                  }
                  className="input"
                  disabled={!formData.withdrawal_enabled || envLocked.has(field)}
                />
                <p id={`ps-${label}-hint`} className="mt-1 text-xs text-dark-500">
                  {t(`admin.partners.settingsFields.${label}Desc`)}
                </p>
              </div>
            ))}
          {/* Requisites Text */}
          <div>
            <label className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-dark-300">
              {t('admin.partners.settingsFields.requisitesText')}
              {envLocked.has('withdrawal_requisites_text') && <EnvLockedBadge />}
            </label>
            <textarea
              value={formData.withdrawal_requisites_text}
              onChange={(e) =>
                setFormData({ ...formData, withdrawal_requisites_text: e.target.value })
              }
              className="input min-h-[80px] w-full"
              maxLength={2000}
              disabled={!formData.withdrawal_enabled || envLocked.has('withdrawal_requisites_text')}
              placeholder={t('admin.partners.settingsFields.requisitesTextPlaceholder')}
            />
            <p className="mt-1 text-xs text-dark-500">
              {t('admin.partners.settingsFields.requisitesTextDesc')}
            </p>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin/partners')}
            className="btn-secondary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!isValid || updateMutation.isPending}
            className="btn-primary"
          >
            {updateMutation.isPending ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                {t('common.saving')}
              </span>
            ) : (
              t('common.save')
            )}
          </button>
        </div>

        {updateMutation.isError && (
          <div className="rounded-lg border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400">
            {t('admin.partners.settingsUpdateError')}
          </div>
        )}
      </form>
    </div>
  );
}
