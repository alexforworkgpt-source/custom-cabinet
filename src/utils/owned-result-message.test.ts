import { createInstance } from 'i18next';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import fa from '../locales/fa.json';
import ru from '../locales/ru.json';
import zh from '../locales/zh.json';
import { localizeContestResult } from './owned-result-message';

const locales = { en, ru, zh, fa };
async function translate(language: keyof typeof locales) {
  const i18n = createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: false,
    resources: { [language]: { translation: locales[language] } },
    interpolation: { escapeValue: false },
  });
  return i18n.t;
}
it.each(Object.keys(locales) as (keyof typeof locales)[])(
  'uses the credit failure code even when the message suggests success in %s',
  async (language) => {
    const t = await translate(language);
    for (const [code, key] of [
      ['autopay_blocked', 'prizeAutopayBlocked'],
      ['failed', 'prizeNotCredited'],
    ] as const) {
      const result = localizeContestResult(
        { is_winner: true, message: 'credited', prize_error: code },
        t,
      );
      expect(result).not.toEqual('credited');
      expect(result).not.toContain('apiResults');
      expect(result).toBe(t('apiResults.contestWon', { prize: t(`apiResults.${key}`) }));
    }
  },
);

it('reports actual days and kopeks or the custom prize, never an untrusted diagnostic', async () => {
  const t = await translate('en');
  const win = { is_winner: true, message: 'diagnostic', prize_value: '999' };
  expect(localizeContestResult({ ...win, prize_days: 3 }, t)).toContain('extended by 3 days');
  expect(
    localizeContestResult({ ...win, prize_amount_kopeks: 456 }, t, (amount) => `RUB ${amount}`),
  ).toContain('RUB 4.56');
  expect(
    localizeContestResult({ ...win, prize_type: 'custom', prize_value: 'A <Gift>' }, t),
  ).toContain('A <Gift>');
  expect(localizeContestResult({ ...win, is_winner: false }, t)).not.toContain('diagnostic');
  expect(localizeContestResult({ is_winner: false, message: 'Locked' }, t)).toBe('Locked');
});

it('uses localized day counts inside credited contest prizes', async () => {
  for (const [language, days, label] of [
    ['ru', 1, '1 день'],
    ['ru', 3, '3 дня'],
    ['ru', 5, '5 дней'],
    ['ru', 21, '21 день'],
    ['en', 1, '1 day'],
    ['en', 2, '2 days'],
    ['fa', 1, '1 روز'],
    ['zh', 1, '1 天'],
  ] as const) {
    const t = await translate(language);
    const message = localizeContestResult(
      { is_winner: true, message: 'credited', prize_days: days },
      t,
    );
    expect(message).toContain(label);
    expect(message).not.toContain('1 days');
  }
});
