import { AxeBuilder } from '@axe-core/playwright';
import { expect, post, test } from './site.js';
import { tour } from './tour.js';

async function problems(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => ['serious', 'critical'].includes(impact))
    .map(({ id, nodes }) => `${new URL(page.url()).pathname} ${id}: ${nodes[0].html}`);
}

for (const colorScheme of ['light', 'dark']) {
  test(`every page is free of serious problems, ${colorScheme}`, async ({ site, visit }) => {
    test.slow();
    const pages = await tour(site);
    const found = [];
    for (const [person, paths] of [
      [null, pages.open],
      [pages.admin, pages.signedIn],
    ]) {
      const page = await visit('/', person, { colorScheme });
      for (const path of paths) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        found.push(...(await problems(page)));
      }
    }
    expect(found).toEqual([]);
  });

  test(`open menus, dialogs and warnings are too, ${colorScheme}`, async ({ site, visit }) => {
    const listing = await post(await site.person(), { title: 'Opened up' });
    const person = await site.person();
    const found = [];
    const page = await visit('/?q=opened', person, { colorScheme });
    for (const name of ['Newest', 'Price', 'Condition', 'Pickup']) {
      await page.getByRole('button', { name }).click();
      found.push(...(await problems(page)));
    }
    await page.goto(`/item/${listing.id}`);
    await page.getByRole('button', { name: 'Report' }).click();
    await page.getByRole('button', { name: 'Send report' }).click();
    await expect(page.locator('.field-error')).toBeVisible();
    found.push(...(await problems(page)));
    await page.goto('/sell');
    await page.getByRole('button', { name: 'Put it up' }).click();
    await expect(page.locator('.field-error')).toHaveCount(6);
    found.push(...(await problems(page)));

    const phone = await visit('/?q=opened', person, {
      colorScheme,
      viewport: { width: 390, height: 844 },
    });
    await phone.getByRole('button', { name: 'Sort and filter' }).click();
    found.push(...(await problems(phone)));
    expect(found).toEqual([]);
  });
}
