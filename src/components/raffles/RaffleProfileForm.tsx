import { Button } from '@/components/primitives/Button';
import { useId, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  PROFILE_FIELDS,
  rafflesApi,
  type ContactChannel,
  type ProfileField,
  type UserRaffleProfile,
  type UserProfileUpdate,
} from '@/api/raffles';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { getApiErrorCode } from '@/utils/api-error';
import { tokenStorage } from '@/utils/token';
import { useAuthStore } from '@/store/auth';

import { RaffleHtml } from './RaffleHtml';
import axios from 'axios';

type Values = Partial<Record<ProfileField, string>>;

function initialValues(profile: UserRaffleProfile): Values {
  const out: Values = {};
  for (const field of PROFILE_FIELDS) out[field] = profile.values[field] ?? '';
  return out;
}

export function RaffleProfileForm({ raffleId, owner }: { raffleId?: number; owner?: number }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const id = useId();
  function errorId(name: string) {
    return fieldErrors[name] ? `${id}-${name}-error` : undefined;
  }
  function validation(name: string) {
    return { 'aria-invalid': Boolean(fieldErrors[name]), 'aria-describedby': errorId(name) };
  }
  const {
    data: profile,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['raffle-profile', owner],
    queryFn: rafflesApi.getProfile,
    gcTime: 0,
    retry: false,
  });

  const [values, setValues] = useState<Values>({});
  const [pdConsent, setPdConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const confirming = useRef(false);
  const isCurrent = (signal: AbortSignal) =>
    !signal.aborted &&
    tokenStorage.sessionSignal === signal &&
    useAuthStore.getState().user?.id === owner;

  useEffect(() => {
    if (!profile) return;
    setValues(initialValues(profile));
    setPdConsent(Boolean(profile.pd_consent_at));
  }, [profile]);

  const enabledFields = useMemo(
    () =>
      PROFILE_FIELDS.filter(
        (field) => field !== 'preferred_contact' && profile?.fields_config[field]?.enabled,
      ),
    [profile],
  );
  const preferredEnabled = Boolean(
    profile?.fields_config.preferred_contact?.enabled && profile.contact_channels.length,
  );
  const fields = preferredEnabled
    ? [...enabledFields, 'preferred_contact' as const]
    : enabledFields;
  // Текст согласия — общая юридическая страница; старый бэкенд отдавал его только в raffles_rules.
  const consentText =
    profile?.pd_consent_text ??
    profile?.raffles_rules.find((r) => r.raffle_id === raffleId)?.pd_consent_text ??
    profile?.raffles_rules.find((r) => r.pd_consent_text)?.pd_consent_text ??
    null;

  const invalidate = () => {
    for (const key of ['raffles', 'raffles-summary', 'raffle', 'raffle-tickets'])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };

  const save = useMutation({
    gcTime: 0,
    mutationFn: ({ payload, signal }: { payload: UserProfileUpdate; signal: AbortSignal }) =>
      isCurrent(signal) ? rafflesApi.saveProfile(payload, signal) : Promise.resolve(undefined),
    onSuccess: async (updated, { signal }) => {
      if (!updated || !isCurrent(signal)) return;
      await queryClient.cancelQueries({ queryKey: ['raffle-profile', owner] });
      if (!isCurrent(signal)) return;
      queryClient.setQueryData<UserRaffleProfile>(
        ['raffle-profile', owner],
        (prev) => prev && updated,
      );
      setSaved(true);
      invalidate();
    },
    onError: (err, { signal }) => {
      if (!isCurrent(signal)) return;
      if (getApiErrorCode(err) === 'invalid_field' && axios.isAxiosError(err)) {
        const detail = err.response?.data?.detail as
          | { field?: string; reason?: string }
          | undefined;
        if (detail?.field && fields.some((field) => field === detail.field)) {
          setFieldErrors({
            [detail.field]: t(`raffle.profile.fieldError.${detail.reason ?? 'invalid'}`, {
              defaultValue: t('raffle.profile.fieldError.invalid'),
            }),
          });
          return;
        }
      }
      setFormError(t('raffle.errors.unknown'));
    },
  });

  const remove = useMutation({
    gcTime: 0,
    mutationFn: async (signal: AbortSignal) => {
      if (!isCurrent(signal)) return false;
      await rafflesApi.deleteProfile(signal);
      return true;
    },
    onSuccess: async (removed, signal) => {
      if (!removed || !isCurrent(signal)) return;
      await queryClient.cancelQueries({ queryKey: ['raffle-profile', owner] });
      if (!isCurrent(signal)) return;
      save.reset();
      setSaved(false);
      setFieldErrors({});
      setFormError(null);
      setValues({});
      setPdConsent(false);
      queryClient.setQueryData<UserRaffleProfile>(
        ['raffle-profile', owner],
        (old) => old && { ...old, exists: false, values: {}, pd_consent_at: null },
      );
      invalidate();
    },
    onError: (_err, signal) => {
      if (isCurrent(signal)) setFormError(t('raffle.errors.unknown'));
    },
  });

  if (isError && !profile) return <p role="alert">{t('common.error')}</p>;
  if (isLoading || !profile) {
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-2/3" />
      </SkeletonGroup>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const signal = tokenStorage.sessionSignal;
    if (!isCurrent(signal) || confirming.current || save.isPending || remove.isPending) return;
    setSaved(false);
    setFormError(null);
    const errors: Partial<Record<string, string>> = {};
    for (const field of fields) {
      if (profile.fields_config[field]?.required && !(values[field] ?? '').trim()) {
        errors[field] = t('raffle.profile.fieldError.required');
      }
    }
    if (!pdConsent) errors.pd_consent = t('raffle.profile.consentRequired');
    setFieldErrors(errors);
    if (Object.keys(errors).length === 0) {
      const payload: Partial<Record<ProfileField, string | null>> = {};
      for (const field of fields) {
        const value = (values[field] ?? '').trim();
        payload[field] = value || null;
      }
      save.mutate({ payload: { values: payload, pd_consent: pdConsent }, signal });
    }
  };

  const confirmDelete = async () => {
    if (confirming.current || save.isPending || remove.isPending) return;
    const signal = tokenStorage.sessionSignal;
    if (!isCurrent(signal)) return;
    confirming.current = true;
    try {
      if ((await dialog.confirm(t('raffle.profile.deleteConfirm'))) && isCurrent(signal))
        remove.mutate(signal);
    } finally {
      confirming.current = false;
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        {enabledFields.map((field) => (
          <label key={field} className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t(`raffle.profile.fields.${field}`)}
              {profile.fields_config[field]?.required && <span className="text-error-400"> *</span>}
            </span>
            <input
              className="input"
              name={field}
              {...validation(field)}
              value={values[field] ?? ''}
              inputMode={field === 'phone' || field === 'whatsapp' ? 'tel' : undefined}
              autoComplete={
                field === 'last_name'
                  ? 'family-name'
                  : field === 'first_name'
                    ? 'given-name'
                    : field === 'middle_name'
                      ? 'additional-name'
                      : field === 'phone'
                        ? 'tel'
                        : 'off'
              }
              placeholder={t(`raffle.profile.placeholders.${field}`)}
              onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
            />
            {fieldErrors[field] && (
              <span role="alert" id={errorId(field)} className="mt-1 block text-xs text-error-400">
                {fieldErrors[field]}
              </span>
            )}
          </label>
        ))}
        {preferredEnabled && (
          <label className="block">
            <span className="mb-1 block text-sm text-dark-200">
              {t('raffle.profile.fields.preferred_contact')}
              {profile.fields_config.preferred_contact?.required && (
                <span className="text-error-400"> *</span>
              )}
            </span>
            <select
              className="input"
              {...validation('preferred_contact')}
              value={values.preferred_contact ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, preferred_contact: e.target.value }))}
            >
              <option value="">{t('raffle.profile.noPreference')}</option>
              {profile.contact_channels.map((channel: ContactChannel) => (
                <option key={channel} value={channel}>
                  {t(`raffle.contact.${channel}`)}
                </option>
              ))}
            </select>
            {fieldErrors.preferred_contact && (
              <span
                role="alert"
                id={errorId('preferred_contact')}
                className="mt-1 block text-xs text-error-400"
              >
                {fieldErrors.preferred_contact}
              </span>
            )}
          </label>
        )}
      </div>

      <div className="space-y-2 rounded-2xl bg-dark-800/50 p-4">
        {consentText ? (
          <RaffleHtml html={consentText} className="text-xs text-dark-300" />
        ) : (
          <p className="text-xs text-dark-300">{t('raffle.profile.consentDefault')}</p>
        )}
        <label className="flex items-start gap-2 text-sm text-dark-100">
          <input
            type="checkbox"
            className="mt-0.5"
            {...validation('pd_consent')}
            checked={pdConsent}
            onChange={(e) => setPdConsent(e.target.checked)}
          />
          <span>{t('raffle.profile.consent')}</span>
        </label>
        {fieldErrors.pd_consent && (
          <p role="alert" id={errorId('pd_consent')} className="text-xs text-error-400">
            {fieldErrors.pd_consent}
          </p>
        )}
      </div>

      {formError && (
        <p role="alert" className="text-sm text-error-400">
          {formError}
        </p>
      )}
      {saved && !save.isPending && (
        <p role="status" className="text-sm text-success-400">
          {t('raffle.profile.saved')}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          className="touch-target"
          aria-label={t('raffle.profile.save')}
          loading={save.isPending}
          disabled={remove.isPending}
        >
          {t('raffle.profile.save')}
        </Button>
        {profile.exists && (
          <Button
            type="button"
            variant="destructive"
            className="touch-target"
            disabled={remove.isPending || save.isPending}
            onClick={confirmDelete}
          >
            {t('raffle.profile.delete')}
          </Button>
        )}
      </div>
    </form>
  );
}
