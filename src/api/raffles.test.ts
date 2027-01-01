import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './client';
import { rafflesApi } from './raffles';

vi.mock('./client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

const client = apiClient as unknown as Record<
  'get' | 'post' | 'put' | 'patch' | 'delete',
  ReturnType<typeof vi.fn>
>;

describe('rafflesApi — пути и тела пользовательских запросов', () => {
  beforeEach(() => vi.clearAllMocks());

  it('флаг навигации и список', async () => {
    await rafflesApi.getSummary();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/summary');
    await rafflesApi.list();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles');
  });

  it('карточка, билеты с пагинацией и номера', async () => {
    await rafflesApi.get(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3');
    await rafflesApi.getTickets(3, 2, 50);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3/tickets', {
      params: { page: 2, limit: 50 },
    });
    await rafflesApi.getNumbers(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3/numbers');
  });

  it('анкета: чтение, частичное сохранение с согласием, удаление и правила', async () => {
    await rafflesApi.getProfile();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/profile');
    await rafflesApi.saveProfile({
      values: { phone: '8 999 123-45-67', whatsapp: null },
      pd_consent: true,
    });
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/raffles/profile', {
      values: { phone: '8 999 123-45-67', whatsapp: null },
      pd_consent: true,
    });
    await rafflesApi.deleteProfile();
    expect(client.delete).toHaveBeenLastCalledWith('/cabinet/raffles/profile');
    await rafflesApi.acceptRules(3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/raffles/3/accept-rules');
  });

  it('публичный список номеров: отдельный путь без входа и язык заголовка', async () => {
    await rafflesApi.getPublicNumbers(3, 'en');
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/public/3/numbers', {
      params: { lang: 'en' },
    });
    await rafflesApi.getPublicNumbers(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/public/3/numbers', {
      params: undefined,
    });
  });
});
