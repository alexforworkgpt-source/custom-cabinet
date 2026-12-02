import { expect, test } from '@playwright/test';
import { prepareAuthenticatedPage } from './cabinetTestHarness';
import { mobileNavigationResponses } from './mobileNavigationFixture';

test('floating navigation retains its dark palette and capsule shape', async ({
  context,
}, info) => {
  let darkPalette: string[] | undefined;
  for (const theme of ['dark', 'light']) {
    const page = await context.newPage();
    await prepareAuthenticatedPage(page, {
      language: 'ru',
      responses: {
        ...mobileNavigationResponses,
        '/api/cabinet/branding/colors': { darkBackground: '#0B0F14', darkSurface: '#0F1720' },
      },
    });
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
    const light = theme === 'light';
    await expect(nav).toHaveCSS(
      'background-color',
      light ? 'rgba(13, 19, 26, 0.7)' : 'rgba(12, 17, 24, 0.75)',
    );
    await expect(nav).toHaveCSS(
      'backdrop-filter',
      light ? 'blur(12px) brightness(0.35)' : 'blur(12px)',
    );
    const palette = await nav.evaluate((el) => {
      const current = el.querySelector('[aria-current="page"]')!;
      const indicator = current.firstElementChild!;
      const other = el.querySelector('a:not([aria-current])')!;
      return [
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
      const initialBox = await nav.boundingBox();
      await page.mouse.move(160, 300);
      await page.mouse.wheel(0, 320);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await nav.boundingBox()).toEqual(initialBox);
      await page.screenshot({ path: info.outputPath('profile-' + theme + '.png') });
    }
    const support = nav.getByRole('link', { name: 'Поддержка', exact: true });
    await support.focus();
    await support.press('Enter');
    await expect(support).toHaveAttribute('aria-current', 'page');
  }
});
