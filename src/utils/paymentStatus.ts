export function getYooKassaPaymentId(
  payment: { payment_id: string; amount_kopeks: number } | undefined,
  expectedAmount: number,
) {
  const id = payment?.payment_id;
  return payment?.amount_kopeks === expectedAmount &&
    typeof id === 'string' &&
    /^[1-9][0-9]*$/.test(id) &&
    Number.isSafeInteger(Number(id))
    ? id
    : '';
}

export const PAID_STATUSES = new Set([
  'succeeded',
  'success',
  'paid',
  'paid_over',
  'overpaid',
  'completed',
  'confirmed',
  'closed',
]);

export const FAILED_STATUSES = new Set([
  'fail',
  'failed',
  'error',
  'canceled',
  'cancelled',
  'declined',
  'expired',
  'cancel',
  'system_fail',
  'refund_paid',
  'decline',
]);

export function isPaidStatus(status: string): boolean {
  return PAID_STATUSES.has(status.toLowerCase());
}

export function isFailedStatus(status: string): boolean {
  return FAILED_STATUSES.has(status.toLowerCase());
}

export function paymentReturnPath(params: URLSearchParams) {
  const status = params.get('payment') || params.get('status') || '';
  const success = isPaidStatus(status) || params.get('success') === 'true';
  if (params.getAll('method').some((method) => method.toLowerCase() === 'yookassa'))
    return '/balance/top-up/result?method=yookassa';
  if (!success && !isFailedStatus(status)) return null;
  const result = new URLSearchParams({ status: success ? 'success' : 'failed' });
  const method = params.get('method')?.toLowerCase();
  if (method && /^[a-z0-9_-]+$/.test(method)) result.set('method', method);
  return '/balance/top-up/result?' + result;
}
