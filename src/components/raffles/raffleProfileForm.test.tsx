// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { tokenStorage } from '@/utils/token';
import * as nativeDialogHook from '@/platform/hooks/useNativeDialog';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';

const { api } = vi.hoisted(() => ({
  api: { getProfile: vi.fn(), saveProfile: vi.fn(), deleteProfile: vi.fn(), acceptRules: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));
vi.mock('@/api/raffles', async (orig) => ({
  ...(await orig<typeof import('@/api/raffles')>()),
  rafflesApi: api,
}));

import { RaffleProfileForm } from './RaffleProfileForm';

const profile = (over: Record<string, unknown> = {}) => ({
  fields_config: { last_name: { enabled: true, required: false } },
  contact_channels: [],
  values: { last_name: 'Иванов' },
  exists: true,
  pd_consent_at: '2026-12-01T00:00:00Z',
  pd_consent_text: '<p>Согласие со страницы</p>',
  raffles_rules: [
    { raffle_id: 3, title: 'R', accepted_at: null, pd_consent_text: '<p>Старое</p>' },
  ],
  ...over,
});

function renderForm(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <RaffleProfileForm />
      </QueryClientProvider>
    </PlatformProvider>,
  );
}

describe('анкета участника: текст согласия', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('текст согласия — верхнее поле pd_consent_text', async () => {
    api.getProfile.mockResolvedValue(profile());
    renderForm();
    expect(await screen.findByText('Согласие со страницы')).toBeTruthy();
    expect(screen.queryByText('Старое')).toBeNull();
  });

  it('нет текста — запасной текст кабинета', async () => {
    api.getProfile.mockResolvedValue(
      profile({
        pd_consent_text: null,
        raffles_rules: [{ raffle_id: 3, title: 'R', accepted_at: null, pd_consent_text: null }],
      }),
    );
    renderForm();
    expect(await screen.findByText('raffle.profile.consentDefault')).toBeTruthy();
  });
});

it('does not repopulate deleted answers when an older refetch arrives', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let release = (_data: ReturnType<typeof profile>) => {};
  const pending = new Promise<ReturnType<typeof profile>>((resolve) => {
    release = resolve;
  });
  api.getProfile.mockResolvedValueOnce(profile()).mockReturnValueOnce(pending);
  api.deleteProfile.mockResolvedValueOnce(undefined);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    renderForm(client);
    const field = (await screen.findByDisplayValue('Иванов')) as HTMLInputElement;
    const previous = client.refetchQueries();
    expect(api.getProfile).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('raffle.profile.delete'));
    await waitFor(() => expect(field.value).toBe(''));
    release(profile());
    await act(async () => {
      await previous;
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(client.getQueryData(['raffle-profile', undefined])).toMatchObject({
      values: {},
      exists: false,
    });
    expect(field.value).toBe('');
    expect(screen.queryByText('raffle.profile.delete')).toBeNull();
  } finally {
    confirm.mockRestore();
    cleanup();
    client.clear();
  }
});

it('late save cannot recreate private cache after logout', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  api.getProfile.mockResolvedValueOnce(profile());
  api.saveProfile.mockImplementationOnce(async () => {
    await pending;
    return profile();
  });
  const view = renderForm(client);
  await screen.findByDisplayValue('Иванов');
  fireEvent.click(screen.getByText('raffle.profile.save'));
  await waitFor(() => expect(api.saveProfile).toHaveBeenCalledTimes(1));
  view.unmount();
  client.clear();
  await act(async () => {
    release();
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(client.getQueryData(['raffle-profile', undefined])).toBeUndefined();
  client.clear();
});

it('a delayed confirmation cannot delete a profile after the session is replaced', async () => {
  vi.clearAllMocks();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let controller = new AbortController();
  const session = vi
    .spyOn(tokenStorage, 'sessionSignal', 'get')
    .mockImplementation(() => controller.signal);
  let confirm!: (value: boolean) => void;
  const answer = new Promise<boolean>((resolve) => {
    confirm = resolve;
  });
  const confirmDialog = vi.fn(() => answer);
  const dialog = vi.spyOn(nativeDialogHook, 'useNativeDialog').mockReturnValue({
    confirm: confirmDialog,
    alert: vi.fn(),
    popup: vi.fn(),
    isNative: true,
  });
  api.getProfile.mockResolvedValueOnce(profile());
  api.deleteProfile.mockResolvedValue(undefined);
  try {
    renderForm(client);
    await screen.findByDisplayValue('Иванов');
    fireEvent.click(screen.getByText('raffle.profile.delete'));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledTimes(1));
    controller.abort();
    controller = new AbortController();
    await act(async () => {
      confirm(true);
      await answer;
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(api.deleteProfile).not.toHaveBeenCalled();
  } finally {
    session.mockRestore();
    dialog.mockRestore();
    cleanup();
    client.clear();
    vi.clearAllMocks();
  }
});

it('a paused profile save cannot execute in a replacement session for the same owner', async () => {
  vi.clearAllMocks();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let controller = new AbortController();
  const session = vi
    .spyOn(tokenStorage, 'sessionSignal', 'get')
    .mockImplementation(() => controller.signal);
  api.getProfile.mockResolvedValue(profile());
  api.saveProfile.mockResolvedValue(profile());
  try {
    renderForm(client);
    await screen.findByDisplayValue('Иванов');
    act(() => onlineManager.setOnline(false));
    fireEvent.click(screen.getByText('raffle.profile.save'));
    await waitFor(() =>
      expect(
        client
          .getMutationCache()
          .getAll()
          .some((m) => m.state.isPaused),
      ).toBe(true),
    );
    controller.abort();
    controller = new AbortController();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(api.saveProfile).not.toHaveBeenCalled();
  } finally {
    onlineManager.setOnline(true);
    session.mockRestore();
    cleanup();
    client.clear();
    vi.clearAllMocks();
  }
});
