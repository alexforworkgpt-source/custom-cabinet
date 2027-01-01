import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { balanceApi } from '@/api/balance';
import { savedMethodChannel } from '@/utils/savedMethodChannel';
import { hasBot54Contract } from '@/config/upstreamBotContract';
import type { PaymentMethod } from '@/types';

export function useSavedTopUp(method: PaymentMethod | undefined, owner: number | undefined) {
  const channels = method?.options?.map((option) => option.id) ?? [];
  const enabled =
    hasBot54Contract() &&
    !!owner &&
    method?.id === 'yookassa' &&
    (channels.includes('card') || channels.includes('sbp'));
  const query = useQuery({
    queryKey: ['saved-cards', owner],
    queryFn: balanceApi.getSavedCards,
    enabled,
    refetchOnMount: 'always',
    retry: false,
  });
  const canLink = channels.includes('link_method');
  const cards =
    enabled && query.isSuccess && query.data?.topup_enabled === true
      ? query.data.cards
          .filter((item) => {
            const channel = savedMethodChannel(item.method_type);
            return (
              Number.isSafeInteger(item.id) &&
              item.id > 0 &&
              Number.isFinite(Date.parse(item.created_at)) &&
              !!channel &&
              channels.includes(channel) &&
              (item.method_type === 'bank_card' || canLink)
            );
          })
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
      : [];
  const [choice, setChoice] = useState<{ owner?: number; id: number | 'external' | 'missing' }>();
  const loading = enabled && query.isFetching;
  const current = choice?.owner === owner ? choice?.id : undefined;
  const initial = cards[0]?.id ?? 'external';
  const selected = cards.find((card) => card.id === (current ?? initial));
  const missing = current === 'missing' || (typeof current === 'number' && !selected);
  useEffect(() => {
    if (loading || !owner) return;
    if (missing && current !== 'missing') setChoice({ owner, id: 'missing' });
    else if (enabled && current === undefined) setChoice({ owner, id: initial });
  }, [owner, loading, missing, current, enabled, initial]);
  return {
    cards,
    selected,
    missing,
    loading,
    canLink,
    blocked: loading || missing,
    choose: (id: number | 'external') => setChoice({ owner, id }),
  };
}
