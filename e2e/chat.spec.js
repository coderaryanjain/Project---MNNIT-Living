import { expect, post, test } from './site.js';

const line = (page, text) =>
  page.locator('.message', { has: page.locator('.message-text', { hasText: text }) });

async function write(page, text) {
  const box = page.locator('.composer textarea');
  await box.fill(text);
  await box.press('Enter');
}

// A listing, its seller, and a buyer who has already asked about it.
async function meet(site) {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const buyer = await site.person({ name: 'Priya Verma' });
  const listing = await post(seller, { title: 'Hero Sprint', price: 2800 });
  const { body } = await buyer.post(`/api/listings/${listing.id}/messages`, {
    text: 'Is this still available?',
    clientId: 'first',
  });
  return { seller, buyer, listing, path: `/inbox/${body.conversation}` };
}

// Opens a chat and waits until it's live. That's when a page fetches its chat for a second time,
// and anything that happened before would be in there.
async function visitLive(visit, path, person) {
  let fetched = 0;
  const page = await visit(path, person, {
    before: (tab) =>
      tab.on('requestfinished', (request) => {
        if (request.url().endsWith(`/api/conversations${path.slice(6)}`)) fetched += 1;
      }),
  });
  await expect.poll(() => fetched).toBeGreaterThan(1);
  return page;
}

test('a first message shows up in the other inbox without a reload', async ({ site, visit }) => {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const listing = await post(seller, { title: 'Atlas roadster' });
  const his = await visit('/inbox', seller);
  await expect(his.getByText('No chats yet.')).toBeVisible();
  await expect(his.getByRole('region', { name: 'Open chat' })).toHaveCount(0);

  const hers = await visit(`/item/${listing.id}`, await site.person({ name: 'Priya Verma' }));
  await hers.getByRole('button', { name: 'Is this still available?' }).click();
  await hers.getByRole('button', { name: 'Send', exact: true }).click();
  const row = his.locator('.row', { hasText: 'Atlas roadster' });
  await expect(row).toContainText('Is this still available?');
  await expect(his.locator('.top-nav .count')).toContainText('1');

  await hers.getByRole('link', { name: 'Open the chat' }).click();
  await expect(line(hers, 'Is this still available?')).not.toContainText('seen');
  await row.click();
  await expect(his.locator('.count')).toHaveCount(0);
  await expect(line(hers, 'Is this still available?')).toContainText('seen');
});

test('two people talk live, in order, in every tab, and it is all there after a reload', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  const herPhone = await visit(path, buyer, { viewport: { width: 390, height: 844 } });

  await his.getByRole('button', { name: 'Yes, still available.' }).click();
  await his.keyboard.press('Enter');
  for (const page of [hers, herPhone]) {
    await expect(line(page, 'Yes, still available.')).toBeVisible();
  }
  for (const word of ['one', 'two', 'three']) await write(hers, word);
  const all = ['Is this still available?', 'Yes, still available.', 'one', 'two', 'three'];
  for (const page of [his, hers, herPhone]) {
    await expect(page.locator('.message-text')).toHaveText(all);
  }
  await his.reload();
  await expect(his.locator('.message-text')).toHaveText(all);
  await expect(his.locator('.chat-day')).toHaveText('Today');
});

test('typing shows on the other side', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  const typing = his.locator('.composer textarea').pressSequentially('Come to Tilak after five', {
    delay: 120,
  });
  await expect(hers.locator('.chat-who')).toContainText('Typing…');
  await typing;
});

test('a third person can open neither the chat nor its messages', async ({ site, visit }) => {
  const { path } = await meet(site);
  const page = await visit(path, await site.person());
  await expect(page.getByText('This chat isn’t here any more.')).toBeVisible();
  await expect(page.locator('.message')).toHaveCount(0);
  const nobody = await visit(path);
  await expect(nobody).toHaveURL(`/signin?next=${encodeURIComponent(path)}`);
});

test('a dropped connection says so, keeps the message and sends it once', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  await expect(line(hers, 'Is this still available?')).toContainText('seen');

  await hers.context().setOffline(true);
  await write(hers, 'Sent from the lift');
  await expect(line(hers, 'Sent from the lift')).toContainText('reach the site');
  await expect(hers.locator('.chat-offline')).toBeVisible();
  await write(his, 'Written while she was away');
  await expect(line(his, 'Written while she was away')).toBeVisible();

  await hers.context().setOffline(false);
  await expect(hers.locator('.chat-offline')).toHaveCount(0);
  await expect(line(hers, 'Written while she was away')).toBeVisible();
  await hers.getByRole('button', { name: 'Send again' }).click();
  await expect(line(his, 'Sent from the lift')).toHaveCount(1);
  await expect(line(hers, 'Sent from the lift')).toHaveCount(1);
  await expect(hers.getByRole('button', { name: 'Send again' })).toHaveCount(0);
});

test('losing the signal while it is still connecting is noticed too', async ({ site, visit }) => {
  const { buyer, path } = await meet(site);
  let asked = 0;
  // Never answered, so it stays halfway.
  const before = (tab) => tab.route('**/socket.io/**', () => void (asked += 1));
  const hers = await visit(path, buyer, { before });
  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(hers.locator('.chat-offline')).toHaveCount(0);
  await hers.context().setOffline(true);
  await expect(hers.locator('.chat-offline')).toBeVisible();
  await hers.unroute('**/socket.io/**');
  await hers.context().setOffline(false);
  await expect(hers.locator('.chat-offline')).toHaveCount(0);
});

for (const [what, act] of [
  ['"Try now"', (page) => page.getByRole('button', { name: 'Try now' }).click()],
  ['coming back online', (page) => page.evaluate(() => dispatchEvent(new Event('online')))],
]) {
  test(`${what} connects at once instead of waiting for the next try`, async ({ site, visit }) => {
    const { buyer, path } = await meet(site);
    let blocked = true;
    let tries = 0;
    const hers = await visit(path, buyer, {
      before: (tab) =>
        tab.route('**/socket.io/**', (route) => {
          if (!blocked) return route.continue();
          tries += 1;
          return route.abort('connectionfailed');
        }),
    });
    await expect(hers.locator('.chat-offline')).toBeVisible();
    // By now the next try by itself is at least two seconds away.
    await expect.poll(() => tries, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
    blocked = false;
    await act(hers);
    await expect(hers.locator('.chat-offline')).toHaveCount(0, { timeout: 1500 });
  });
}

test('an answer lost on the way back does not send the message twice', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  await hers.route('**/messages', async (route) => {
    await route.fetch();
    return route.abort('connectionfailed');
  });
  // Without the live connection only the answer could tell her that it arrived.
  await hers.route('**/socket.io/**', (route) => route.abort('connectionfailed'));
  await hers.reload();
  await write(hers, 'Did this arrive?');
  await expect(line(hers, 'Did this arrive?')).toContainText('reach the site');
  await expect(line(his, 'Did this arrive?')).toBeVisible();
  await hers.unroute('**/messages');
  await hers.getByRole('button', { name: 'Send again' }).click();
  await expect(hers.getByRole('button', { name: 'Send again' })).toHaveCount(0);
  await write(hers, 'And this?');
  await expect(line(his, 'And this?')).toBeVisible();
  await expect(line(his, 'Did this arrive?')).toHaveCount(1);
  await expect(line(hers, 'Did this arrive?')).toHaveCount(1);
});

test('a message that did arrive never asks to be sent again later on', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const hers = await visit(path, buyer);
  let lose;
  const lost = new Promise((resolve) => (lose = resolve));
  await hers.route('**/messages', async (route) => {
    await route.fetch();
    await route.abort('connectionfailed');
    lose();
  });
  await write(hers, 'Long since read');
  await lost;
  await hers.unroute('**/messages');
  await hers.reload();
  await expect(line(hers, 'Long since read')).toBeVisible();
  for (let i = 0; i < 44; i += 1) {
    const text = `Line ${i}`;
    await (i % 2 ? seller : buyer).post(`/api/conversations${path.slice(6)}/messages`, {
      text,
      clientId: text,
    });
  }
  await hers.reload();
  await expect(line(hers, 'Line 43')).toBeVisible();
  await expect(line(hers, 'Long since read')).toHaveCount(0);
  await expect(hers.getByRole('button', { name: 'Send again' })).toHaveCount(0);
});

test('a message that failed is still there after a reload', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  await hers.route('**/messages', (route) => route.abort('connectionfailed'));
  await write(hers, 'Kept for later');
  await expect(line(hers, 'Kept for later')).toContainText('reach the site');
  await hers.unroute('**/messages');
  await hers.reload();
  await hers.getByRole('button', { name: 'Send again' }).click();
  await expect(line(his, 'Kept for later')).toHaveCount(1);
  await expect(line(hers, 'Kept for later')).toHaveCount(1);
});

// Holds back a chat's first answer, as a slow line would. The server has put it together by then.
async function slowly(page, path) {
  let arrive;
  let read;
  const held = new Promise((resolve) => (arrive = resolve));
  const asked = new Promise((resolve) => (read = resolve));
  await page.route(
    `**/api/conversations${path.slice(6)}`,
    async (route) => {
      const response = await route.fetch();
      read();
      await held;
      return route.fulfill({ response });
    },
    { times: 1 },
  );
  return { arrive, asked };
}

for (const [what, leaves] of [
  ['a message that comes in while the chat is still opening is in it', false],
  ['so it is for someone who leaves meanwhile and comes back', true],
]) {
  test(what, async ({ site, visit }) => {
    const { seller, buyer, path } = await meet(site);
    const page = await visit('/inbox', buyer);
    const { arrive, asked } = await slowly(page, path);
    await page.locator('.row').click();
    await asked;
    if (leaves) await page.locator('.top-nav').getByRole('link', { name: 'Inbox' }).click();
    await seller.post(`/api/conversations${path.slice(6)}/messages`, {
      text: 'Come at five',
      clientId: 'early',
    });
    await expect(page.locator('.row-last')).toContainText('Come at five');
    const arrived = page.waitForResponse(`**/api/conversations${path.slice(6)}`);
    arrive();
    await arrived;
    if (leaves) await page.locator('.row').click();
    await expect(line(page, 'Is this still available?')).toBeVisible();
    await expect(line(page, 'Come at five')).toHaveCount(1);
  });
}

test('so is one from before the page was live', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  let connect;
  const later = new Promise((resolve) => (connect = resolve));
  let chat;
  const page = await visit(path, buyer, {
    before: async (tab) => {
      chat = await slowly(tab, path);
      await tab.route('**/socket.io/**', async (route) => {
        await later;
        return route.continue();
      });
    },
  });
  await chat.asked;
  await seller.post(`/api/conversations${path.slice(6)}/messages`, {
    text: 'Come at five',
    clientId: 'early',
  });
  const live = page.waitForEvent('websocket');
  connect();
  await live;
  await page.waitForTimeout(300);
  chat.arrive();
  await expect(line(page, 'Is this still available?')).toBeVisible();
  await expect(line(page, 'Come at five')).toHaveCount(1);
});

test('a chat someone is looking at stays read', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  // The list of chats is slow, so each one was worked out before the message was read.
  await his.route('**/api/conversations', async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ response });
  });
  for (const word of ['One', 'Two']) {
    await write(hers, word);
    await expect(line(his, word)).toBeVisible();
    await expect(line(hers, word)).toContainText('seen');
  }
  await his.waitForTimeout(900);
  await expect(his.locator('.row')).toContainText('Two');
  await expect(his.locator('.count')).toHaveCount(0);
});

test('an unread chat never looks as if the last word was mine', async ({ site, visit }) => {
  const { seller, buyer, listing } = await meet(site);
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'sold', buyer: buyer.id });
  const his = await visit('/inbox', seller);
  await expect(his.locator('.row-text')).toHaveText('New message');
  await his.locator('.row').click();
  await expect(his.locator('.row-text')).toHaveText('You marked it as sold');
});

test('every message says who wrote it, for people who cannot see the sides', async ({
  site,
  visit,
}) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  await write(his, 'Yes it is.');
  await expect(line(his, 'Is this still available?')).toContainText('Priya: Is this');
  await expect(line(his, 'Yes it is.')).toContainText('You: Yes it is.');
  const hers = await visit(path, buyer);
  await expect(line(hers, 'Yes it is.')).toContainText('Rohan: Yes it is.');
});

test('opening a chat puts the cursor in its text box, after what is there', async ({
  site,
  visit,
}) => {
  const { seller } = await meet(site);
  const his = await visit('/inbox', seller);
  const box = his.locator('.composer textarea');
  await his.locator('.row').focus();
  await his.keyboard.press('Enter');
  await expect(box).toBeFocused();
  await his.keyboard.type('I can come');
  await his.locator('.top-nav').getByRole('link', { name: 'Inbox' }).click();
  await his.locator('.row').click();
  await expect(box).toBeFocused();
  await his.keyboard.type(' at five');
  await expect(box).toHaveValue('I can come at five');
});

test('a chat that opens late leaves the cursor where someone is typing', async ({
  site,
  visit,
}) => {
  const { seller, path } = await meet(site);
  const his = await visit('/about', seller);
  await his.route(`**/api/conversations/${path.slice(7)}`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return route.continue();
  });
  await his.goto(path);
  await his.getByRole('combobox').click();
  await his.keyboard.type('kettle');
  await expect(his.locator('.composer textarea')).toBeVisible();
  await expect(his.getByRole('combobox')).toBeFocused();
});

test('after a first message the cursor goes to the chat once, not again and again', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Rohan' });
  const listing = await post(seller, { title: 'Jumping cursor' });
  const page = await visit(`/item/${listing.id}`, await site.person());
  await page.getByLabel('Message Rohan').fill('Hi');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open the chat' })).toBeFocused();
  await page.getByRole('combobox').click();
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'reserved' });
  await expect(page.locator('.gallery .stamp')).toHaveText('Reserved');
  await expect(page.getByRole('combobox')).toBeFocused();
});

test('blocking closes the chat both ways until it is lifted', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visitLive(visit, path, buyer);
  await his.getByRole('button', { name: 'More' }).click();
  await his.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(his.getByText('You’ve blocked this person.')).toBeVisible();

  await write(hers, 'Are you there?');
  await expect(line(hers, 'Are you there?')).toContainText('You can’t send messages');
  await his.getByRole('button', { name: 'Unblock' }).click();
  await expect(his.locator('.composer textarea')).toBeVisible();
  await expect(line(his, 'Are you there?')).toHaveCount(0);
  await hers.getByRole('button', { name: 'Send again' }).click();
  await expect(line(his, 'Are you there?')).toBeVisible();
});

test('someone who was blocked can write again as soon as it is lifted', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  await seller.put(`/api/me/blocked/${buyer.id}`);
  const hers = await visitLive(visit, path, buyer);
  await expect(hers.getByText('You can’t send messages in this chat.')).toBeVisible();
  await seller.del(`/api/me/blocked/${buyer.id}`);
  await write(hers, 'Sorry about that');
  await expect(line(hers, 'Sorry about that')).toContainText(/\d (am|pm)/);
});

test('the pinned item follows the listing', async ({ site, visit }) => {
  const { seller, buyer, listing, path } = await meet(site);
  const page = await visit(path, buyer);
  await expect(page.locator('.pinned')).toContainText('₹2,800');
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'reserved' });
  await expect(page.locator('.pinned')).toContainText('₹2,800, reserved');
  await seller.del(`/api/listings/${listing.id}`);
  await expect(page.locator('.pinned')).toContainText('No longer listed');
});

test('older messages load when asked for', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  for (let i = 0; i < 44; i += 1) {
    const text = `Line ${i}`;
    await (i % 2 ? seller : buyer).post(`/api/conversations${path.slice(6)}/messages`, {
      text,
      clientId: text,
    });
  }
  const page = await visit(path, buyer);
  await expect(line(page, 'Line 43')).toBeInViewport();
  await expect(page.locator('.message')).toHaveCount(40);
  await page.getByRole('button', { name: 'Show earlier messages' }).click();
  await expect(page.locator('.message')).toHaveCount(45);
  await expect(page.locator('.message-text').first()).toHaveText('Is this still available?');
});

test('on a phone it is the list, then the chat, then back', async ({ site, visit }) => {
  const { buyer } = await meet(site);
  const page = await visit('/inbox', buyer, { viewport: { width: 390, height: 844 } });
  await page.locator('.row').click();
  await expect(page.locator('.composer textarea')).toBeInViewport();
  await expect(page.locator('.phone-bar')).toBeHidden();
  await page.getByRole('link', { name: 'Back to your inbox' }).click();
  await expect(page.locator('.row')).toBeVisible();
  await expect(page.locator('.phone-bar')).toBeVisible();
});
