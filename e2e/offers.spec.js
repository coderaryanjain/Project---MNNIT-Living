import { expect, post, test } from './site.js';

async function meet(site, details) {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const buyer = await site.person({ name: 'Priya Verma' });
  const listing = await post(seller, { title: 'Hero Sprint', price: 2800, ...details });
  return { seller, buyer, listing };
}

async function offer(page, amount) {
  await page.getByRole('button', { name: 'Make an offer' }).click();
  await page.getByLabel('Your offer').fill(amount);
  await page.getByRole('button', { name: 'Send offer' }).click();
}

const tags = (page) => page.locator('.price-tag');

test('an offer from the listing is declined, a better one is accepted, then undone', async ({
  site,
  visit,
}) => {
  const { seller, buyer, listing } = await meet(site);
  const hers = await visit(`/item/${listing.id}`, buyer);
  await offer(hers, '');
  await expect(hers.getByText('Offer a whole number of rupees.')).toBeVisible();
  await hers.getByLabel('Your offer').fill('2,000');
  await hers.getByRole('button', { name: 'Send offer' }).click();
  await hers.getByRole('link', { name: 'Open the chat' }).click();
  await expect(tags(hers)).toHaveText('₹2,000');
  await expect(hers.getByText('Waiting for Rohan')).toBeVisible();

  const his = await visit(new URL(hers.url()).pathname, seller);
  await his.getByRole('button', { name: 'Decline' }).click();
  await expect(his.locator('.chat-note', { hasText: 'You declined ₹2,000' })).toBeVisible();
  await expect(hers.locator('.chat-note', { hasText: 'Rohan declined ₹2,000' })).toBeVisible();
  await expect(his.getByRole('button', { name: 'Accept ₹2,000' })).toHaveCount(0);

  await offer(hers, '2600');
  await his.getByRole('button', { name: 'Accept ₹2,600' }).click();
  await expect(his.locator('.pinned')).toContainText('Reserved for Priya at ₹2,600');
  await expect(hers.locator('.pinned')).toContainText('Reserved for you at ₹2,600');
  await expect(hers.getByRole('button', { name: 'Make an offer' })).toHaveCount(0);

  const stranger = await visit(`/item/${listing.id}`);
  await expect(stranger.locator('.gallery .stamp')).toHaveText('Reserved');
  const everything = await stranger.content();
  for (const secret of ['2,600', '2600', 'Priya']) expect(everything).not.toContain(secret);

  await his.getByRole('button', { name: 'Put it back up' }).click();
  await expect(
    hers.locator('.chat-note', { hasText: 'Rohan put it back up for sale' }),
  ).toBeVisible();
  await expect(hers.locator('.pinned')).not.toContainText('Reserved');
  await expect(hers.getByRole('button', { name: 'Make an offer' })).toBeVisible();
});

test('the seller can answer with a price of their own', async ({ site, visit }) => {
  const { seller, buyer, listing } = await meet(site);
  const { body } = await buyer.post(`/api/listings/${listing.id}/offers`, {
    amount: 2200,
    clientId: 'low',
  });
  const path = `/inbox/${body.conversation}`;
  const his = await visit(path, seller);
  const hers = await visit(path, buyer);
  await expect(his.getByRole('button', { name: 'Accept ₹2,200' })).toBeVisible();
  await his.getByRole('button', { name: 'Make an offer' }).click();
  await expect(his.getByText('You’re asking ₹2,800.')).toBeVisible();
  await his.getByRole('button', { name: 'Cancel' }).click();
  await offer(his, '2650');

  await expect(tags(hers)).toHaveText(['₹2,200', '₹2,650']);
  await expect(hers.getByText('Replaced by a newer offer')).toBeVisible();
  await expect(his.getByRole('button', { name: /^Accept/ })).toHaveCount(0);
  await hers.getByRole('button', { name: 'Accept ₹2,650' }).click();
  await expect(his.locator('.chat-note', { hasText: 'Priya accepted ₹2,650' })).toBeVisible();
  await expect(his.locator('.pinned')).toContainText('Reserved for Priya at ₹2,650');
});

test('there is no offer button where an offer makes no sense', async ({ site, visit }) => {
  const free = await meet(site, { price: 0 });
  const page = await visit(`/item/${free.listing.id}`, free.buyer);
  await expect(page.locator('.message-box')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make an offer' })).toHaveCount(0);

  const taken = await meet(site);
  await taken.seller.post(`/api/listings/${taken.listing.id}/status`, { status: 'reserved' });
  await page.goto(`/item/${taken.listing.id}`);
  await expect(page.locator('.gallery .stamp')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make an offer' })).toHaveCount(0);
});

test('someone else’s offer waits while the thing is reserved', async ({ site, visit }) => {
  const { seller, buyer, listing } = await meet(site);
  const rival = await site.person({ name: 'Kabir Anand' });
  const first = await buyer.post(`/api/listings/${listing.id}/offers`, {
    amount: 2500,
    clientId: 'a',
  });
  const second = await rival.post(`/api/listings/${listing.id}/offers`, {
    amount: 2600,
    clientId: 'b',
  });
  const his = await visit(`/inbox/${first.body.conversation}`, seller);
  await his.getByRole('button', { name: 'Accept ₹2,500' }).click();
  await expect(his.locator('.pinned')).toContainText('Reserved for Priya');
  await his.locator('.row', { hasText: 'Kabir' }).click();
  await expect(his.getByText('On hold while it’s reserved')).toBeVisible();
  await expect(his.getByRole('button', { name: /^Accept/ })).toHaveCount(0);

  const theirs = await visit(`/inbox/${second.body.conversation}`, rival);
  await expect(theirs.locator('.pinned')).toContainText('₹2,800, reserved');
});
