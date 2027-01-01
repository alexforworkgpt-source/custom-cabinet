import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import {
  liveHideKey,
  openLiveChannel,
  readLiveHideMarker,
  type LiveChannelMessage,
} from './liveChannel';

type LookupIdentity = { kind: 'contacts' | 'profile'; id: number; lookupId: number };
type LookupHistory = {
  privateLookupHidden?: LookupIdentity;
  privateLookupEpoch?: LookupIdentity & { epoch: string | null; routeKey: string };
};

function sameLookup(
  value: LookupIdentity | undefined,
  kind: LookupIdentity['kind'],
  id: number,
  lookupId: number,
) {
  return value?.kind === kind && value.id === id && value.lookupId === lookupId;
}

function rememberHistory(update: LookupHistory) {
  try {
    const state = window.history.state;
    window.history.replaceState(
      { ...(state && typeof state === 'object' ? state : {}), ...update },
      '',
    );
  } catch {
    // Even when history is unavailable, the current window still hides and revalidates on navigation.
  }
}

export function useHiddenLookup(
  kind: LookupIdentity['kind'],
  id: number,
  lookupId: number,
  beforeClose?: () => void,
) {
  const client = useQueryClient();
  const { key: locationKey } = useLocation();
  const [epoch] = useState(() => {
    const previous = (window.history.state as LookupHistory | null)?.privateLookupEpoch;
    return sameLookup(previous, kind, id, lookupId)
      ? (previous?.epoch ?? null)
      : readLiveHideMarker(id);
  });
  const [hidden, setHidden] = useState(() => {
    const previous = (window.history.state as LookupHistory | null)?.privateLookupHidden;
    return (
      sameLookup(previous, kind, id, lookupId) ||
      (epoch !== null && epoch !== readLiveHideMarker(id))
    );
  });
  const [ready, setReady] = useState(false);
  const hiddenRef = useRef(hidden);
  const queryKey = useMemo(() => ['raffle-live-' + kind, id, lookupId], [kind, id, lookupId]);
  const hide = useCallback(() => {
    hiddenRef.current = true;
    setHidden(true);
    rememberHistory({ privateLookupHidden: { kind, id, lookupId } });
    beforeClose?.();
    void client.cancelQueries({ queryKey, exact: true });
    window.close();
  }, [client, queryKey, beforeClose, kind, id, lookupId]);
  useEffect(() => {
    rememberHistory({ privateLookupEpoch: { kind, id, lookupId, epoch, routeKey: locationKey } });
  }, [kind, id, lookupId, epoch, locationKey]);
  useEffect(() => {
    const channel = openLiveChannel(id);
    if (channel) {
      channel.onmessage = (event: MessageEvent<LiveChannelMessage>) => {
        if (event.data?.type === 'hide') hide();
      };
    }
    const checkMarker = () => {
      if (epoch !== null && epoch !== readLiveHideMarker(id)) hide();
    };
    const storageChanged = (event: StorageEvent) => {
      if (event.key === liveHideKey(id) || event.key === null) checkMarker();
    };
    window.addEventListener('storage', storageChanged);
    window.addEventListener('pageshow', checkMarker);
    if (beforeClose) window.addEventListener('pagehide', beforeClose);
    // Check after subscribing so a hide published during the initial page load cannot be missed.
    checkMarker();
    if (!channel && epoch === null) hide();
    if (!hiddenRef.current) setReady(true);
    return () => {
      channel?.close();
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('pageshow', checkMarker);
      if (beforeClose) {
        window.removeEventListener('pagehide', beforeClose);
        beforeClose();
      }
    };
  }, [id, epoch, hide, beforeClose]);
  useEffect(() => {
    if (hidden) client.removeQueries({ queryKey, exact: true });
  }, [hidden, queryKey, client]);
  return { hidden: hidden || hiddenRef.current, ready, queryKey, hide };
}
