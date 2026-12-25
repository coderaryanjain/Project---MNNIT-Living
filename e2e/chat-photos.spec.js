import { photo } from '../server/test/helpers.js';
import { Message } from '../server/src/models/Message.js';
import { expect, isInLog, isLost, post, problems, test, theAdmin } from './site.js';

const file = async (colour, name = 'photo.jpg') => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await photo(900, 1200, colour),
});
const picker = (page) => page.locator('.composer input[type=file]');
const tray = (page) => page.locator('.tray img');
const pictures = (page) => page.locator('.message-photo img');
const box = (page) => page.locator('.composer textarea');
const sendButton = (page) => page.getByRole('button', { name: 'Send', exact: true });
const words = (page) => page.locator('.message-text');

// A chat in which both have written, so both can send photos.
async function meet(site) {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const buyer = await site.person({ name: 'Priya Verma' });
  const listing = await post(seller, { title: 'Hero Sprint' });
  const { body } = await buyer.post(`/api/listings/${listing.id}/messages`, {
    text: 'Is this still available?',
    clientId: 'first',
  });
  const answer = () =>
    seller.post(`/api/conversations/${body.conversation}/messages`, {
      text: 'Yes, come and see it.',
      clientId: 'answer',
    });
  return { seller, buyer, answer, path: `/inbox/${body.conversation}` };
}
// Every picture on show has really arrived, and none is a broken one.
const loaded = (page) =>
  expect
    .poll(() => pictures(page).evaluateAll((all) => all.every((img) => img.naturalWidth > 0)))
    .toBe(true);

test('a photo goes out with a line of text and is there on the other side', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  await picker(his).setInputFiles([await file('#224466'), await file('#446622')]);
  await expect(tray(his)).toHaveCount(2);
  await his.getByRole('button', { name: 'Take out photo 1' }).click();
  await expect(tray(his)).toHaveCount(1);
  // Looking something up doesn't lose it.
  await his.locator('.pinned a').first().click();
  await expect(his.getByRole('heading', { name: 'Hero Sprint' })).toBeVisible();
  await his.goBack();
  await expect(tray(his)).toHaveCount(1);
  await box(his).fill('The chain is new');
  await sendButton(his).click();
  await expect(tray(his)).toHaveCount(0);
  await expect(box(his)).toHaveValue('');
  for (const page of [his, hers]) {
    await expect(pictures(page)).toHaveCount(1);
    await expect(words(page).last()).toHaveText('The chain is new');
    await loaded(page);
  }
  await expect(his.locator('.message-note').last()).toContainText('seen');
  await expect(pictures(hers)).toHaveAttribute('alt', 'Photo from Rohan');
  expect(await problems(hers)).toEqual([]);
  // The list of chats says so too.
  await expect(hers.locator('.row-last')).toContainText('Sent a photo: The chain is new');
  await his.reload();
  await expect(pictures(his)).toHaveCount(1);
  await loaded(his);
});

test('a buyer gets the button with the first answer', async ({ site, visit }) => {
  const { seller, buyer, answer, path } = await meet(site);
  const hers = await visit(path, buyer);
  await expect(box(hers)).toBeVisible();
  await expect(picker(hers)).toHaveCount(0);
  await answer();
  await expect(picker(hers)).toHaveCount(1);
  await picker(hers).setInputFiles([await file('#224466')]);
  await sendButton(hers).click();
  const his = await visit(path, seller);
  await expect(pictures(his)).toHaveCount(1);
});

test('several photos arrive one after another, with the text under the last', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  // Six are too many, and a text file is no photo.
  await picker(his).setInputFiles([
    { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('only text') },
  ]);
  await expect(his.getByText('“notes.jpg” isn’t a photo we can read.')).toBeVisible();
  const colours = ['#aa0000', '#00aa00', '#0000aa', '#aaaa00', '#00aaaa', '#aa00aa'];
  await picker(his).setInputFiles(await Promise.all(colours.map((colour) => file(colour))));
  await expect(tray(his)).toHaveCount(5);
  await expect(his.getByText('Five at a time is the most')).toBeVisible();
  await box(his).fill('All of it');
  await box(his).press('Enter');
  await expect(pictures(hers)).toHaveCount(5);
  const chat = path.slice(7);
  const stored = await Message.find({ conversation: chat, kind: 'photo' }).sort({ _id: 1 });
  expect(stored.map(({ text }) => text)).toEqual(['', '', '', '', 'All of it']);
  const inOrder = await pictures(his).evaluateAll((all) =>
    all.map((img) => {
      const pen = new OffscreenCanvas(1, 1).getContext('2d');
      pen.drawImage(img, 0, 0, 1, 1);
      const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
      return [r, g, b].map((part) => (part > 90 ? 'x' : '-')).join('');
    }),
  );
  expect(inOrder).toEqual(['x--', '-x-', '--x', 'xx-', '-xx']);
});

test('one that did not go through is still there after a reload, and then arrives once', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  // It does arrive, and then the answer gets lost. The live connection could still tell him.
  await his.route('**/socket.io/**', (route) => route.abort('connectionfailed'));
  await his.reload();
  await his.route('**/photos', async (route) => {
    await route.fetch();
    return route.abort('connectionfailed');
  });
  await picker(his).setInputFiles([await file('#224466')]);
  await box(his).fill('On bad wifi');
  await sendButton(his).click();
  await expect(pictures(his)).toHaveCount(1);
  await expect(his.locator('.message-failed')).toContainText('reach the site');
  await expect(pictures(hers)).toHaveCount(1);

  await his.route('**/photos', (route) => route.abort('connectionfailed'));
  await picker(his).setInputFiles([await file('#446622')]);
  await sendButton(his).click();
  await expect(his.locator('.message-failed')).toHaveCount(2);
  await his.unroute('**/photos');
  await his.reload();
  // The first turns out to have arrived. The second is still here, picture and all.
  await expect(his.locator('.message-failed')).toHaveCount(1);
  await expect(pictures(his)).toHaveCount(2);
  await loaded(his);
  await his.getByRole('button', { name: 'Send again' }).press('Enter');
  await expect(his.locator('.message-failed')).toHaveCount(0);
  expect(await isLost(his)).toBe(false);
  await expect(pictures(hers)).toHaveCount(2);
  await his.reload();
  await expect(pictures(his)).toHaveCount(2);
  await expect(words(his).filter({ hasText: 'On bad wifi' })).toHaveCount(1);
});

test('words do not wait behind a photo that is stuck, and one can be thrown away', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  let refuse;
  await his.route('**/photos', async (route) => {
    await new Promise((resolve) => (refuse = resolve));
    return route.fulfill({ status: 400, json: { error: 'Not this one.' } });
  });
  await picker(his).setInputFiles([await file('#224466')]);
  await sendButton(his).click();
  await expect(pictures(his)).toHaveCount(1);
  await box(his).fill('Can you come at five?');
  await box(his).press('Enter');
  await expect(words(hers).last()).toHaveText('Can you come at five?');
  await expect.poll(() => typeof refuse).toBe('function');
  refuse();
  await expect(his.locator('.message-failed')).toContainText('Not this one.');
  await his.getByRole('button', { name: 'Throw it away' }).press('Enter');
  await expect(pictures(his)).toHaveCount(0);
  expect(await isLost(his)).toBe(false);
  await his.reload();
  await expect(words(his).last()).toHaveText('Can you come at five?');
  await expect(pictures(his)).toHaveCount(0);
});

test('a reported photo reaches the admin, who can take it down', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  await picker(his).setInputFiles([await file('#224466')]);
  await box(his).fill('Between us');
  await sendButton(his).click();
  const hers = await visit(path, buyer);
  await expect(pictures(hers)).toHaveCount(1);
  await expect(his.locator('.message').getByRole('button', { name: 'Report' })).toHaveCount(0);
  await hers.locator('.message').getByRole('button', { name: 'Report' }).click();
  expect(await isInLog(hers.getByRole('dialog', { name: 'Report this photo' }))).toBe(false);
  await hers.getByLabel('Rude or threatening').check();
  await hers.getByRole('button', { name: 'Send report' }).click();
  await expect(hers.getByText('We’ll look at it.')).toBeVisible();

  const page = await visit('/admin', await theAdmin(site));
  const report = page.locator('.report', { hasText: 'Photo about Hero Sprint' });
  await expect(report.locator('img')).toBeVisible();
  await expect(report).not.toContainText('Between us');
  await report.getByRole('button', { name: 'Remove it' }).click();
  await expect(report).toContainText('(deleted)');
  await expect(report.locator('img')).toHaveCount(0);
  for (const side of [his, hers]) {
    await expect(side.getByText('Photo removed')).toBeVisible();
    await expect(pictures(side)).toHaveCount(0);
    await expect(words(side).last()).toHaveText('Between us');
  }
  await report.getByRole('button', { name: 'Close the report' }).click();
  await expect(report).toHaveCount(0);
});

test('on a shared computer nothing of a photo that was not sent stays behind', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  const page = await visit(path, seller);
  await page.route('**/photos', (route) => route.abort('connectionfailed'));
  await picker(page).setInputFiles([await file('#224466')]);
  await sendButton(page).click();
  await expect(page.locator('.message-failed')).toBeVisible();
  const kept = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const opening = indexedDB.open('mnnit-living', 1);
          opening.onsuccess = () => {
            const all = opening.result.transaction('drafts').objectStore('drafts').getAllKeys();
            all.onsuccess = () => resolve(all.result.length);
          };
        }),
    );
  await expect.poll(kept).toBeGreaterThan(0);
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Sign out' }).last().click();
  await expect(page.locator('.top-nav').getByRole('link', { name: 'Sign in' })).toBeVisible();
  expect(await kept()).toBe(0);
});

test('on a phone the row with the photo button fits and everything is big enough', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  for (const colorScheme of ['light', 'dark']) {
    const page = await visit(path, seller, {
      colorScheme,
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
    });
    await picker(page).setInputFiles(
      await Promise.all(
        ['#aa0000', '#00aa00', '#0000aa', '#aaaa00', '#00aaaa'].map((c) => file(c)),
      ),
    );
    await expect(tray(page)).toHaveCount(5);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    for (const target of await page.locator('.composer button, .composer label').all()) {
      const { width, height } = await target.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(43.5);
    }
    expect(await problems(page)).toEqual([]);
  }
});

test('what the site has to say about them is not in the way of someone typing', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  const six = await Promise.all(Array.from({ length: 6 }, () => file('#224466')));
  for (const width of [320, 768, 1280]) {
    const page = await visit(path, seller, { viewport: { width, height: 720 } });
    await picker(page).setInputFiles(six);
    const news = await page.getByText('Five at a time is the most').boundingBox();
    await expect(tray(page)).toHaveCount(5);
    const chat = await page.locator('.composer').boundingBox();
    const beside = news.x + news.width <= chat.x;
    const above = news.y + news.height <= chat.y;
    expect(beside || above, `at ${width}`).toBe(true);
    expect(Math.min(news.x, news.y), `at ${width}`).toBeGreaterThanOrEqual(16);
  }
});

test('a photo stays inside the chat, however narrow that is', async ({ site, visit }) => {
  const { seller, path } = await meet(site);
  for (const [i, [width, height]] of [
    [900, 1200],
    [1200, 500],
  ].entries()) {
    const form = new FormData();
    form.set('clientId', `photo-${i}`);
    form.append('photos', new Blob([await photo(width, height)]), 'a.jpg');
    const { status } = await seller.post(`/api/conversations/${path.slice(7)}/photos`, form);
    expect(status).toBe(201);
  }
  const page = await visit(path, seller);
  await expect(pictures(page)).toHaveCount(2);
  // At 768 the list of chats takes most of the room.
  for (const width of [320, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const over = await page.locator('.chat-scroll').evaluate((chat) => {
      const { right } = chat.getBoundingClientRect();
      const lines = [...chat.querySelectorAll('.message-photo, .message-note')];
      return Math.max(...lines.map((line) => line.getBoundingClientRect().right)) - right;
    });
    expect(over, `at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('while photos are still being added it says so, and nothing is lost', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  const his = await visit(path, seller, {
    before: (page) =>
      page.addInitScript(() => {
        const open = window.createImageBitmap;
        window.createImageBitmap = async (...picture) => {
          await new Promise((resolve) => setTimeout(resolve, 900));
          return open(...picture);
        };
      }),
  });
  await picker(his).focus();
  await picker(his).setInputFiles([await file('#224466')]);
  // The picker is out of use for now. Whoever chose with the keyboard goes on in the text box.
  await expect(his.getByText('Adding…')).toBeVisible();
  await expect(box(his)).toBeFocused();
  await expect(sendButton(his)).toBeDisabled();
  await box(his).fill('Just taken');
  await box(his).press('Enter');
  await expect(his.getByText('One moment, the photos aren’t ready yet.')).toBeVisible();
  await expect(box(his)).toHaveValue('Just taken');
  await expect(tray(his)).toHaveCount(1);
  await sendButton(his).click();
  await expect(pictures(his)).toHaveCount(1);
  await expect(words(his).last()).toHaveText('Just taken');
});

test('one the browser has lost is no way into the photos, and not in the way of others', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  const his = await visit(path, seller);
  await picker(his).setInputFiles([await file('#224466')]);
  await sendButton(his).click();
  await expect(his.getByRole('button', { name: 'Your photo' })).toHaveCount(1);
  await his.route('**/photos', (route) => route.abort('connectionfailed'));
  await picker(his).setInputFiles([await file('#446622')]);
  await sendButton(his).click();
  await expect(his.locator('.message-failed')).toHaveCount(1);
  await his.evaluate(
    () =>
      new Promise((resolve) => {
        const opening = indexedDB.open('mnnit-living', 1);
        opening.onsuccess = () => {
          const change = opening.result.transaction('drafts', 'readwrite');
          change.objectStore('drafts').clear();
          change.oncomplete = () => {
            opening.result.close();
            resolve();
          };
        };
      }),
  );
  await his.reload();
  await expect(his.locator('.message-failed')).toHaveCount(1);
  await expect(his.locator('.message-photo')).toHaveCount(2);
  await expect(his.getByRole('button', { name: 'Your photo' })).toHaveCount(1);
  await his.locator('.message-photo').last().click();
  await his.getByRole('button', { name: 'Your photo' }).click();
  await expect(his.locator('.viewer-inside')).toBeVisible();
  await his.goBack();
  await expect(his.locator('.viewer-inside')).toBeHidden();
  await expect(his).toHaveURL(path);
  await his.getByRole('button', { name: 'Send again' }).click();
  await expect(his.locator('.message-failed')).toContainText('The browser has lost this photo');
});

test('one that is taken down goes at once, also from further up in an open chat', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const form = new FormData();
  form.set('clientId', 'far-up');
  form.append('photos', new Blob([await photo(900, 1200)]), 'a.jpg');
  const { body } = await seller.post(`/api/conversations/${path.slice(7)}/photos`, form);
  await Message.insertMany(
    Array.from({ length: 60 }, (_, i) => ({
      conversation: path.slice(7),
      from: buyer.id,
      text: `Line ${i}`,
      clientId: `line-${i}`,
    })),
  );
  const hers = await visit(path, buyer);
  await hers.getByRole('button', { name: 'Show earlier messages' }).click();
  await expect(pictures(hers)).toHaveCount(1);
  await buyer.post(`/api/conversations/${path.slice(7)}/photos/${body.message.id}/report`, {
    reason: 'rude',
  });
  await (await theAdmin(site)).del(`/api/admin/photos/${body.message.id}`);
  await expect(hers.getByText('Photo removed')).toHaveCount(1);
  await expect(pictures(hers)).toHaveCount(0);
  // What had been loaded before is still there.
  await expect(words(hers).filter({ hasText: 'Is this still available?' })).toHaveCount(1);
});
