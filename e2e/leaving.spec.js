import sharp from 'sharp';
import { dayInIndia, plainDay } from '../shared/format.js';
import { Listing } from '../server/src/models/Listing.js';
import { expect, post, test } from './site.js';

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => dayInIndia(new Date(Date.now() + days * DAY));

test('a leaving date opens the profile, marks the listings and can be cleared', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const listing = await post(seller, { title: 'Bookshelf' });
  await post(seller, { title: 'Clothes rack' });
  const date = inDays(20);

  const page = await visit('/me/settings', seller);
  const part = page.getByRole('region', { name: 'Leaving campus' });
  await part.getByLabel('The day you leave').fill(inDays(-2));
  await part.getByRole('button', { name: 'Save' }).click();
  await expect(part.getByText('That day has already gone by.')).toBeVisible();
  await part.getByLabel('The day you leave').fill(date);
  await part.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Your page and your listings say so now.')).toBeVisible();

  const other = await visit(`/people/${seller.id}`);
  const headline = `Rohan is leaving on ${plainDay(date)}. 2 things to go`;
  await expect(other.getByRole('heading', { level: 1 })).toHaveText(headline);
  await expect(other.getByText('Rohan Mishra')).toBeVisible();
  await expect(other.locator('.tile').first()).toContainText(`Must go by ${plainDay(date)}`);
  await other.goto(`/item/${listing.id}`);
  await expect(other.locator('.listing-go')).toHaveText(`Must go by ${plainDay(date)}`);
  await page.goto(`/people/${seller.id}/notice`);
  await expect(page.locator('.sheet-name')).toHaveText(headline);

  await page.goto('/me/settings');
  await part.getByRole('button', { name: 'Clear it' }).click();
  await part.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await other.goto(`/people/${seller.id}`);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('Rohan Mishra');
});

test('old listings ask if they are still there, and one tap brings one back', async ({
  site,
  visit,
}) => {
  const seller = await site.person();
  const month = await post(seller, { title: 'Quokka poster' });
  const old = await post(seller, { title: 'Quokka lamp' });
  await post(seller, { title: 'Quokka mug' });
  const age = (id, days) =>
    Listing.updateOne({ _id: id }, { freshUntil: new Date(Date.now() + (45 - days) * DAY) });
  await age(month.id, 31);
  await age(old.id, 50);

  const market = await visit('/?q=quokka');
  await expect(market.locator('.tile')).toHaveCount(2);
  const page = await visit('/me/listings', seller);
  await expect(page.locator('.still')).toHaveCount(2);
  await expect(page.getByText('It’s been a month. Still have it?')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, put it back' }).click();
  await expect(page.getByText('It’s up for another 45 days.')).toBeVisible();
  await expect(page.locator('.still')).toHaveCount(1);
  await market.reload();
  await expect(market.locator('.tile')).toHaveCount(3);

  await page.getByRole('link', { name: 'It’s gone' }).click();
  await expect(page).toHaveURL(`/item/${month.id}`);
  await page.getByRole('button', { name: 'Yes, keep it up' }).click();
  await expect(page.locator('.still')).toHaveCount(0);
});

test('saved things say how much they have come down', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Rice cooker', price: 1500 });
  const buyer = await site.person();
  await buyer.put(`/api/listings/${listing.id}/save`);
  await Listing.updateOne({ _id: listing.id }, { price: 1200 });
  const page = await visit('/me/saved', buyer);
  await expect(page.locator('.tile')).toContainText('₹300 less than when you saved it');
});

test('it can be added to a home screen, with icons of the right size', async ({ site, visit }) => {
  const page = await visit('/');
  const link = await page.locator('link[rel=manifest]').getAttribute('href');
  const response = await fetch(site.url + link);
  expect(response.headers.get('content-type')).toContain('manifest+json');
  const manifest = await response.json();
  for (const { src, sizes } of manifest.icons) {
    const { width, height } = await sharp(
      Buffer.from(await (await fetch(site.url + src)).arrayBuffer()),
    ).metadata();
    expect(`${width}x${height}`).toBe(sizes);
  }
  const chrome = await page.context().newCDPSession(page);
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  // Test browsers are private windows, which can't install anything. Nothing else may be wrong.
  const others = installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito');
  expect(others).toEqual([]);
});
