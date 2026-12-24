import { Miss } from '../server/src/models/Miss.js';
import { expect, post, test, theAdmin } from './site.js';

const row = (page, name) => page.getByRole('row').filter({ hasText: name });
const inAll = async (page, name) =>
  Number(await row(page, name).locator('.numbers-count').first().textContent());

test('an admin sees how the site is doing beside the reports', async ({ site, visit }) => {
  const seller = await site.person({ name: 'Rohan' });
  await post(seller, { title: 'Rubber duck' });
  const page = await visit('/admin', await theAdmin(site));
  await expect(page.getByRole('heading', { name: 'Numbers' })).toBeVisible();
  const before = await inAll(page, 'Things posted');
  expect(before).toBeGreaterThan(0);
  const duck = await post(seller, { title: 'Rubber duck, large', price: 1250 });
  await seller.post(`/api/listings/${duck.id}/status`, { status: 'sold' });
  await page.reload();
  await expect.poll(() => inAll(page, 'Things posted')).toBeGreaterThan(before);
  await expect(row(page, 'Things sold')).toContainText('for ₹');
  await expect(page.getByRole('columnheader', { name: 'Last 7 days' })).toBeVisible();
});

test('a search typed letter by letter counts once, when it has come to rest', async ({
  site,
  visit,
}) => {
  const page = await visit('/', await site.person());
  const box = page.getByRole('combobox', { name: 'Search everything for sale' });
  await box.click();
  // Slowly enough for the results to follow every few letters.
  await page.keyboard.type('zither', { delay: 300 });
  await expect(page).toHaveURL('/?q=zither');
  await expect(page.getByRole('heading', { name: 'Nothing like that right now' })).toBeVisible();
  const found = () => Miss.find({ words: /^zi/ }).lean();
  await page.waitForTimeout(1000);
  expect(await found()).toEqual([]);
  await expect.poll(async () => (await found()).length, { timeout: 6000 }).toBe(1);
  // It's the same search, so Enter doesn't add to it.
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const [{ words, count }] = await found();
  expect([words, count]).toEqual(['zither', 1]);

  const other = await visit('/about');
  await other.getByRole('combobox').fill('Zither');
  await other.keyboard.press('Enter');
  await expect.poll(async () => (await found())[0].count).toBe(2);

  const admin = await visit('/admin', await theAdmin(site));
  const list = admin.getByRole('region', { name: 'Looked for, not found' });
  await expect(list.getByRole('listitem').filter({ hasText: 'zither' })).toContainText('2 times');
});
