import { listingForm, photo } from '../server/test/helpers.js';
import { Listing } from '../server/src/models/Listing.js';
import { expect, post, test } from './site.js';

// Prices and titles are unusual on purpose, so other tests on the same site don't get in the way.
const things = [
  ['Zephyr cycle, 21 gears', 2811, 'cycles', 'good', 'tilak'],
  ['Zephyr cycle, no gears', 1311, 'cycles', 'worn', 'nbh'],
  ['Zephyr kettle', 411, 'room', 'like-new', 'svbh'],
  ['Zephyr notes, all of them', 0, 'books', 'worn', 'kngh'],
];

let stocked = false;
test.beforeEach(async ({ site }) => {
  if (stocked) return;
  stocked = true;
  const seller = await site.person({ name: 'Rohan' });
  for (const [title, price, category, condition, spot] of things) {
    await post(seller, { title, price, category, condition, spot });
  }
});

const titles = (page) => page.locator('.tile-title');

test('typing finds things by part of a word, and Back undoes it', async ({ visit }) => {
  const page = await visit('/');
  await expect(page.getByRole('button', { name: 'Show me another' })).toBeVisible();
  await page.getByRole('combobox').pressSequentially('zephyr cyc');
  await expect(titles(page)).toHaveText(['Zephyr cycle, no gears', 'Zephyr cycle, 21 gears']);
  await expect(page).toHaveURL('/?q=zephyr+cyc');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Show me another' })).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveValue('');
});

// Goes on typing from the moment the address has changed, before the page has drawn what it says.
// On a slow phone that takes long enough for a letter or two.
const goOn = (page, ...keys) =>
  page.evaluate((keys) => {
    const special = {
      Backspace: () => document.execCommand('delete'),
      Clear: () => document.querySelector('[aria-label="Clear search"]').click(),
      Cycles: () =>
        [...document.querySelectorAll('.tab')]
          .find((tab) => /Cycles/.test(tab.textContent))
          .click(),
    };
    const typeThem = async () => {
      for (const key of keys) {
        if (special[key]) special[key]();
        else document.execCommand('insertText', false, key);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    };
    for (const step of ['pushState', 'replaceState']) {
      history[step] = (...entry) => {
        delete history.pushState;
        delete history.replaceState;
        history[step](...entry);
        queueMicrotask(typeThem);
      };
    }
  }, keys);

test('letters typed while the page catches up all stay, and it’s still one step back', async ({
  visit,
}) => {
  const page = await visit('/');
  const box = page.getByRole('combobox');
  await goOn(page, 'p', 'h', 'y', 'r');
  await box.pressSequentially('ze');
  await expect(page).toHaveURL('/?q=zephyr');
  await expect(box).toHaveValue('zephyr');
  await expect(titles(page)).toHaveCount(4);
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(box).toHaveValue('');
  await page.goForward();
  await expect(box).toHaveValue('zephyr');
});

test('a letter taken away while the page catches up is gone', async ({ visit }) => {
  const page = await visit('/?q=zephyr');
  const box = page.getByRole('combobox');
  await expect(titles(page)).toHaveCount(4);
  await goOn(page, 'Backspace');
  // In the middle of the box, so behind the word.
  await box.click();
  await page.keyboard.type(' k');
  await expect(box).toHaveValue('zephyr ');
  await expect(page).toHaveURL('/?q=zephyr');
  await expect(titles(page)).toHaveCount(4);
  await expect(box).toHaveValue('zephyr ');
});

test('a search cleared while the page catches up is gone', async ({ visit }) => {
  const page = await visit('/');
  const box = page.getByRole('combobox');
  const everything = page.getByRole('button', { name: 'Show me another' });
  await expect(everything).toBeVisible();
  await goOn(page, 'Clear');
  await box.pressSequentially('zep');
  await expect(box).toHaveValue('');
  await page.waitForTimeout(400);
  await expect(page).toHaveURL('/');
  await expect(box).toHaveValue('');
  await expect(everything).toBeVisible();
});

test('a category picked while the page catches up keeps the word', async ({ visit }) => {
  const page = await visit('/');
  const box = page.getByRole('combobox');
  await expect(titles(page).first()).toBeVisible();
  await goOn(page, 'Cycles');
  await box.pressSequentially('zeph');
  await expect(page).toHaveURL('/?q=zeph&category=cycles');
  await expect(box).toHaveValue('zeph');
});

test('a listing opened right after the last letter stays open', async ({ visit }) => {
  const page = await visit('/?q=zephyr');
  await expect(titles(page)).toHaveCount(4);
  await page.getByRole('combobox').click();
  // Both at once, because a person can be quicker than the search that is waiting for more letters.
  await page.evaluate(() => {
    document.execCommand('insertText', false, 's');
    [...document.querySelectorAll('.tile a')].find((a) => /kettle/.test(a.textContent)).click();
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zephyr kettle');
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\/item\//);
});

for (const way of ['Back', 'the logo']) {
  test(`${way} right after a letter is not undone`, async ({ visit }) => {
    const page = await visit('/');
    const box = page.getByRole('combobox');
    await box.fill('zephyr');
    await box.press('Enter');
    await expect(titles(page)).toHaveCount(4);
    await box.click();
    await page.evaluate((way) => {
      document.execCommand('insertText', false, 's');
      if (way === 'Back') history.back();
      else document.querySelector('.top-brand').click();
    }, way);
    await expect(page).toHaveURL('/');
    await page.waitForTimeout(400);
    await expect(page).toHaveURL('/');
    await expect(box).toHaveValue('');
  });
}

test('nor is going to a page that takes a while to arrive', async ({ visit }) => {
  const page = await visit('/');
  await page.route(/assets\/Wanted-/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    return route.continue();
  });
  await page.getByRole('combobox').click();
  await page.evaluate(() => {
    document.execCommand('insertText', false, 'z');
    document.querySelector('a[href="/wanted"]').click();
  });
  await expect(page).toHaveURL('/wanted');
});

test('a word typed on another page and left there is gone on the market', async ({ visit }) => {
  const page = await visit('/about');
  const box = page.getByRole('combobox');
  await box.fill('zephyr');
  await page.locator('.top-brand').click();
  await expect(page.getByRole('button', { name: 'Show me another' })).toBeVisible();
  await expect(box).toHaveValue('');
});

test('filters add up in the address, so a search can be shared', async ({ visit }) => {
  const page = await visit('/?q=zephyr');
  await expect(titles(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Condition' }).click();
  await page.locator('.choice', { hasText: 'Worn' }).click();
  await expect(titles(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Price' }).click();
  await page.getByLabel('Lowest price').fill('1000');
  await page.getByRole('button', { name: 'Set' }).click();
  await expect(titles(page)).toHaveText(['Zephyr cycle, no gears']);

  const friend = await visit(page.url());
  await expect(titles(friend)).toHaveText(['Zephyr cycle, no gears']);
  await friend.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(titles(friend)).toHaveCount(4);

  await page.goBack();
  await expect(titles(page)).toHaveCount(2);
});

test('pickup spots are picked by their painted names', async ({ visit }) => {
  const page = await visit('/?q=zephyr');
  await page.getByRole('button', { name: 'Pickup' }).click();
  await page.locator('.spot', { hasText: 'SVBH' }).click();
  await page.locator('.spot', { hasText: 'KNGH' }).click();
  await expect(titles(page)).toHaveText(['Zephyr notes, all of them', 'Zephyr kettle']);
  await expect(page).toHaveURL('/?q=zephyr&at=svbh%2Ckngh');
});

test('old links to places that are gone still open, and so does what was left there', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Rohan' });
  const quilt = await post(seller, { title: 'Quilt from before' });
  await Listing.updateOne({ _id: quilt.id }, { spot: 'library' });
  for (const at of ['library', 'azad', 'gate%2Ccanteen']) {
    const page = await visit(`/?q=quilt&at=${at}`);
    await expect(titles(page)).toHaveText(['Quilt from before']);
  }
  const page = await visit(`/item/${quilt.id}`, seller);
  await expect(page.locator('.listing-facts')).toHaveText(/^Good condition\. Posted /);
  await page.getByRole('link', { name: 'Print a notice' }).click();
  await expect(page.locator('.sheet-side')).toContainText('Good condition.');
  await expect(page.locator('.sheet-side')).not.toContainText('Pick it up');
});

test('sorting and categories work together, free things included', async ({ visit }) => {
  const page = await visit('/?q=zephyr');
  await page.getByRole('button', { name: 'Newest' }).click();
  await page.locator('.choice', { hasText: 'Dearest' }).click();
  await expect(page.locator('.tile-price')).toHaveText(['₹2,811', '₹1,311', '₹411', 'Free']);
  await page.locator('.tab', { hasText: 'Cycles' }).click();
  await expect(page.locator('.tile-price')).toHaveText(['₹2,811', '₹1,311']);
  await page.locator('.tab', { hasText: 'Free' }).click();
  await expect(titles(page)).toHaveText(['Zephyr notes, all of them']);
});

test('Back from a listing returns to the same place in the list', async ({ visit }) => {
  const page = await visit('/?q=zephyr', null, { viewport: { width: 390, height: 600 } });
  const last = page.locator('.tile-link').last();
  await last.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);
  await last.click();
  await expect(page.locator('.listing-title')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});

test('on a phone the filters open in a sheet', async ({ visit }) => {
  const page = await visit('/?q=zephyr', null, { viewport: { width: 390, height: 844 } });
  await page.getByRole('button', { name: 'Sort and filter' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Cheapest').check();
  await sheet.getByLabel('Worn').check();
  await sheet.getByRole('button', { name: 'Show 2 things' }).click();
  await expect(sheet).toBeHidden();
  await expect(titles(page)).toHaveText(['Zephyr notes, all of them', 'Zephyr cycle, no gears']);
  await expect(page.getByRole('button', { name: 'Filters, 2 on' })).toBeVisible();
});

test('a typed price counts without pressing Set', async ({ visit }) => {
  const page = await visit('/?q=zephyr', null, { viewport: { width: 390, height: 844 } });
  await page.getByRole('button', { name: 'Sort and filter' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Lowest price').fill('400');
  await sheet.getByLabel('Highest price').fill('1500');
  await sheet.getByRole('button', { name: /^Show \d+ things?$/ }).click();
  await expect(sheet).toBeHidden();
  await expect(titles(page)).toHaveText(['Zephyr kettle', 'Zephyr cycle, no gears']);
});

test('on a phone the bar leads back to the message from an open offer', async ({ site, visit }) => {
  const page = await visit('/?q=zephyr+kettle', await site.person(), {
    viewport: { width: 390, height: 700 },
  });
  await page.locator('.tile-link').click();
  await page.getByRole('button', { name: 'Make an offer' }).click();
  await expect(page.getByLabel('Your offer')).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.listing-bar').getByRole('button', { name: 'Message Rohan' }).click();
  await expect(page.getByRole('textbox', { name: 'Message Rohan' })).toBeFocused();
});

test('the headline only changes when asked', async ({ visit }) => {
  const page = await visit('/');
  const link = page.locator('h1 a');
  const before = await link.getAttribute('href');
  await page.waitForTimeout(1500);
  await expect(link).toHaveAttribute('href', before);
  await page.getByRole('button', { name: 'Show me another' }).click();
  await expect(link).not.toHaveAttribute('href', before);
});

test('on a phone the headline photo keeps the shape it was taken in', async ({ site, visit }) => {
  const seller = await site.person();
  for (const [title, width, height] of [
    ['Upright picture', 900, 1200],
    ['Wide picture', 1200, 900],
  ]) {
    const form = listingForm({ title }, [await photo(width, height)]);
    await seller.post('/api/listings', form);
    const found = await seller.get(`/api/listings?q=${encodeURIComponent(title)}`);
    // The headline is a random pick, so this makes it the only one there is.
    const before = (tab) =>
      tab.route(`${site.url}/`, async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
          /(id="first">)(.*?)(<\/script>)/s,
          (all, start, json, end) =>
            start + JSON.stringify({ ...JSON.parse(json), picks: found.body }) + end,
        );
        return route.fulfill({ response, body });
      });
    const page = await visit('/', null, { viewport: { width: 390, height: 844 }, before });
    await expect(page.locator('h1')).toContainText(title);
    const box = await page.locator('.headline-photo img').boundingBox();
    expect(box.height > box.width, title).toBe(height > width);
  }
});

test('a search with no results says what to try, with nothing to sort', async ({ visit }) => {
  const page = await visit('/?q=zephyr+spaceship');
  await expect(page.getByRole('heading', { name: 'Nothing like that right now' })).toBeVisible();
  await expect(page.getByText('0 things')).toHaveCount(0);
  await expect(page.locator('.tab')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Newest' })).toHaveCount(0);

  // Filters that hide everything stay, so they can be taken off again.
  await page.goto('/?q=zephyr&at=raman');
  await page.getByRole('button', { name: 'Raman' }).click();
  await page.locator('.spot', { hasText: 'Raman' }).click();
  await expect(titles(page)).toHaveCount(4);
});

test('on a phone the chosen category slides into view', async ({ visit }) => {
  const phone = { viewport: { width: 390, height: 844 } };
  const page = await visit('/?q=zephyr&category=free', null, phone);
  const chosen = page.locator('.tab[aria-current]');
  await expect(chosen).toContainText('Free');
  await expect(chosen).toBeInViewport({ ratio: 1 });
});

test('on a phone the message bar makes way for the message box', async ({ visit }) => {
  const page = await visit('/?q=zephyr+kettle', null, { viewport: { width: 390, height: 700 } });
  await page.locator('.tile-link').click();
  const bar = page.locator('.listing-bar');
  await bar.getByRole('button', { name: 'Message Rohan' }).click();
  await expect(page.getByRole('textbox', { name: 'Message Rohan' })).toBeFocused();
  await expect(bar).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toBeVisible();
});
