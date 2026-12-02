import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { mobileNavigationResponses } from './mobileNavigationFixture';

test('floating navigation retains its dark palette and capsule shape', async ({
  context,
}, info) => {
  let darkPalette: string[] | undefined;
  for (const theme of ['dark', 'light']) {
    const page = await context.newPage();
    await prepareAuthenticatedPage(page, { language: 'ru', responses: mobileNavigationResponses });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((value) => localStorage.setItem('cabinet-theme', value), theme);
    await page.goto('/profile');
    await expect(page.locator('html')).toHaveClass(new RegExp(theme));
    const nav = page.locator('nav.mobile-bottom-nav');
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(nav).toBeHidden();
      continue;
    }
    const active = nav.locator('[aria-current="page"]');
    await expect(active).toHaveText('Профиль');
    await expect(nav.getByRole('link')).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    const palette = await nav.evaluate((el) => {
      const current = el.querySelector('[aria-current="page"]')!;
      const indicator = current.firstElementChild!;
      const other = el.querySelector('a:not([aria-current])')!;
      return [
        getComputedStyle(el).backgroundColor,
        getComputedStyle(el).borderColor,
        getComputedStyle(el).boxShadow,
        getComputedStyle(current).color,
        getComputedStyle(indicator).backgroundColor,
        getComputedStyle(other).color,
      ];
    });
    if (theme === 'dark') darkPalette = palette;
    else expect(palette).toEqual(darkPalette);
    for (const capsule of [nav, active, active.locator('div').first()]) {
      expect(
        await capsule.evaluate(
          (el) =>
            parseFloat(getComputedStyle(el).borderRadius) >= el.getBoundingClientRect().height / 2,
        ),
      ).toBe(true);
    }
    for (const link of await nav.getByRole('link').all()) {
      expect(
        await link.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const label = el.querySelector('span:last-child')!.getBoundingClientRect();
          return (
            box.width >= 44 &&
            box.height >= 44 &&
            label.left >= box.left &&
            label.right <= box.right
          );
        }),
      ).toBe(true);
    }
    if (info.project.name === 'mobile-375') {
      await page.screenshot({ path: info.outputPath('profile-' + theme + '.png') });
    }
    const support = nav.getByRole('link', { name: 'Поддержка', exact: true });
    await support.focus();
    await support.press('Enter');
    await expect(support).toHaveAttribute('aria-current', 'page');
  }
});
