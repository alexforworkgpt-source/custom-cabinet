import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PROFILE_FIELDS, type ProfileMode } from '@/api/raffles';
import { Toggle } from '@/components/admin/Toggle';
import { usePermissionStore } from '@/store/permissions';
import type { RaffleFormState } from './raffleForm';
import { Field, Section } from './ui';

export function RaffleProfileFields({
  form,
  set,
  locked,
}: {
  form: RaffleFormState;
  set: <K extends keyof RaffleFormState>(key: K, value: RaffleFormState[K]) => void;
  locked: (field: string) => boolean;
}) {
  const { t } = useTranslation();
  const canReadConsent = usePermissionStore((s) => s.hasPermission('info_pages:read'));
  const setField = (
    field: (typeof PROFILE_FIELDS)[number],
    key: 'enabled' | 'required',
    v: boolean,
  ) => {
    const current = form.profile_fields[field];
    const next = { ...current, [key]: v };
    if (key === 'enabled' && !v) next.required = false;
    if (key === 'required' && v) next.enabled = true;
    set('profile_fields', { ...form.profile_fields, [field]: next });
  };

  return (
    <Section title={t('admin.raffles.form.profile')}>
      <Field
        label={t('admin.raffles.form.profileMode')}
        hint={t(`admin.raffles.profileModeHint.${form.profile_mode}`)}
      >
        <select
          className="input"
          value={form.profile_mode}
          disabled={locked('profile_mode')}
          onChange={(e) => set('profile_mode', e.target.value as ProfileMode)}
        >
          {(['none', 'before_draw', 'at_handover'] as const).map((mode) => (
            <option key={mode} value={mode}>
              {t(`admin.raffles.profileMode.${mode}`)}
            </option>
          ))}
        </select>
      </Field>
      {form.profile_mode !== 'none' && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-dark-500">
              <tr>
                <th className="py-1 text-start font-medium">{t('admin.raffles.form.field')}</th>
                <th className="py-1 text-center font-medium">{t('admin.raffles.form.enabled')}</th>
                <th className="py-1 text-center font-medium">{t('admin.raffles.form.required')}</th>
              </tr>
            </thead>
            <tbody>
              {PROFILE_FIELDS.map((field) => (
                <tr key={field} className="border-t border-dark-700">
                  <td className="py-1 text-dark-100">{t(`raffle.profile.fields.${field}`)}</td>
                  <td className="py-1">
                    <div className="flex justify-center">
                      <Toggle
                        checked={form.profile_fields[field].enabled}
                        disabled={locked('profile_fields')}
                        aria-label={`${t(`raffle.profile.fields.${field}`)}: ${t('admin.raffles.form.enabled')}`}
                        onChange={() =>
                          setField(field, 'enabled', !form.profile_fields[field].enabled)
                        }
                      />
                    </div>
                  </td>
                  <td className="py-1">
                    <div className="flex justify-center">
                      <Toggle
                        checked={form.profile_fields[field].required}
                        disabled={locked('profile_fields')}
                        aria-label={`${t(`raffle.profile.fields.${field}`)}: ${t('admin.raffles.form.required')}`}
                        onChange={() =>
                          setField(field, 'required', !form.profile_fields[field].required)
                        }
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form.profile_mode !== 'none' && (
        <p className="text-xs text-dark-500">
          {t('admin.raffles.form.consentPageHint')}{' '}
          {canReadConsent && (
            <Link
              to="/admin/legal-pages?tab=raffleConsent"
              className="text-accent-400 underline-offset-2 hover:underline"
            >
              {t('admin.raffles.form.consentPageLink')}
            </Link>
          )}
        </p>
      )}
    </Section>
  );
}
