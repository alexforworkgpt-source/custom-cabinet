import { adminRafflesApi, type AdminRaffleBrief } from '@/api/raffles';

const LIMIT = 200;

export async function listRaffleCarryTargets(signal: AbortSignal): Promise<AdminRaffleBrief[]> {
  const groups = await Promise.all(
    (['draft', 'active'] as const).map(async (status) => {
      const first = await adminRafflesApi.list({ status, page: 1, limit: LIMIT }, signal);
      const items = [...first.items];
      const pageSize = Number.isSafeInteger(first.limit) && first.limit > 0 ? first.limit : LIMIT;
      const pages = Math.ceil(first.total / pageSize);
      for (let page = 2; page <= pages; page++) {
        const response = await adminRafflesApi.list({ status, page, limit: LIMIT }, signal);
        items.push(...response.items);
      }
      return items.filter((item) => item.status === status);
    }),
  );
  return [...new Map(groups.flat().map((item) => [item.id, item])).values()];
}
