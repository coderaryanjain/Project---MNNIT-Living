import { expect, post, test, theAdmin } from './site.js';

async function talk(site, details) {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const buyer = await site.person({ name: 'Priya Verma' });
  const listing = await post(seller, { title: 'Hero Sprint', price: 2800, ...details });
  const { body } = await buyer.post(`/api/listings/${listing.id}/messages`, {
    text: 'Still there?',
    clientId: 'hi',
  });
  return { seller, buyer, listing, path: `/inbox/${body.conversation}` };
}

test('a sale to someone from the chats asks both, and the profile says how it went', async ({
  site,
  visit,
}) => {
  const { seller, buyer, listing, path } = await talk(site);
  const his = await visit(`/item/${listing.id}`, seller);
  await his.getByRole('button', { name: 'Mark as sold' }).click();
  await his.getByRole('dialog').getByRole('button', { name: 'Priya Verma' }).click();
  await expect(his.locator('.gallery .stamp')).toHaveText('Sold');

  const hers = await visit(path, buyer);
  await expect(hers.locator('.pinned')).toContainText('You bought this from Rohan. How did it go?');
  await expect(hers.locator('.row')).toContainText('Rohan marked it as sold');
  await expect(hers.locator('.chat-note')).toHaveText('Rohan marked it as sold');
  await hers.getByRole('button', { name: 'It went well' }).click();
  await hers.getByLabel('Glad to hear it.').fill('Exactly as described, and he pumped the tyres.');
  await hers.getByRole('button', { name: 'Say it went well' }).click();
  await expect(hers.getByText('Thanks. It’s on Rohan’s page now.')).toBeVisible();
  await expect(hers.locator('.pinned')).toHaveText(/You bought this from Rohan\.$/);

  await his.goto(path);
  await expect(his.locator('.pinned')).toContainText('You sold this to Priya. How did it go?');
  await his.getByRole('button', { name: 'It didn’t' }).click();
  await his.getByRole('button', { name: 'Go back' }).click();
  await his.getByRole('button', { name: 'It went well' }).click();
  await his.getByRole('button', { name: 'Say it went well' }).click();
  await expect(his.getByRole('button', { name: 'It went well' })).toHaveCount(0);

  const page = await visit(`/people/${seller.id}`);
  await expect(page.getByRole('heading', { name: '1 person says it went well' })).toBeVisible();
  await expect(page.getByText('Exactly as described, and he pumped the tyres.')).toBeVisible();
  await page.goto(`/people/${buyer.id}`);
  await expect(page.getByRole('heading', { name: '1 person says it went well' })).toBeVisible();

  // It stays sold now.
  await his.goto(`/item/${listing.id}`);
  await his.getByRole('button', { name: 'Put it back up' }).click();
  await expect(his.getByText('Someone has already said how it went')).toBeVisible();
  await expect(his.locator('.gallery .stamp')).toHaveText('Sold');
});

test('sold to someone else asks nobody, and with no chats there is no question', async ({
  site,
  visit,
}) => {
  const { seller, listing, path } = await talk(site);
  const his = await visit(`/item/${listing.id}`, seller);
  await his.getByRole('button', { name: 'Mark as sold' }).click();
  await his.getByRole('button', { name: 'Someone else' }).click();
  await expect(his.locator('.gallery .stamp')).toHaveText('Sold');
  await his.goto(path);
  await expect(his.locator('.pinned')).toContainText('₹2,800, sold');
  await expect(his.getByRole('button', { name: 'It went well' })).toHaveCount(0);

  const quiet = await post(seller, { title: 'Nobody asked' });
  await his.goto(`/item/${quiet.id}`);
  await his.getByRole('button', { name: 'Mark as sold' }).click();
  await expect(his.locator('.gallery .stamp')).toHaveText('Sold');
  await expect(his.getByRole('dialog')).toHaveCount(0);
});

test('a reserved thing can be marked as sold from the chat', async ({ site, visit }) => {
  const { seller, buyer, path } = await talk(site);
  const { body } = await buyer.post(`/api/conversations${path.slice(6)}/offers`, {
    amount: 2500,
    clientId: 'o',
  });
  await seller.post(`/api/conversations${path.slice(6)}/offers/${body.message.id}/accept`);
  const his = await visit(path, seller);
  await expect(his.locator('.pinned')).toContainText('Reserved for Priya at ₹2,500');
  await his.getByRole('button', { name: 'Mark as sold' }).click();
  await expect(his.locator('.pinned')).toContainText('You sold this to Priya.');
});

test('something free was given, not sold', async ({ site, visit }) => {
  const { seller, buyer, listing, path } = await talk(site, { price: 0 });
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'sold', buyer: buyer.id });
  const his = await visit(path, seller);
  await expect(his.locator('.pinned')).toContainText('You gave this to Priya. How did it go?');
  const hers = await visit(path, buyer);
  await expect(hers.locator('.pinned')).toContainText('Rohan gave you this. How did it go?');
});

test('a review can be reported and removed', async ({ site, visit }) => {
  const { seller, buyer, listing, path } = await talk(site);
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'sold', buyer: buyer.id });
  await buyer.post(`/api/conversations${path.slice(6)}/review`, {
    good: false,
    text: 'Rude about his mother.',
  });
  const his = await visit(`/people/${seller.id}`, seller);
  await expect(his.getByRole('heading', { name: '1 person says it didn’t go well' })).toBeVisible();
  await his.getByRole('button', { name: 'Report' }).click();
  await his.locator('.choice', { hasText: 'Rude or threatening' }).click();
  await his.getByRole('button', { name: 'Send report' }).click();
  await expect(his.getByText('Thanks. We’ll look at it.')).toBeVisible();

  const page = await visit('/admin', await theAdmin(site));
  const report = page.locator('.report', { hasText: 'Rude about his mother.' });
  await report.getByRole('button', { name: 'Remove it' }).click();
  await expect(report).toContainText('(deleted)');
  await report.getByRole('button', { name: 'Close the report' }).click();
  await expect(report).toHaveCount(0);
  await his.reload();
  await expect(his.getByRole('heading', { name: 'Rohan Mishra' })).toBeVisible();
  await expect(his.getByText('Rude about his mother.')).toHaveCount(0);
});
