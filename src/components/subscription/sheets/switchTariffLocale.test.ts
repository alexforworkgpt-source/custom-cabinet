import { createInstance } from 'i18next';
import { expect, it } from 'vitest';
import fa from '@/locales/fa.json';

it('keeps the numeric limit for a single device in Persian tariff comparisons', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'fa', resources: { fa: { translation: fa } } });
  expect(i18n.t('subscription.devices', { count: 1 })).toBe('1 دستگاه');
});
