import type { TFunction } from 'i18next';
import type { ContestResult } from '../api/contests';
import { contestPrizeBadge } from './contests';

const contestKeys = new Map<string, string>([
  ['Empty node', 'emptyNode'],
  ['Wrong server', 'wrongServer'],
  ['Try another', 'tryAnother'],
  ['Locked', 'locked'],
  ['No access', 'noAccess'],
  ['Try again', 'tryAgain'],
  ['Server overloaded', 'serverOverloaded'],
  ['No response', 'noResponse'],
  ['Try tomorrow', 'tryTomorrow'],
  ['Incorrect', 'incorrect'],
  ['Try again next round', 'tryNextRound'],
]);
export function localizeContestResult(
  result: ContestResult,
  t: TFunction,
  formatAmount: (rubles: number) => string = String,
) {
  if (!result.is_winner) {
    const key = contestKeys.get(result.message) ?? 'tryNextRound';
    return t(`apiResults.${key}`);
  }
  const badge = contestPrizeBadge(result);
  let prize = '';
  if (result.prize_error)
    prize =
      result.prize_error === 'autopay_blocked'
        ? t('apiResults.prizeAutopayBlocked')
        : t('apiResults.prizeNotCredited');
  else if (badge?.kind === 'days')
    prize = t('apiResults.prizeDays', { days: t('contests.days', { count: badge.days }) });
  else if (badge?.kind === 'amount')
    prize = t('apiResults.prizeBalance', {
      amount: formatAmount(badge.kopeks / 100),
    });
  else if (badge?.kind === 'custom') prize = badge.text;
  return t('apiResults.contestWon', {
    prize,
    interpolation: { escapeValue: false, skipOnVariables: true },
  }).trim();
}
