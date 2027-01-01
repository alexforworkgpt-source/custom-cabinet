import { test, expect, type Page } from '@playwright/test';
import { mockTopUpNotification, prepareAuthenticatedPage } from './cabinetTestHarness';

const path = '/api/cabinet/contests';
const contest = {
  id: 93,
  slug: 'demo',
  name: 'Test round',
  description: null,
  is_available: true,
  already_played: false,
  prize_type: 'days',
  prize_value: '999',
  prize_days: 3,
  prize_amount_kopeks: null,
};
async function openRound(
  page: Page,
  game_type: string,
  game_data: Record<string, unknown>,
  telegram = false,
) {
  await prepareAuthenticatedPage(page, {
    responses: {
      [path]: [contest],
      [`${path}/93`]: { round_id: 93, game_type, game_data, instructions: 'Pick one' },
    },
  });
  await page.goto(telegram ? '/contests#' + telegramLaunchParams : '/contests');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText('Pick one')).toBeVisible();
}
for (const [type, data, label, answer] of [
  ['quest_buttons', { rows: 1, cols: 3, grid_size: 3 }, '🎛', '1'],
  ['lock_hack', { total: 4 }, '🔒', '1'],
  ['server_lottery', { flags: ['🇩🇪', '🇫🇷'] }, '🇫🇷', '🇫🇷'],
  ['blitz_reaction', { button_text: 'GO' }, 'GO', 'blitz'],
  ['letter_cipher', { letters: 'abc' }, null, 'cab'],
  ['emoji_guess', { question: '🍏' }, null, 'cab'],
  ['anagram', { letters: 'abc' }, null, 'cab'],
] as const) {
  test(`sends a server checked ${type} answer @critical-flow`, async ({ page }) => {
    const requests: unknown[] = [];
    await openRound(page, type, data);
    await page.route(`**${path}/93/answer`, (route) => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { is_winner: false, message: 'Incorrect' } });
    });
    if (label)
      await page
        .getByText(label, { exact: true })
        .nth(answer === '1' ? 1 : 0)
        .click({ timeout: 2000 });
    else {
      await page.getByPlaceholder('Enter your answer').fill(' c\u0007ab ', { timeout: 2000 });
      await page.getByRole('button', { name: 'Submit' }).click();
    }
    await expect(page.getByText('Incorrect')).toBeVisible();
    expect(requests).toEqual([{ answer }]);
  });
}

test('shows actual prizes and distinguishes a win without credit @critical-flow', async ({
  page,
}) => {
  await prepareAuthenticatedPage(page, {
    responses: {
      [path]: [
        contest,
        { ...contest, id: 94, prize_days: null, prize_type: 'custom', prize_value: 'Local Gift' },
        { ...contest, id: 95, prize_type: 'balance', prize_days: null, prize_amount_kopeks: 500 },
      ],
      [`${path}/93`]: {
        round_id: 93,
        game_type: 'blitz_reaction',
        game_data: { button_text: 'GO' },
        instructions: 'Pick one',
      },
      [`${path}/93/answer`]: {
        is_winner: true,
        message: 'Credited',
        prize_error: 'autopay_blocked',
      },
    },
  });
  await page.goto('/contests');
  await expect(page.getByText('Local Gift')).toBeVisible({ timeout: 2700 });
  await expect(page.getByText('+3 days')).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.getByText('GO', { exact: true }).click();
  await expect(page.getByText(/won! Prize not credited: autopay/)).toBeVisible();
  await expect(page.getByText('Credited', { exact: true })).toHaveCount(0);
});

test('retries the same answer manually on 503 and refreshes a finished round @critical-flow', async ({
  page,
}) => {
  await openRound(page, 'letter_cipher', { letters: 'abc' });
  const answers: unknown[] = [];
  let updates = 0;
  await page.route(`**${path}`, (route) => {
    updates++;
    return route.fulfill({ json: [{ ...contest, already_played: true }] });
  });
  await page.route(`**${path}/93/answer`, (route) => {
    answers.push(route.request().postDataJSON());
    return route.fulfill(
      answers.length === 1
        ? { status: 503, json: { detail: 'untrusted' } }
        : { status: 404, json: { detail: 'Contest round not found or already finished' } },
    );
  });
  await expect(page.getByText('Enter your answer', { exact: true })).toBeVisible({ timeout: 1500 });
  await page.getByLabel('Enter your answer').fill(' abc ');
  await page.getByRole('button', { name: 'Submit' }).click();
  const retry = page.getByRole('button', { name: 'Send again' });
  await expect(retry).toBeVisible({ timeout: 2000 });
  await expect(page.getByRole('alert')).toContainText('Could not send the answer', {
    timeout: 1400,
  });
  expect(answers).toEqual([{ answer: 'abc' }]);
  await retry.click();
  await expect(page.getByText('Already played')).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(page.getByPlaceholder('Enter your answer')).toHaveCount(0);
  expect(answers).toEqual([{ answer: 'abc' }, { answer: 'abc' }]);
  expect(updates).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused({ timeout: 1800 });
});

test('closing a round returns focus without sending an answer @critical-flow', async ({ page }) => {
  await openRound(page, 'blitz_reaction', { button_text: 'GO' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused({
    timeout: 1800,
  });
  await expect(page.getByText('GO', { exact: true })).toHaveCount(0);
});

test('limits promo activation after too many attempts @critical-flow', async ({ page }) => {
  await prepareAuthenticatedPage(page);
  let hits = 0;
  await page.route('**/api/cabinet/promocode/activate', (route) => {
    hits++;
    expect(route.request().postDataJSON()).toEqual({ code: 'LIMIT' });
    return route.fulfill({
      status: 429,
      headers: { 'retry-after': '60' },
      json: { detail: { code: 'too_many_attempts', message: 'diagnostic' } },
    });
  });
  await page.goto('/balance');
  const input = page.getByPlaceholder('Enter promo code');
  await input.fill('LIMIT');
  const button = page.getByRole('button', { name: 'Activate', exact: true });
  await button.click();
  await expect(page.getByText(/Too many promo code attempts/)).toBeVisible();
  await expect(button).toBeDisabled();
  await input.press('Enter');
  expect(hits).toBe(1);
});

test('quest grid keeps the supplied columns and answer index @critical-flow', async ({ page }) => {
  await openRound(page, 'quest_buttons', { rows: 2, cols: 4, grid_size: 8 });
  const buttons = page.getByText('🎛', { exact: true });
  await expect(buttons).toHaveCount(8);
  const rows = await buttons.evaluateAll((items) =>
    items.map((item) => (item as HTMLElement).offsetTop),
  );
  expect(rows.filter((y) => y === rows[0])).toHaveLength(4);
  expect(rows[4]).toBeGreaterThan(rows[0]);
  const answers: unknown[] = [];
  await page.route(`**${path}/93/answer`, (route) => {
    answers.push(route.request().postDataJSON());
    return route.fulfill({ json: { is_winner: false, message: 'Incorrect' } });
  });
  await buttons.nth(4).click();
  await expect(page.getByText('Incorrect')).toBeVisible();
  expect(answers).toEqual([{ answer: '4' }]);
});

test('failed list refresh preserves the answer result @critical-flow', async ({ page }) => {
  await openRound(page, 'blitz_reaction', { button_text: 'GO' });
  await page.route(`**${path}`, (route) =>
    route.fulfill({ status: 503, json: { detail: 'unavailable' } }),
  );
  await page.route(`**${path}/93/answer`, (route) =>
    route.fulfill({ json: { is_winner: false, message: 'Incorrect' } }),
  );
  await page.getByText('GO', { exact: true }).click();
  await expect(page.getByText('Failed to load contests')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Incorrect', { exact: true })).toBeVisible({ timeout: 1000 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Test round', { exact: true })).toBeVisible();
});
const telegramLaunchParams = new URLSearchParams({
  tgWebAppData: new URLSearchParams({
    auth_date: '1787443200',
    hash: 'browser-test-hash',
    signature: 'browser-test-signature',
    user: JSON.stringify({ id: 1, first_name: 'Browser', language_code: 'en' }),
  }).toString(),
  tgWebAppPlatform: 'tdesktop',
  tgWebAppThemeParams: JSON.stringify({
    bg_color: '#111827',
    text_color: '#f9fafb',
  }),
  tgWebAppVersion: '8.0',
}).toString();

test('Telegram Back closes a notification before the contest @telegram-flow', async ({ page }) => {
  const notify = await mockTopUpNotification(page);
  await openRound(page, 'blitz_reaction', { button_text: 'GO' }, true);
  const dialog = await notify();
  const back = () =>
    page.evaluate(() => {
      const host = window as typeof window & {
        Telegram?: { WebView?: { receiveEvent: (event: string) => void } };
      };
      host.Telegram?.WebView?.receiveEvent('back_button_pressed');
    });
  await back();
  await expect(dialog).toHaveCount(0, { timeout: 2000 });
  await expect(page.getByText('GO', { exact: true })).toBeVisible();
  await back();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await expect(page).toHaveURL(/\/contests(?:#|$)/);
});

test('closing a completed contest before list refresh preserves focus @critical-flow', async ({
  page,
}) => {
  await openRound(page, 'blitz_reaction', { button_text: 'GO' });
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${path}`, async (route) => {
    await delayed;
    await route.fulfill({ json: [{ ...contest, already_played: true }] });
  });
  await page.route(`**${path}/93/answer`, (route) =>
    route.fulfill({ json: { is_winner: false, message: 'Incorrect' } }),
  );
  try {
    await page.getByText('GO', { exact: true }).click();
    await expect(page.getByText('Incorrect', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText('Already played')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused({ timeout: 1800 });
});
