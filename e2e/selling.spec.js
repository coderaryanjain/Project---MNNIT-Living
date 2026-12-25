import sharp from 'sharp';
import { photo } from '../server/test/helpers.js';
import { expect, post, test } from './site.js';

const file = (name, buffer) => ({ name, mimeType: 'image/jpeg', buffer });
const picker = (page) => page.locator('.photos input');
const thumbs = (page) => page.locator('.photos img');
const sources = (page) => thumbs(page).evaluateAll((all) => all.map((img) => img.src));

async function fillIn(page, title) {
  await picker(page).setInputFiles([
    file('front.jpg', await photo(900, 1200)),
    file('back.jpg', await photo(900, 1200, '#335577')),
  ]);
  await expect(thumbs(page)).toHaveCount(2);
  await page.getByLabel('What is it?').fill(title);
  await page.getByLabel('Price', { exact: true }).fill('1,350');
  await page.locator('.block', { hasText: 'Sports' }).click();
  await page.locator('.block', { hasText: 'Good' }).click();
  await page.getByLabel('Anything they should know?').fill('Restrung in August.');
  await page.locator('.spot', { hasText: 'Patel' }).click();
}

test('an empty form names every gap and goes to the first', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page.locator('.field-error')).toHaveText([
    'Add at least one photo.',
    'Say what it is.',
    'Set a price in whole rupees.',
    'Pick a category.',
    'Say what shape it is in.',
    'Pick a spot from the list.',
  ]);
  await expect(picker(page)).toBeFocused();
});

test('a half-filled form survives a refresh, then goes up once', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await fillIn(page, 'Yonex racket');
  await expect(page.locator('.sell-preview .tile-price')).toHaveText('₹1,350');
  await expect(page.locator('.sell-preview .tag')).toHaveText('Patel');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByText('This is what you had last time.')).toBeVisible();
  await expect(page.getByLabel('What is it?')).toHaveValue('Yonex racket');
  await expect(page.locator('.block:has(:checked)')).toHaveText(['Sports', 'Good']);
  await expect(thumbs(page)).toHaveCount(2);

  // The first answer gets lost on the way back, after the server has already saved the listing.
  let lost = false;
  await page.route('**/api/listings', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.continue();
    lost = true;
    await route.fetch();
    return route.abort('connectionfailed');
  });
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await page.getByRole('button', { name: 'Put it up' }).dblclick();
  await expect(page.locator('.listing-title')).toHaveText('Yonex racket');
  await expect(page.locator('.gallery-strip img')).toHaveCount(2);

  await page.goto('/?q=yonex');
  await expect(page.locator('.tile')).toHaveCount(1);
  await page.goto('/sell');
  await expect(page.getByLabel('What is it?')).toHaveValue('');
});

// Puts a place that's gone into the form this browser has kept, once it has kept all of it.
const makeOld = () =>
  new Promise((resolve) => {
    indexedDB.open('mnnit-living').onsuccess = ({ target: { result: storage } }) => {
      const change = storage.transaction('drafts', 'readwrite');
      const drafts = change.objectStore('drafts');
      let done = false;
      drafts.get('sell/fields').onsuccess = ({ target: { result: kept } }) => {
        if (kept?.value.spot !== 'patel') return;
        kept.value.spot = 'library';
        drafts.put(kept, 'sell/fields');
        done = true;
      };
      change.oncomplete = () => {
        storage.close();
        resolve(done);
      };
    };
  });

test('a half-filled form with a place that’s gone asks for another before it sends anything', async ({
  site,
  visit,
}) => {
  const page = await visit('/sell', await site.person());
  let sent = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/listings')) sent += 1;
  });
  await fillIn(page, 'Cricket pads');
  await expect.poll(() => page.evaluate(makeOld)).toBe(true);
  await page.reload();
  await expect(page.getByText('This is what you had last time.')).toBeVisible();
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page.locator('.field-error')).toHaveText(['Pick a spot from the list.']);
  expect(sent).toBe(0);
  await page.locator('.spot', { hasText: 'NBH' }).click();
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page.locator('.listing-title')).toHaveText('Cricket pads');
});

test('a big sideways phone photo is shrunk and turned upright before it is sent', async ({
  site,
  visit,
}) => {
  const grain = { type: 'gaussian', mean: 120, sigma: 30 };
  const phone = await sharp({ create: { width: 4000, height: 3000, channels: 3, noise: grain } })
    .jpeg({ quality: 92 })
    .withExif({ IFD0: { Make: 'PhoneMaker' } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const page = await visit('/sell', await site.person());
  await picker(page).setInputFiles(file('phone.jpg', phone));
  await expect(thumbs(page)).toHaveCount(1);
  const size = await thumbs(page).evaluate(async (img) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(size).toEqual([1200, 1600]);
});

test('files that are not photos and a sixth photo are turned away', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await picker(page).setInputFiles(file('notes.jpg', Buffer.from('only text')));
  await expect(page.getByText('“notes.jpg” isn’t a photo we can read.')).toBeVisible();
  const small = await photo(300, 400);
  await picker(page).setInputFiles(Array.from({ length: 6 }, (_, i) => file(`${i}.jpg`, small)));
  await expect(thumbs(page)).toHaveCount(5);
  await expect(page.getByText('Five photos is the most')).toBeVisible();
});

test('photos can be moved with the arrow, dragged and removed', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  const colours = ['#aa3322', '#22aa33', '#3322aa'];
  for (const [i, colour] of colours.entries()) {
    await picker(page).setInputFiles(file(`${i}.jpg`, await photo(300, 400, colour)));
    await expect(thumbs(page)).toHaveCount(i + 1);
  }
  const [a, b, c] = await sources(page);
  await page.getByRole('button', { name: 'Move photo 2 earlier' }).click();
  await expect.poll(() => sources(page)).toEqual([b, a, c]);
  // The cover has no arrow, so the cursor goes to the one that swaps them back. Pressing on and on
  // must never end up removing something.
  const arrow = page.getByRole('button', { name: 'Move photo 2 earlier' });
  await expect(arrow).toBeFocused();
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('Enter');
  await expect.poll(() => sources(page)).toEqual([b, a, c]);
  await page.locator('.photos li').nth(2).dragTo(page.locator('.photos li').nth(0));
  await expect.poll(() => sources(page)).toEqual([c, b, a]);
  await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await expect.poll(() => sources(page)).toEqual([b, a]);
  await expect(page.getByRole('button', { name: 'Remove photo 1' })).toBeFocused();
  for (let i = 0; i < 2; i += 1) await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await expect(picker(page)).toBeFocused();
});

test('the seller can edit, reserve, sell, put back and delete', async ({ site, visit }) => {
  const seller = await site.person();
  const listing = await post(seller, { title: 'Study lamp', price: 300 }, 3);
  const page = await visit(`/item/${listing.id}`, seller);
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('What is it?')).toHaveValue('Study lamp');
  await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await page.getByLabel('Giving it away').check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.listing-price')).toHaveText('Free');
  await expect(page.locator('.gallery-strip img')).toHaveCount(2);

  const stamp = page.locator('.gallery .stamp');
  await page.getByRole('button', { name: 'Mark as reserved' }).click();
  await expect(stamp).toHaveText('Reserved');
  await page.getByRole('button', { name: 'Mark as sold' }).click();
  await expect(stamp).toHaveText('Sold');
  await page.getByRole('button', { name: 'Put it back up' }).click();
  await expect(stamp).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.locator('.listing-title')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete it' }).click();
  await expect(page).toHaveURL('/me/listings');
  await page.goto(`/item/${listing.id}`);
  await expect(page.getByRole('heading', { name: 'This isn’t here any more' })).toBeVisible();
});

test('nobody else gets the seller’s controls', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Not yours' });
  for (const person of [await site.person(), null]) {
    const page = await visit(`/item/${listing.id}`, person);
    await expect(page.locator('.message-box')).toBeVisible();
    await expect(page.locator('.owner')).toHaveCount(0);
    await page.goto(`/item/${listing.id}/edit`);
    // Signed out, it might be theirs.
    const refusal = person ? 'Only the seller can edit this' : 'Sign in';
    await expect(page.getByRole('heading', { name: refusal })).toBeVisible();
  }
});

test('someone signed out can fill the form in and keeps it through signing in', async ({
  visit,
}) => {
  const page = await visit('/sell');
  await fillIn(page, 'Bucket and mug');
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page).toHaveURL('/signin?next=%2Fsell');
  await page.goto('/sell');
  await expect(page.getByLabel('What is it?')).toHaveValue('Bucket and mug');
  await expect(thumbs(page)).toHaveCount(2);
});
