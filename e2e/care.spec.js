import { expect, member, post, test, theAdmin } from './site.js';

test('hearts fill the saved page and empty it again', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Quilt for winter' });
  const page = await visit('/?q=quilt', await site.person());
  await page.getByRole('button', { name: 'Save Quilt for winter' }).click();
  await page.goto('/me/saved');
  await expect(page.locator('.tile')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save Quilt for winter' }).click();
  await page.goto(`/item/${listing.id}`);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await page.goto('/me/saved');
  await expect(page.getByText('Nothing saved yet.')).toBeVisible();
});

test('a heart that could not be saved is taken back', async ({ site, visit }) => {
  await post(await site.person(), { title: 'Lost heart' });
  const page = await visit('/?q=lost+heart', await site.person());
  await page.route('**/save', (route) => route.abort('connectionfailed'));
  const heart = page.getByRole('button', { name: 'Save Lost heart' });
  await heart.click();
  await expect(page.getByText('Can’t reach the site.')).toBeVisible();
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
});

test('two quick taps on a heart end where they look like they end', async ({ site, visit }) => {
  await post(await site.person(), { title: 'Fickle heart' });
  const reader = await site.person();
  const page = await visit('/?q=fickle+heart', reader);
  // The first request takes longer than the second.
  await page.route('**/save', async (route) => {
    if (route.request().method() === 'PUT') await new Promise((r) => setTimeout(r, 400));
    return route.continue();
  });
  const heart = page.getByRole('button', { name: 'Save Fickle heart' });
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(700);
  expect((await reader.get('/api/me/saved')).body.items).toEqual([]);
});

test('a report reaches the admin, who can hide, suspend, undo both and close it', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Dodgy Dev' });
  const listing = await post(seller, { title: 'Too good to be true' });
  const reader = await visit(`/item/${listing.id}`, await site.person());
  await reader.getByRole('button', { name: 'Report' }).click();
  await reader.getByRole('button', { name: 'Send report' }).click();
  await expect(reader.getByText('Say what is wrong.')).toBeVisible();
  await reader.locator('.choice', { hasText: 'Looks like a scam' }).click();
  await reader.getByLabel('Anything else? (optional)').fill('Wanted the money first.');
  await reader.getByRole('button', { name: 'Send report' }).click();
  await expect(reader.getByText('Thanks. We’ll look at it.')).toBeVisible();

  const page = await visit('/admin', await theAdmin(site));
  const report = page.locator('.report', { hasText: 'Too good to be true' });
  await expect(report).toContainText('Wanted the money first.');
  await report.getByRole('button', { name: 'Hide it' }).click();
  await expect(report).toContainText('(hidden)');
  await reader.reload();
  await expect(reader.getByRole('heading', { name: 'This isn’t here any more' })).toBeVisible();
  await report.getByRole('button', { name: 'Show it again' }).click();
  await expect(report).not.toContainText('(hidden)');

  const his = await visit('/me/listings', seller);
  await expect(his.getByRole('button', { name: 'Dodgy' })).toBeVisible();
  await report.getByRole('button', { name: 'Suspend Dodgy Dev' }).click();
  await expect(his).toHaveURL('/signin?next=%2Fme%2Flistings');
  await reader.goto(`/people/${seller.id}`);
  await expect(reader.getByRole('heading', { name: 'This person isn’t here' })).toBeVisible();
  await report.getByRole('button', { name: 'Let Dodgy Dev back in' }).click();
  await expect(report).not.toContainText('(suspended)');

  // Closing the report doesn't take away the way to undo what was done about it.
  await report.getByRole('button', { name: 'Hide it' }).click();
  await report.getByRole('button', { name: 'Close the report' }).click();
  await expect(report).toHaveCount(0);
  const hidden = page.locator('.off', { hasText: 'Too good to be true' });
  await hidden.getByRole('button', { name: 'Show it again' }).click();
  await expect(hidden).toHaveCount(0);
  await reader.goto(`/item/${listing.id}`);
  await expect(reader.getByRole('heading', { name: 'Too good to be true' })).toBeVisible();
});

test('to everyone else there is no reports page', async ({ site, visit }) => {
  for (const person of [null, await site.person()]) {
    const page = await visit('/admin', person);
    await expect(page.getByRole('heading', { name: /nothing at this address/ })).toBeVisible();
  }
});

test('feedback goes through, and the address it goes to is nowhere on the site', async ({
  site,
  visit,
}) => {
  const page = await visit('/feedback');
  const seen = [];
  page.on('response', async (response) => seen.push(await response.text().catch(() => '')));
  await page.reload();
  await page.getByLabel('What’s on your mind?').fill('Add a map of the hostels.');
  await page.getByLabel('Your email (optional)').fill('fan@example.com');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sent. Thanks for telling us.' })).toBeVisible();
  await expect.poll(() => site.mailTo('owner-inbox@example.org').at(-1)?.text).toContain('a map');
  expect(seen.length).toBeGreaterThan(5);
  expect(seen.filter((text) => text.includes('owner-inbox'))).toEqual([]);
});

test('deleting an account needs the password and leaves the other person’s chat', async ({
  site,
  visit,
}) => {
  const seller = await member(site, 'leaver@example.com', 'Leaving Leela');
  const listing = await post(seller, { title: 'Guitar stand' });
  const buyer = await site.person();
  const { body } = await buyer.post(`/api/listings/${listing.id}/messages`, {
    text: 'Does it fold?',
    clientId: 'stand',
  });
  const page = await visit('/me/settings', seller);
  await page.getByRole('button', { name: 'Delete your account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Your password').fill('not this one');
  await dialog.getByRole('button', { name: 'Delete it all' }).click();
  await expect(dialog.getByText('That’s not your password.')).toBeVisible();
  await dialog.getByLabel('Your password').fill('kettle and books');
  await dialog.getByRole('button', { name: 'Delete it all' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

  const hers = await visit(`/inbox/${body.conversation}`, buyer);
  await expect(hers.getByRole('heading', { name: 'Deleted account' })).toBeVisible();
  await expect(hers.locator('.message-text')).toHaveText('Does it fold?');
  await expect(hers.getByText('This account was deleted')).toBeVisible();
});
