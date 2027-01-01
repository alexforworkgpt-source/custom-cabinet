import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { tokenStorage } from '@/utils/token';
import { usePermissionStore } from '@/store/permissions';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type NotificationEventKey, type NotificationRule } from '@/api/raffles';
import { Toggle } from '@/components/admin/Toggle';
import { PlusIcon, SendIcon, TrashIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { raffleErrorMessage } from '@/utils/raffle';
import { I18nTextField } from '../I18nTextField';
import { CARD, Field } from './ui';

const REMINDER_OFFSETS = [5, 3, 1, 0];
const PLACEHOLDERS =
  '{name} {raffle_title} {tickets_count} {active_tickets_count} {draw_date} {draw_time} {days_left} {stream_url} {raffle_url} {profile_url} {numbers}';

interface Props {
  raffleId: number;
  rules: NotificationRule[];
  onChange: (rules: NotificationRule[]) => void;
  readOnly?: boolean;
}

export function NotificationsEditor({ raffleId, rules, onChange, readOnly }: Props) {
  const { t } = useTranslation();
  const sending = useRef(false);
  const [testResult, setTestResult] = useState<Record<string, string>>({});
  const update = (index: number, patch: Partial<NotificationRule>) =>
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const usedOffsets = new Set(
    rules.filter((r) => r.event_key === 'reminder').map((r) => r.offset_days),
  );
  const freeOffset = REMINDER_OFFSETS.find((o) => !usedOffsets.has(o));

  const test = useMutation({
    mutationKey: ['admin-raffle', raffleId, 'write'],
    mutationFn: ({
      eventKey,
      offset,
      signal,
    }: {
      eventKey: NotificationEventKey;
      offset: number;
      signal: AbortSignal;
    }) =>
      signal.aborted ||
      tokenStorage.sessionSignal !== signal ||
      !usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit')
        ? Promise.resolve(undefined)
        : adminRafflesApi.testNotification(raffleId, eventKey, offset),
    onSuccess: (result, { eventKey, offset, signal }) => {
      if (signal.aborted || !result) return;
      const text = Object.entries(result)
        .map(([channel, status]) => `${channel}: ${status}`)
        .join(', ');
      setTestResult((s) => ({
        ...s,
        [`${eventKey}:${offset}`]: text || t('admin.raffles.notifications.testSent'),
      }));
    },
    onError: (err, { eventKey, offset, signal }) => {
      if (!signal.aborted)
        setTestResult((s) => ({ ...s, [`${eventKey}:${offset}`]: raffleErrorMessage(err, t) }));
    },
    onSettled: () => {
      sending.current = false;
    },
  });
  const sendTest = (eventKey: NotificationEventKey, offset: number) => {
    if (
      readOnly ||
      sending.current ||
      !usePermissionStore.getState().hasAllPermissions('raffle:read', 'raffle:edit')
    )
      return;
    sending.current = true;
    setTestResult((s) => ({ ...s, [`${eventKey}:${offset}`]: t('common.loading') }));
    test.mutate({ eventKey, offset, signal: tokenStorage.sessionSignal });
  };

  return (
    <div className="space-y-3">
      <p className="break-words text-xs text-dark-500">
        {t('admin.raffles.notifications.placeholders', { list: PLACEHOLDERS })}
      </p>
      {rules.map((rule, index) => {
        const isReminder = rule.event_key === 'reminder';
        const resultKey = `${rule.event_key}:${rule.offset_days}`;
        return (
          <div key={resultKey} className={cn(CARD, 'space-y-4 sm:p-6')}>
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 font-semibold text-dark-100">
                {isReminder
                  ? t('admin.raffles.notifications.reminderN', { days: rule.offset_days })
                  : t(`admin.raffles.notifications.event.${rule.event_key}`)}
              </span>
              <div className="flex items-center gap-2">
                <Toggle
                  checked={rule.enabled}
                  disabled={readOnly}
                  aria-label={t('admin.raffles.notifications.enabled')}
                  onChange={() => update(index, { enabled: !rule.enabled })}
                />
                {isReminder && !readOnly && (
                  <button
                    type="button"
                    className="btn-icon text-error-400"
                    aria-label={t('admin.raffles.notifications.remove')}
                    onClick={() => onChange(rules.filter((_, i) => i !== index))}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-4">
              {isReminder && (
                <div className="grid grid-cols-2 items-end gap-3">
                  <Field label={t('admin.raffles.notifications.offset')}>
                    <select
                      className="input"
                      value={rule.offset_days}
                      disabled={readOnly}
                      onChange={(e) => update(index, { offset_days: Number(e.target.value) })}
                    >
                      {REMINDER_OFFSETS.filter(
                        (o) => o === rule.offset_days || !usedOffsets.has(o),
                      ).map((o) => (
                        <option key={o} value={o}>
                          {t('admin.raffles.notifications.daysBefore', { days: o })}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('admin.raffles.notifications.time')}>
                    <input
                      className="input"
                      type="time"
                      value={rule.send_time ?? '12:00'}
                      disabled={readOnly}
                      onChange={(e) => update(index, { send_time: e.target.value || null })}
                    />
                  </Field>
                </div>
              )}
              <div className="grid grid-cols-2 items-end gap-3">
                {(['telegram', 'email'] as const).map((channel) => {
                  const key = `channel_${channel}` as const;
                  return (
                    <label
                      key={channel}
                      className="flex min-h-[44px] items-center gap-2 text-sm text-dark-300"
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 rounded accent-accent-500"
                        checked={rule[key]}
                        disabled={readOnly}
                        onChange={() => update(index, { [key]: !rule[key] })}
                      />
                      {channel === 'telegram' ? 'Telegram' : t('auth.email')}
                    </label>
                  );
                })}
              </div>
            </div>
            <I18nTextField
              label={t('admin.raffles.notifications.text')}
              value={rule.text_i18n ?? {}}
              onChange={(v) => update(index, { text_i18n: Object.keys(v).length ? v : null })}
              multiline
              rows={3}
              hint={t('admin.raffles.notifications.textHint')}
              disabled={readOnly}
            />
            {(!readOnly || test.isPending) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={readOnly || test.isPending}
                  onClick={() => sendTest(rule.event_key, rule.offset_days)}
                >
                  <SendIcon className="h-4 w-4" /> {t('admin.raffles.notifications.test')}
                </button>
                {testResult[resultKey] && (
                  <span className="text-xs text-dark-300">{testResult[resultKey]}</span>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && freeOffset != null && (
        <button
          type="button"
          className="btn-secondary w-full sm:w-auto"
          onClick={() =>
            onChange([
              ...rules,
              {
                event_key: 'reminder',
                offset_days: freeOffset,
                send_time: '12:00',
                enabled: true,
                channel_telegram: true,
                channel_email: true,
                text_i18n: null,
              },
            ])
          }
        >
          <PlusIcon className="h-4 w-4" /> {t('admin.raffles.notifications.addReminder')}
        </button>
      )}
    </div>
  );
}
