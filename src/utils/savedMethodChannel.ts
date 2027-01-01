export function savedMethodChannel(kind: string) {
  if (kind === 'sbp') return 'sbp';
  if (['bank_card', 'sberbank', 'alfa_pay', 'tinkoff_bank', 'yoo_money'].includes(kind))
    return 'card';
  return undefined;
}
