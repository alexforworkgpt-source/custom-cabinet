// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import type { PartnerSettings } from '@/api/partners';

/**
 * Настройка, закреплённая в .env, из кабинета не меняется: сервер пишет её в базу,
 * но в память не применяет, и после перезагрузки всё возвращается. Раньше форма
 * молча принимала такую правку. Теперь сервер отдаёт такие поля в env_locked, а
 * форма показывает пометку и отключает переключатель.
 */

import ruLocale from '@/locales/ru.json';

function resolveRu(key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], ruLocale);
  return typeof value === 'string' ? value : undefined;
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      (resolveRu(key) ?? key).replace(/{{(\w+)}}/g, (_m, name) => String(options?.[name] ?? '')),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const state: { payload: PartnerSettings } = {
  payload: {
    withdrawal_enabled: true,
    withdrawal_min_amount_kopeks: 100000,
    withdrawal_cooldown_days: 30,
    withdrawal_requisites_text: '',
    partner_section_visible: true,
    referral_program_enabled: true,
    env_locked: [],
  },
};

const update = vi.hoisted(() => vi.fn());
vi.mock('@/api/partners', () => ({
  partnerApi: {
    getPartnerSettings: () => Promise.resolve(state.payload),
    updatePartnerSettings: (data: unknown) => {
      update(data);
      return Promise.resolve(state.payload);
    },
  },
}));

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

(globalThis as Record<string, unknown>).__APP_VERSION__ ??= '0.0.0-test';

afterEach(() => {
  cleanup();
  update.mockClear();
  state.payload = {
    ...state.payload,
    withdrawal_enabled: true,
    withdrawal_earning_hold_days: undefined,
    withdrawal_risk_confirm_threshold: undefined,
    env_locked: [],
  };
});

async function renderPage() {
  const Page = (await import('./AdminPartnerSettings')).default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlatformProvider>
        <MemoryRouter initialEntries={['/admin/partners/settings']}>
          <Page />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  await screen.findByLabelText(/Раздел партнёрки виден в кабинете/);
}

describe('поля, закреплённые в .env', () => {
  it('переключатель отключён и помечен «Задано в .env»', async () => {
    state.payload = { ...state.payload, env_locked: ['partner_section_visible'] };
    await renderPage();

    const visible = screen.getByLabelText(/Раздел партнёрки виден в кабинете/) as HTMLInputElement;
    expect(visible.disabled).toBe(true);
    expect(screen.getAllByText('Задано в .env')).toHaveLength(1);

    const program = screen.getByLabelText(/Реферальная программа включена/) as HTMLInputElement;
    expect(program.disabled).toBe(false);
  });

  it('без env_locked ничего не отключено и пометок нет', async () => {
    await renderPage();
    expect(
      (screen.getByLabelText(/Раздел партнёрки виден в кабинете/) as HTMLInputElement).disabled,
    ).toBe(false);
    expect(screen.queryByText('Задано в .env')).toBeNull();
  });
});

it('выключенный вывод не отправляет свои поля, даже если в них осталось неверное значение', async () => {
  const before = state.payload;
  state.payload = { ...before, withdrawal_enabled: false, withdrawal_cooldown_days: 9999 };
  await renderPage();
  const form = document.querySelector('form');
  if (!form) throw new Error('no form');
  fireEvent.submit(form);
  await waitFor(() => expect(update).toHaveBeenCalled());
  const sent = update.mock.calls[0][0] as Record<string, unknown>;
  expect(sent.withdrawal_enabled).toBe(false);
  expect(sent.partner_section_visible).toBe(true);
  expect(Object.keys(sent).filter((key) => /^withdrawal_(?!enabled)/.test(key))).toEqual([]);
  state.payload = before;
});

function limits() {
  return [
    document.querySelector<HTMLInputElement>('#ps-earningHoldDays'),
    document.querySelector<HTMLInputElement>('#ps-riskConfirmThreshold'),
  ];
}
it('edits both limits up to 365 days and risk 100 including zero', async () => {
  state.payload = {
    ...state.payload,
    withdrawal_earning_hold_days: 7,
    withdrawal_risk_confirm_threshold: 72,
  };
  await renderPage();
  const [days, risk] = limits();
  if (!days || !risk) throw new Error('Missing withdrawal limits');
  expect([days.value, days.max, risk.value, risk.max]).toEqual(['7', '365', '72', '100']);
  for (const field of [days, risk]) {
    expect(field.required).toBe(true);
    expect(
      document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBeTruthy();
  }
  const form = days.form;
  if (!form) throw new Error('no form');
  for (const [a, b] of [
    ['-1', '50'],
    ['366', '50'],
    ['0', '101'],
    ['1', '-1'],
    ['', '100'],
    ['1', '50.5'],
  ]) {
    fireEvent.change(days, { target: { value: a } });
    fireEvent.change(risk, { target: { value: b } });
    for (const field of [days, risk])
      expect(field.getAttribute('aria-invalid')).toBe(String(!field.validity.valid));
    expect(screen.getByText('Сохранить').closest('button')?.disabled).toBe(true);
  }
  fireEvent.change(days, { target: { value: '365' } });
  fireEvent.change(risk, { target: { value: '0' } });
  fireEvent.submit(form);
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(update.mock.calls[0][0]).toMatchObject({
    withdrawal_earning_hold_days: 365,
    withdrawal_risk_confirm_threshold: 0,
  });
});

it.each([{}, { withdrawal_earning_hold_days: 7 }, { withdrawal_risk_confirm_threshold: 63 }])(
  'requires both supported limits %j',
  async (patch) => {
    state.payload = { ...state.payload, ...patch };
    await renderPage();
    expect(limits()).toEqual([null, null]);
    fireEvent.click(screen.getByText('Сохранить'));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][0]).not.toHaveProperty('withdrawal_earning_hold_days');
    expect(update.mock.calls[0][0]).not.toHaveProperty('withdrawal_risk_confirm_threshold');
  },
);

it('omits a locked limit and keeps zero days', async () => {
  state.payload = {
    ...state.payload,
    withdrawal_earning_hold_days: 0,
    withdrawal_risk_confirm_threshold: 100,
    env_locked: ['withdrawal_risk_confirm_threshold'],
  };
  await renderPage();
  const [days, risk] = limits();
  expect(days?.disabled).toBe(false);
  expect(risk?.disabled).toBe(true);
  expect(risk?.value).toBe('100');
  fireEvent.click(screen.getByText('Сохранить'));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(update.mock.calls[0][0]).not.toHaveProperty('withdrawal_risk_confirm_threshold');
  expect(update.mock.calls[0][0].withdrawal_earning_hold_days).toBe(0);
});
