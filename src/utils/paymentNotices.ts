import type { QueryClient } from '@tanstack/react-query';

// The event stream carries no event ID. Only merge matching notifications
// while their toast is visible. Always update the underlying queries.
const notices = new WeakMap<QueryClient, Map<string, number>>();

export function shouldNotifyRecurring(
  client: QueryClient,
  owner: number | undefined,
  provider: string,
  subscriptionId: number | undefined,
  kind: string,
  amount?: number,
) {
  const recent = notices.get(client) ?? new Map<string, number>();
  notices.set(client, recent);
  const now = Date.now();
  for (const [key, time] of recent) if (now - time >= 10000) recent.delete(key);
  const event = JSON.stringify([
    owner,
    provider,
    subscriptionId,
    kind,
    kind === 'confirmed' ? amount : null,
  ]);
  if (recent.has(event)) return false;
  recent.set(event, now);
  return true;
}

type Payment = { method: string; id: string };
type Source =
  | { from: 'poll'; payment: Payment; amount: number }
  | { from: 'socket'; balance?: number; amount?: number; pending?: Payment; verify: boolean };

// No transaction ID is present on balance.topup. This window controls only
// duplicate presentation. It never grants payment success or clears an attempt.
const manual = new WeakMap<QueryClient, Map<string, number>>();
export function shouldNotifyManual(client: QueryClient, owner: number | undefined, event: Source) {
  const recent = manual.get(client) ?? new Map<string, number>();
  manual.set(client, recent);
  const now = Date.now();
  for (const [key, time] of recent) if (now - time >= 10000) recent.delete(key);
  const scope = [owner, event.amount];
  const prefix = JSON.stringify([...scope, 'awaiting-socket']) + ':';
  const paymentKey = (payment: Payment) => JSON.stringify([...scope, payment.method, payment.id]);
  if (event.from === 'poll') {
    if (recent.delete(paymentKey(event.payment))) return event.payment.method === 'yookassa';
    recent.set(prefix + paymentKey(event.payment), now);
    return true;
  }
  const wsKey = JSON.stringify([...scope, 'socket', event.balance]);
  if (recent.has(wsKey)) return false;
  recent.set(wsKey, now);
  if (event.pending) recent.set(paymentKey(event.pending), now);
  if (event.verify) return false;
  const match = Array.from(recent.keys()).find((key) => key.startsWith(prefix));
  return !match || !recent.delete(match);
}
