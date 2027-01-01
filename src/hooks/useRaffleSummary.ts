import { useQuery } from '@tanstack/react-query';
import { rafflesApi } from '@/api/raffles';
import { useAuthStore } from '@/store/auth';
import { hasBot54Contract } from '@/config/upstreamBotContract';

export function useRaffleSummary() {
  const owner = useAuthStore((s) => (s.isAuthenticated ? s.user?.id : undefined));
  const enabled = owner != null && hasBot54Contract();
  const { data, isError } = useQuery({
    enabled,
    retry: false,
    queryKey: ['raffles-summary'],
    queryFn: async () => ({ owner, summary: await rafflesApi.getSummary() }),
    staleTime: 60_000,
  });
  return enabled &&
    !isError &&
    data?.owner === owner &&
    data?.summary.enabled &&
    data.summary.has_visible
    ? data.summary
    : undefined;
}
