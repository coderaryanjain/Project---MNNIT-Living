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

test('blocking closes the chat both ways until it is lifted', async ({ site, visit }) => {
  const { seller, buyer, path } = await meet(site);
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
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
