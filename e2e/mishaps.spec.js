import { readdirSync, readFileSync } from 'node:fs';
import { photo } from '../server/test/helpers.js';
import { Listing } from '../server/src/models/Listing.js';
import { expect, member, password, post, test } from './site.js';

// A shared computer, bad wifi, a change of mind halfway.

const file = async (colour) => ({
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  buffer: await photo(900, 1200, colour),
});
const title = (page) => page.getByLabel('What is it?');
const thumbs = (page) => page.locator('.photos img');
const putItUp = (page) => page.getByRole('button', { name: 'Put it up' });

async function fillIn(page, name) {
  await page.locator('.photos input').setInputFiles([await file()]);
  await expect(thumbs(page)).toHaveCount(1);
  await title(page).fill(name);
  await page.getByLabel('Price', { exact: true }).fill('800');
  await page.locator('.block', { hasText: 'Sports' }).click();
  await page.locator('.block', { hasText: 'Good' }).click();
  await page.locator('.spot', { hasText: 'Patel' }).click();
}
async function signIn(page, email) {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
}
const lose = (page, address, method) =>
  page.route(address, async (route) => {
    if (method && route.request().method() !== method) return route.fallback();
    return route.abort('connectionfailed');
  });

test('on a shared computer the next person finds nothing of the last one', async ({
  site,
  visit,
}) => {
  const listing = await post(await site.person({ name: 'Rohan' }), { title: 'Boombox' });
  const priya = await member(site, 'shared.priya@example.com');
  await member(site, 'shared.kabir@example.com', 'Kabir Anand');
  const page = await visit(`/item/${listing.id}`, priya);
  const box = page.getByLabel('Message Rohan');
  await box.fill('My room is Tilak 214, call me');
  await page.goto('/sell');
  await fillIn(page, 'Hers, not his');
  await page.getByRole('button', { name: 'Priya' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  expect((await page.context().cookies()).some(({ name }) => name === 'sid')).toBe(false);

  const nothingLeft = async () => {
    await page.goto(`/item/${listing.id}`);
    await expect(box).toHaveValue('');
    await page.goto('/sell');
    await expect(title(page)).toHaveValue('');
    await expect(thumbs(page)).toHaveCount(0);
  };
  await nothingLeft();
  await signIn(page, 'shared.kabir@example.com');
  await nothingLeft();
});

// A page that is left while it's opening the browser's storage for the first time can keep the next
// one from ever getting an answer.
const goSilent = () => {
  IDBFactory.prototype.open = () => ({});
};

test('when the browser’s storage never answers, everything goes on without it', async ({
  site,
  visit,
}) => {
  const email = 'no.answer@example.com';
  const page = await visit('/me/settings', await member(site, email), {
    before: (tab) => tab.addInitScript(goSilent),
  });
  const done = page.waitForResponse('**/api/auth/signout');
  const left = page.waitForRequest(`${site.url}/`);
  await page.getByRole('button', { name: 'Sign out' }).last().click();
  await done;
  const from = Date.now();
  await left;
  expect(Date.now() - from).toBeLessThan(2500);
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

  await signIn(page, email);
  await page.goto('/sell');
  await fillIn(page, 'Goes up all the same');
  await putItUp(page).click();
  await expect(page.locator('.listing-title')).toHaveText('Goes up all the same');
});

test('a draft that could not be cleared then never shows up for the next person', async ({
  site,
  visit,
}) => {
  await member(site, 'left.behind@example.com');
  await member(site, 'comes.next@example.com', 'Kabir Anand');
  const page = await visit('/sell', null, {
    before: (tab) => tab.addInitScript(`if (sessionStorage.silent) (${goSilent})()`),
  });
  // Written before signing in, so nothing says whose it is.
  await fillIn(page, 'Hers, not his');
  await page.reload();
  await expect(title(page)).toHaveValue('Hers, not his');
  await page.evaluate(() => (sessionStorage.silent = 'yes'));
  await signIn(page, 'left.behind@example.com');
  await page.getByRole('button', { name: 'Priya' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.evaluate(() => delete sessionStorage.silent);

  const nothingLeft = async () => {
    await page.goto('/sell');
    await expect(title(page)).toHaveValue('');
    await expect(thumbs(page)).toHaveCount(0);
  };
  await nothingLeft();
  await signIn(page, 'comes.next@example.com');
  await nothingLeft();
  // His own are kept as ever.
  await title(page).fill('His own');
  await page.reload();
  await expect(title(page)).toHaveValue('His own');
});

// Browsers keep a page as it was for a while after leaving it, and when that's gone they may still
// have what the server sent. The browser the tests use has the first switched off.
for (const [kept, ignoreDefaultArgs] of [
  ['as they were', ['--disable-back-forward-cache']],
  ['only as they were sent', []],
]) {
  const open = (playwright) => playwright.chromium.launch({ channel: 'chrome', ignoreDefaultArgs });

  test(`Back after signing out shows nothing of the last person, with pages kept ${kept}`, async ({
    site,
    playwright,
  }) => {
    const browser = await open(playwright);
    const email = `went.back.${ignoreDefaultArgs.length}@example.com`;
    const person = await member(site, email);
    const context = await browser.newContext({ baseURL: site.url });
    await context.addCookies([{ name: 'sid', value: person.jar.get('sid'), url: site.url }]);
    const page = await context.newPage();
    // Looks at every frame, because it may only be there for a moment.
    const seen = [];
    await page.exposeFunction('saw', (what) => seen.push(what));
    await page.addInitScript(() => {
      const look = () => {
        const text = document.body?.innerText ?? '';
        if (document.body?.checkVisibility() && /Priya|went\.back/.test(text)) window.saw(text);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto('/me/listings');
    await page.goto('/me/settings');
    await expect(page.getByText(email).first()).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).last().click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

    for (let i = 0; i < 2; i += 1) {
      seen.length = 0;
      await page.evaluate(() => window.history.back());
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      await page.waitForTimeout(400);
      expect(seen).toEqual([]);
    }
    await browser.close();
  });

  test(`Back after signing in with Google shows the site signed in, with pages kept ${kept}`, async ({
    site,
    playwright,
  }) => {
    const browser = await open(playwright);
    const email = `back.from.google.${ignoreDefaultArgs.length}@example.com`;
    await member(site, email);
    const listing = await post(await site.person({ name: 'Rohan' }), { title: 'Kept page' });
    const page = await (await browser.newContext({ baseURL: site.url })).newPage();
    await page.goto(`/item/${listing.id}`);
    await page.getByLabel('Message Rohan').fill('Before I left');
    await page.goto('/signin');
    site.google.be({ email });
    await page.getByRole('link', { name: 'Continue with Google' }).click();
    await page.getByRole('link', { name: 'Yes, go on' }).click();
    const account = page.locator('.top-nav').getByRole('button', { name: 'Priya' });
    await expect(account).toBeVisible();

    // Past Google and the sign-in page, to the one from before.
    await page.evaluate(() => window.history.go(-3));
    await expect(page).toHaveURL(`/item/${listing.id}`);
    await expect(account).toBeVisible();
    await expect(page.getByLabel('Message Rohan')).toHaveValue('Before I left');
    await browser.close();
  });
}

test('a session ended from elsewhere takes the half-written listing off the screen, not away', async ({
  site,
  visit,
}) => {
  const email = 'ended@example.com';
  const page = await visit('/sell', await member(site, email));
  await fillIn(page, 'Only for her');
  await page.waitForTimeout(300);
  const elsewhere = site.visitor();
  await elsewhere.post('/api/auth/signin', { email, password });
  await elsewhere.post('/api/me/password', { current: password, password: 'a new one for now' });
  await expect(page).toHaveURL('/signin?next=%2Fsell');

  await elsewhere.post('/api/me/password', { current: 'a new one for now', password });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(title(page)).toHaveValue('Only for her');
  await expect(thumbs(page)).toHaveCount(1);
});

test('a half-typed wanted post survives a reload', async ({ site, visit }) => {
  const page = await visit('/wanted/new', await site.person());
  await page.getByLabel('What do you need?').fill('A sitar, any size');
  await page.locator('.block', { hasText: 'Music' }).click();
  await page.reload();
  await expect(page.getByLabel('What do you need?')).toHaveValue('A sitar, any size');
  await expect(page.locator('.block:has(:checked)')).toHaveText('Music');
});

test('a half-typed wanted post only loses a place that isn’t on the list any more', async ({
  site,
  visit,
}) => {
  const page = await visit('/wanted/new', await site.person());
  await page.getByLabel('What do you need?').fill('Mosquito net');
  await page.locator('.spot', { hasText: 'Patel' }).click();
  await page.evaluate(() => {
    const kept = sessionStorage.getItem('draft:wanted');
    sessionStorage.setItem('draft:wanted', kept.replace('patel', 'library'));
  });
  await page.reload();
  await expect(page.getByLabel('What do you need?')).toHaveValue('Mosquito net');
  await page.getByRole('button', { name: 'Post it' }).click();
  await expect(page.getByText('It’s on the board.')).toBeVisible();
  await expect(page.locator('.own-notice .notice-facts .tag')).toHaveCount(0);
});

test('deleting an account takes its drafts along', async ({ site, visit }) => {
  const page = await visit('/sell', await member(site, 'leaver@example.com'));
  await fillIn(page, 'Never posted');
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Delete your account' }).click();
  await page.getByRole('dialog').getByLabel('Your password').fill(password);
  await page.getByRole('button', { name: 'Delete it all' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.goto('/sell');
  await expect(title(page)).toHaveValue('');
});

test('after a failed try the cursor stays where someone is typing', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await putItUp(page).click();
  await expect(page.locator('.photos input')).toBeFocused();
  await title(page).click();
  await page.keyboard.type('Hero cycle');
  await expect(title(page)).toHaveValue('Hero cycle');
  await expect(page.getByLabel('Price', { exact: true })).toHaveValue('');
});

test('photos that are still being shrunk are waited for', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await page.evaluate(() => {
    const open = window.createImageBitmap;
    window.createImageBitmap = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return open(...args);
    };
  });
  await fillIn(page, 'Three photos');
  await page.locator('.photos input').setInputFiles([await file('#224466'), await file('#446622')]);
  await page.locator('.sell-send').click();
  await expect(page.locator('.listing-title')).toHaveText('Three photos');
  await expect(page.locator('.gallery-strip img')).toHaveCount(3);
});

test('sending that takes a while says so, and nothing moves', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person(), {
    viewport: { width: 320, height: 640 },
    before: (tab) => tab.clock.install(),
  });
  const button = page.locator('.sell-send');
  const news = page.locator('.sell-slow');
  let answer;
  await page.route('**/api/listings**', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    const arrives = await new Promise((resolve) => (answer = resolve));
    return arrives ? route.continue() : route.abort('connectionfailed');
  });
  // Where the button is on the page, and how long the page is.
  const measure = () =>
    button.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const all = document.documentElement;
      return [left, top - all.getBoundingClientRect().top, width, height, all.scrollHeight];
    });
  // The clock is stopped and moved by hand, so it's the same on a slow computer.
  const sendSlowly = async () => {
    const before = await measure();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await button.click();
    await page.clock.runFor(3000);
    await expect(button).toHaveText('Sending…');
    // Screen readers only read out what changes in a place that was already there.
    await expect(news).toHaveRole('status');
    await expect(news).toBeEmpty();
    await page.clock.runFor(2000);
    await expect(news).toContainText('Still sending');
    expect(await measure()).toEqual(before);
    await page.clock.resume();
  };

  await fillIn(page, 'Takes a while');
  await sendSlowly();
  await expect(news).toContainText(/photo/i);
  answer(true);
  await expect(page.locator('.listing-title')).toHaveText('Takes a while');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Price', { exact: true }).fill('700');
  await sendSlowly();
  await expect(news).not.toContainText(/photo/i);
  answer(false);
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await expect(news).toBeEmpty();
});

test('someone who leaves while it is being sent is not pulled back', async ({ site, visit }) => {
  const page = await visit('/sell', await site.person());
  await fillIn(page, 'Sent in the background');
  let send;
  const held = new Promise((resolve) => (send = resolve));
  await page.route('**/api/listings', async (route) => {
    if (route.request().method() === 'POST') await held;
    return route.continue();
  });
  await putItUp(page).click();
  await page.locator('.top-nav').getByRole('link', { name: 'Inbox' }).click();
  await expect(page).toHaveURL('/inbox');
  send();
  await expect(page.getByText('It’s up.')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL('/inbox');
});

test('someone who left hears that it didn’t arrive, and has time to read it', async ({
  site,
  visit,
}) => {
  const page = await visit('/sell', await site.person(), { before: (tab) => tab.clock.install() });
  await fillIn(page, 'Left behind');
  let fail;
  const held = new Promise((resolve) => (fail = resolve));
  await page.route('**/api/listings', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await held;
    return route.abort('connectionfailed');
  });
  await putItUp(page).click();
  await page.locator('.top-nav').getByRole('link', { name: 'Inbox' }).click();
  await expect(page).toHaveURL('/inbox');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  fail();
  const line = page.getByText('“Left behind” didn’t go through. Can’t reach the site.');
  await expect(line).toBeVisible();
  await page.clock.runFor(7000);
  await expect(line).toBeVisible();
  await page.clock.runFor(5000);
  await expect(line).toBeHidden();
});

test('a correction made after a lost answer still counts', async ({ site, visit }) => {
  const seller = await site.person();
  const page = await visit('/sell', seller);
  await fillIn(page, 'Corrected later');
  let lost = false;
  await page.route('**/api/listings', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.continue();
    lost = true;
    await route.fetch();
    return route.abort('connectionfailed');
  });
  await putItUp(page).click();
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await page.getByLabel('Price', { exact: true }).fill('650');
  await page.locator('.photos input').setInputFiles([await file('#224466')]);
  await expect(thumbs(page)).toHaveCount(2);
  await putItUp(page).click();
  await expect(page.locator('.listing-price')).toHaveText('₹650');
  await expect(page.locator('.gallery-strip img')).toHaveCount(2);
  expect(await Listing.countDocuments({ seller: seller.id })).toBe(1);
});

test('something else written over it much later is something else', async ({ site, visit }) => {
  const seller = await site.person();
  const page = await visit('/about', seller);
  await page.clock.install();
  await page.goto('/sell');
  await fillIn(page, 'Air cooler');
  let lost = false;
  await page.route('**/api/listings', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.continue();
    lost = true;
    await route.fetch();
    return route.abort('connectionfailed');
  });
  await putItUp(page).click();
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await page.clock.fastForward('20:00');
  await title(page).fill('Mattress');
  await putItUp(page).click();
  await expect(page.locator('.listing-title')).toHaveText('Mattress');
  const titles = (await Listing.find({ seller: seller.id })).map((item) => item.title);
  expect(titles.sort()).toEqual(['Air cooler', 'Mattress']);
});

test('bad wifi does not throw an edit away', async ({ site, visit }) => {
  const seller = await site.person();
  const listing = await post(seller, { title: 'Before the edit' });
  const page = await visit('/about', seller);
  await page.clock.install();
  await page.goto(`/item/${listing.id}/edit`);
  await title(page).fill('After the edit');
  let tries = 0;
  const address = `**/api/listings/${listing.id}`;
  await page.route(address, (route) => {
    tries += 1;
    return route.abort('connectionfailed');
  });
  // Coming back to the tab after a while asks for the listing again.
  await page.clock.fastForward(60_000);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
  );
  for (let i = 0; i < 12; i += 1) await page.clock.runFor(1000);
  expect(tries).toBeGreaterThan(2);
  await expect(title(page)).toHaveValue('After the edit');
  await page.unroute(address);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.listing-title')).toHaveText('After the edit');
});

test('opening the edit form without touching it keeps nothing', async ({ site, visit }) => {
  const seller = await site.person();
  const listing = await post(seller, { title: 'Price cut', price: 900 });
  const page = await visit(`/item/${listing.id}/edit`, seller);
  await expect(page.getByLabel('Price', { exact: true })).toHaveValue('900');
  await page.waitForTimeout(300);
  await Listing.updateOne({ _id: listing.id }, { price: 700 });
  await page.reload();
  await expect(page.getByLabel('Price', { exact: true })).toHaveValue('700');
});

test('with no signal, buttons say so', async ({ site, visit }) => {
  const listing = await post(await site.person({ name: 'Rohan' }), { title: 'No bars here' });
  const page = await visit(`/item/${listing.id}`, await site.person());
  await page.getByLabel('Message Rohan').fill('Anyone there?');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent. The answer will be in your inbox.')).toBeVisible();
});

test('a page that cannot be fetched says so and can be asked for again', async ({
  site,
  visit,
}) => {
  const asker = await site.person({ name: 'Priya Verma' });
  const { body } = await asker.post('/api/wanted', { title: 'Tanpura' });
  const seller = await site.person();
  await post(seller, { title: 'Old tanpura' });
  const page = await visit('/about', seller);
  await page.clock.install();
  await lose(page, '**/api/me/listings');
  await page.goto(`/wanted?answer=${body.post.id}`);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toContainText('Priya needs');
  for (let i = 0; i < 6; i += 1) await page.clock.runFor(1000);
  await expect(dialog.getByText('Can’t reach the site.')).toBeVisible();
  await page.unroute('**/api/me/listings');
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog.getByRole('button', { name: /tanpura/ })).toBeVisible();

  await lose(page, '**/api/auth/pending');
  await page.goto('/code');
  for (let i = 0; i < 6; i += 1) await page.clock.runFor(1000);
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
});

test('live chat gets going even if its script did not load at first', async ({ site, visit }) => {
  const assets = new URL('../client/dist/assets/', import.meta.url);
  const script = readdirSync(assets).find(
    (name) => name.endsWith('.js') && readFileSync(new URL(name, assets), 'utf8').includes('EIO'),
  );
  const seller = await site.person({ name: 'Rohan' });
  const buyer = await site.person({ name: 'Priya' });
  const listing = await post(seller, { title: 'Slow start' });
  const said = (text) =>
    buyer.post(`/api/listings/${listing.id}/messages`, { text, clientId: text });
  const { body } = await said('First');
  let blocked = 0;
  const page = await visit(`/inbox/${body.conversation}`, seller, {
    before: (tab) =>
      tab.route(`**/${script}`, (route) => {
        blocked += 1;
        return blocked > 1 ? route.continue() : route.abort('connectionfailed');
      }),
  });
  await expect(page.locator('.chat-offline')).toBeVisible();
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(page.locator('.chat-offline')).toHaveCount(0);
  await said('Second');
  await expect(page.locator('.message-text').last()).toContainText('Second');
});

test('pulling a selection out of a dialog does not close it', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Selected text' });
  const page = await visit(`/item/${listing.id}`, await site.person());
  await page.getByRole('button', { name: 'Report' }).click();
  const box = page.getByLabel('Anything else? (optional)');
  await box.fill('He asked for the money first');
  const { x, y } = await box.boundingBox();
  await page.mouse.move(x + 150, y + 20);
  await page.mouse.down();
  await page.mouse.move(5, y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(box).toHaveValue('He asked for the money first');
  await page.mouse.click(5, 5);
  await expect(page.getByRole('dialog')).toBeHidden();
});
