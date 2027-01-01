export type LiveChannelMessage = { type: 'hide' };

export function openLiveChannel(raffleId: number): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(`raffle-live-contacts-${raffleId}`);
  } catch {
    return null;
  }
}

export function liveHideKey(raffleId: number) {
  return `raffle-live-hide-${raffleId}`;
}

/** Only an opaque hide marker is shared, never an identity or contact value. */
export function readLiveHideMarker(raffleId: number): string | null {
  try {
    return localStorage.getItem(liveHideKey(raffleId)) ?? '';
  } catch {
    return null;
  }
}

export function recordLiveHide(raffleId: number) {
  try {
    const marker =
      typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random());
    localStorage.setItem(liveHideKey(raffleId), marker);
  } catch {
    // BroadcastChannel and direct popup handles remain available in the active tabs.
  }
}

export function positiveRouteId(value: string | undefined): number | null {
  const numeric = Number(value);
  return value && /^\d+$/.test(value) && Number.isSafeInteger(numeric) && numeric > 0
    ? numeric
    : null;
}

export function closePrivateWindow(ref: Window | null) {
  try {
    ref?.close();
  } catch {
    // The operator may have closed the popup already.
  }
}

export function openPrivateLookupWindow(
  id: number,
  lookupId: number,
  kind: 'contacts' | 'profile',
): Window | null {
  // biome-ignore lint: same-origin detached admin window, the handle is needed to hide it on a new lookup
  return window.open(
    `/admin/raffles/${id}/live/${kind}/${lookupId}`,
    `raffle-live-${kind}-${id}`,
    kind === 'contacts' ? 'popup,width=520,height=720' : 'popup,width=1000,height=800',
  );
}

/** A backend profile link may only navigate to an existing protected user card. */
export function safeProfileUserId(value: string): number | null {
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return positiveRouteId(/^\/admin\/users\/([1-9]\d*)$/.exec(url.pathname)?.[1]);
  } catch {
    return null;
  }
}
