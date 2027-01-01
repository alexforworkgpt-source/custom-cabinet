import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { adminRafflesApi } from '@/api/raffles';

/** id из маршрута и карточка розыгрыша для шапки подстраниц. */
export function useAdminRaffle() {
  const rawId = useParams().id ?? '';
  const numeric = Number(rawId);
  const valid = /^\d+$/.test(rawId) && Number.isSafeInteger(numeric) && numeric > 0;
  const id = valid ? numeric : NaN;
  const query = useQuery({
    queryKey: ['admin-raffle', id],
    queryFn: () => adminRafflesApi.get(id),
    enabled: valid,
  });
  return { id, valid, ...query };
}
