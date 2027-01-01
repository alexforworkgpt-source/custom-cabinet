import { safeSession } from './safeStorage';

const STORAGE_KEY = 'topup_pending_payment';
const MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

export interface TopUpPendingInfo {
  owner_id?: number;
  saved_card_id?: number;
  amount_kopeks: number;
  method_id: string;
  method_name: string;
  payment_id: string;
  created_at: number; // Date.now()
  returnTo?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function saveTopUpPendingInfo(info: TopUpPendingInfo) {
  if (!safeSession.setJson(STORAGE_KEY, info)) {
    // Remove a stale attempt before relying on the page-local fallback.
    safeSession.removeItem(STORAGE_KEY);
    safeSession.setJson(STORAGE_KEY, info);
  }
}

export function loadTopUpPendingInfo(): TopUpPendingInfo | null {
  try {
    const raw = safeSession.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      typeof parsed.amount_kopeks !== 'number' ||
      typeof parsed.method_id !== 'string' ||
      typeof parsed.method_name !== 'string' ||
      typeof parsed.payment_id !== 'string' ||
      typeof parsed.created_at !== 'number' ||
      (parsed.method_id === 'yookassa' &&
        (!Number.isSafeInteger(parsed.created_at) ||
          parsed.created_at > Date.now() ||
          !Number.isSafeInteger(parsed.amount_kopeks))) ||
      parsed.amount_kopeks <= 0
    ) {
      return null;
    }
    // Discard stale entries
    if (Date.now() - (parsed.created_at as number) > MAX_AGE_MS) {
      clearTopUpPendingInfo();
      return null;
    }
    return {
      ...(typeof parsed.saved_card_id === 'number' ? { saved_card_id: parsed.saved_card_id } : {}),
      ...(typeof parsed.owner_id === 'number' ? { owner_id: parsed.owner_id } : {}),
      amount_kopeks: parsed.amount_kopeks as number,
      method_id: parsed.method_id as string,
      method_name: parsed.method_name as string,
      payment_id: parsed.payment_id as string,
      created_at: parsed.created_at as number,
      ...(typeof parsed.returnTo === 'string' ? { returnTo: parsed.returnTo } : {}),
    };
  } catch {
    return null;
  }
}

export function clearTopUpPendingInfo(expected?: TopUpPendingInfo | null) {
  if (expected !== undefined) {
    const current = loadTopUpPendingInfo();
    if (
      !expected ||
      !current ||
      current.method_id !== expected.method_id ||
      current.payment_id !== expected.payment_id ||
      current.owner_id !== expected.owner_id ||
      current.created_at !== expected.created_at
    )
      return;
  }
  safeSession.removeItem(STORAGE_KEY);
}
