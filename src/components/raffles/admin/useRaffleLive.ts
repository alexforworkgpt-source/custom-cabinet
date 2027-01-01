import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type LiveLookup, type LiveState } from '@/api/raffles';
import { useWebSocket, type WSMessage } from '@/hooks/useWebSocket';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { getApiErrorCode } from '@/utils/api-error';
import { NEW_NUMBER_CODES, raffleErrorMessage } from '@/utils/raffle';
import { tokenStorage } from '@/utils/token';

type Notice = { tone: 'error' | 'warning' | 'success'; text: string };
type DrawOperation = (
  | { kind: 'fix'; lookupId: number; prizeId: number; slotNo: number }
  | { kind: 'revoke'; winnerId: number }
) & { signal: AbortSignal };

export function useRaffleLive(id: number) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const dialog = useNativeDialog();
  const key = ['admin-raffle-live', id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => adminRafflesApi.live(id),
    refetchIntervalInBackground: true,
    refetchInterval: (query) =>
      query.state.data?.status === 'frozen' || query.state.data?.status === 'active'
        ? 15000
        : false,
  });
  const live = query.data;
  const [input, setInput] = useState('');
  const [lookup, setLookup] = useState<LiveLookup | null>(null);
  const [prizeId, setPrizeId] = useState<number | ''>('');
  const [slotNo, setSlotNo] = useState<number | ''>('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const attempt = useRef(0);
  const searching = useRef(false);
  const writing = useRef(false);
  const confirming = useRef(false);
  const connectedOnce = useRef(false);
  const snapshot = useRef<string | null>(null);
  const clearLookup = useCallback(() => {
    attempt.current++;
    setLookup(null);
    setPrizeId('');
    setSlotNo('');
  }, []);
  const status = live?.status;
  const snapshotHash = live?.snapshot_hash ?? null;
  useEffect(() => {
    if (status !== 'frozen' || snapshot.current !== snapshotHash) clearLookup();
    snapshot.current = snapshotHash;
  }, [status, snapshotHash, clearLookup]);
  const refresh = () => client.invalidateQueries({ queryKey: key });
  useWebSocket({
    onMessage: (message: WSMessage) => {
      const event = message as unknown as { type?: string; raffle_id?: number };
      if (event.type?.startsWith('raffle.') && event.raffle_id === id) void refresh();
    },
    onConnect: () => {
      if (connectedOnce.current) void refresh();
      connectedOnce.current = true;
    },
  });
  const search = useMutation({
    mutationFn: ({ value, signal }: { value: string; attemptId: number; signal: AbortSignal }) =>
      signal.aborted || !usePermissionStore.getState().hasPermission('raffle:draw')
        ? Promise.resolve(undefined)
        : adminRafflesApi.lookup(id, value),
    onSuccess: (result, { attemptId, signal }) => {
      if (!result || signal.aborted || attemptId !== attempt.current) return;
      setLookup(result);
      if (result.result !== 'found')
        setNotice({
          tone: 'warning',
          text: t(`admin.raffles.live.result.${result.result}`, {
            number: result.input_normalized ?? '',
          }),
        });
    },
    onError: (err, { attemptId, signal }) => {
      if (!signal.aborted && attemptId === attempt.current)
        setNotice({ tone: 'error', text: raffleErrorMessage(err, t) });
    },
    onSettled: () => {
      searching.current = false;
    },
  });
  const write = useMutation({
    mutationKey: ['admin-raffle-live', id, 'write'],
    mutationFn: (operation: DrawOperation) => {
      if (operation.signal.aborted || !usePermissionStore.getState().hasPermission('raffle:draw'))
        return Promise.resolve(undefined);
      return operation.kind === 'fix'
        ? adminRafflesApi.fixWinner(id, operation.lookupId, operation.prizeId, operation.slotNo)
        : adminRafflesApi.revokeWinner(id, operation.winnerId, 'admin');
    },
    onSuccess: async (result, operation) => {
      if (!result || operation.signal.aborted) return;
      clearLookup();
      setNotice({
        tone: 'success',
        text:
          operation.kind === 'fix'
            ? t('admin.raffles.live.fixed', { number: result.live_number })
            : t('admin.raffles.log.action.winner_revoked'),
      });
      await refresh();
    },
    onError: async (err, operation) => {
      if (operation.signal.aborted) return;
      const code = getApiErrorCode(err);
      if (code && NEW_NUMBER_CODES.has(code)) {
        clearLookup();
        setNotice({ tone: 'warning', text: t(`admin.raffles.live.fixError.${code}`) });
      } else {
        setNotice({ tone: 'error', text: raffleErrorMessage(err, t) });
        if (
          code === 'lookup_superseded' ||
          code === 'winner_conflict' ||
          code === 'slot_taken' ||
          code === 'no_free_slot'
        )
          clearLookup();
      }
      await refresh();
    },
    onSettled: () => {
      writing.current = false;
    },
  });
  const canDraw = () => usePermissionStore.getState().hasPermission('raffle:draw');
  const currentLive = () => client.getQueryData<LiveState>(key);
  const frozen = live?.status === 'frozen';
  const freePrizes = (live?.prizes ?? []).filter((prize) =>
    prize.slots.some((slot) => slot.winner_id == null),
  );
  const freeSlots =
    freePrizes
      .find((prize) => prize.id === prizeId)
      ?.slots.filter((slot) => slot.winner_id == null) ?? [];
  const card = frozen && lookup?.result === 'found' ? lookup.card : null;
  const busy = search.isPending || write.isPending;
  const submit = () => {
    const value = input.trim();
    if (!value || !frozen || !canDraw() || searching.current || writing.current) return;
    searching.current = true;
    clearLookup();
    setNotice(null);
    search.mutate({ value, attemptId: attempt.current, signal: tokenStorage.sessionSignal });
  };
  const selectPrize = (prize: number | '') => {
    setPrizeId(prize);
    const slots =
      freePrizes
        .find((item) => item.id === prize)
        ?.slots.filter((slot) => slot.winner_id == null) ?? [];
    setSlotNo(slots.length === 1 ? slots[0].slot_no : '');
  };
  const fix = () => {
    if (
      !canDraw() ||
      currentLive()?.status !== 'frozen' ||
      lookup?.result !== 'found' ||
      !card ||
      prizeId === '' ||
      slotNo === '' ||
      !freeSlots.some((slot) => slot.slot_no === slotNo) ||
      writing.current ||
      searching.current
    )
      return;
    writing.current = true;
    setNotice(null);
    write.mutate({
      kind: 'fix',
      lookupId: lookup.lookup_id,
      prizeId,
      slotNo,
      signal: tokenStorage.sessionSignal,
    });
  };
  const revoke = async (winnerId: number) => {
    if (!canDraw() || !frozen || writing.current || searching.current || confirming.current) return;
    confirming.current = true;
    const signal = tokenStorage.sessionSignal;
    try {
      const answer = await dialog.confirm(t('admin.raffles.confirm.revoke'));
      const latest = currentLive();
      if (
        !answer ||
        signal.aborted ||
        !canDraw() ||
        latest?.status !== 'frozen' ||
        !latest.prizes.some((prize) => prize.slots.some((slot) => slot.winner_id === winnerId)) ||
        writing.current
      )
        return;
      writing.current = true;
      setNotice(null);
      await write.mutateAsync({ kind: 'revoke', winnerId, signal }).catch(() => undefined);
    } finally {
      confirming.current = false;
    }
  };
  return {
    query,
    live,
    input,
    setInput,
    lookup,
    card,
    notice,
    prizeId,
    selectPrize,
    slotNo,
    setSlotNo,
    freePrizes,
    freeSlots,
    busy,
    frozen,
    submit,
    fix,
    revoke,
    clearLookup,
  };
}
