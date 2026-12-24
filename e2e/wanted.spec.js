import { photo } from '../server/test/helpers.js';
import { expect, member, password, post, test } from './site.js';

const notice = (page, text) => page.locator('.notice', { hasText: text });

async function need(person, details) {
  const { status, body } = await person.post('/api/wanted', details);
  expect(status, JSON.stringify(body)).toBe(201);
  return body.post;
}

test('an empty search turns into a wanted post, and what turns up later shows on it', async ({
  site,
  visit,
}) => {
  const asker = await site.person({ name: 'Priya Verma' });
  const page = await visit('/?q=trombone&category=music', asker);
  await page.getByRole('link', { name: 'Post it as wanted' }).click();
  await expect(page.getByLabel('What do you need?')).toHaveValue('trombone');
  await expect(page.locator('.block:has(:checked)')).toHaveText('Music');
  await page.getByLabel('The most you’d pay (optional)').fill('cheap');
  await page.getByRole('button', { name: 'Post it' }).click();
  await expect(page.getByText('Set a price in whole rupees.')).toBeVisible();
  await page.getByLabel('The most you’d pay (optional)').fill('3,000');
  await page.locator('.spot', { hasText: 'KNGH' }).click();
  await page.getByLabel('Anything else? (optional)').fill('For the college band.');
  await page.getByRole('button', { name: 'Post it' }).click();

  await expect(page.getByText('It’s on the board.')).toBeVisible();
  await expect(notice(page, 'trombone, up to ₹3,000')).toContainText('For the college band.');
  await expect(page.getByText('Nothing fits yet.')).toBeVisible();

  const listing = await post(await site.person(), {
    title: 'Old trombone',
    price: 2500,
    category: 'music',
  });
  await expect.poll(() => site.mailTo(asker.email).length).toBe(1);
  expect(site.mailTo(asker.email)[0].text).toContain(`/item/${listing.id}`);
  await page.reload();
  await expect(page.locator('.own-notice .tile-title')).toHaveText('Old trombone');
  await page.locator('.own-notice .tile-link').click();
  await expect(page).toHaveURL(`/item/${listing.id}`);
});

test('"I have one" with something already up opens the chat with the person who asked', async ({
  site,
  visit,
}) => {
  const asker = await site.person({ name: 'Priya Verma' });
  const seller = await site.person({ name: 'Rohan Mishra' });
  await need(asker, { title: 'Ukulele', max: 900 });
  await post(seller, { title: 'Blue ukulele', price: 800 });
  await post(seller, { title: 'Something else' });

  const his = await visit('/wanted', seller);
  await notice(his, 'Ukulele').getByRole('button', { name: 'I have one' }).click();
  const dialog = his.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Priya needs: Ukulele, up to ₹900');
  await expect(dialog.locator('.have-title')).toHaveText(['Blue ukulele', 'Something else']);
  await dialog.getByRole('button', { name: /Blue ukulele/ }).click();
  await expect(his.getByRole('heading', { name: 'Priya Verma' })).toBeVisible();
  await expect(his.locator('.pinned')).toContainText('Blue ukulele');
  await expect(
    his.locator('.chat-note', { hasText: 'You answered the wanted post “Ukulele”' }),
  ).toBeVisible();

  const hers = await visit('/inbox', asker);
  await hers.locator('.row', { hasText: 'Blue ukulele' }).click();
  await expect(
    hers.locator('.chat-note', { hasText: 'Rohan answered the wanted post “Ukulele”' }),
  ).toBeVisible();
  await expect(hers.getByRole('button', { name: 'Make an offer' })).toBeVisible();
});

test('"I have one" with nothing up yet leads to a filled-in form and then the chat', async ({
  site,
  visit,
}) => {
  const asker = await site.person({ name: 'Priya Verma' });
  await need(asker, { title: 'Sitar', max: 5000, category: 'music', spot: 'library' });
  const page = await visit('/wanted', await site.person({ name: 'Rohan Mishra' }));
  await notice(page, 'Sitar').getByRole('button', { name: 'I have one' }).click();
  await page.getByRole('link', { name: 'Put up a new one' }).click();
  await expect(page.getByText('For Priya, who needs: Sitar, up to ₹5,000.')).toBeVisible();
  await expect(page.getByLabel('What is it?')).toHaveValue('Sitar');
  await expect(page.locator('.block:has(:checked)')).toHaveText(['Music']);
  await expect(page.locator('.spot:has(:checked)')).toHaveText('Library');

  await page.locator('.photos input').setInputFiles({
    name: 'sitar.jpg',
    mimeType: 'image/jpeg',
    buffer: await photo(900, 1200),
  });
  await expect(page.locator('.photos img')).toHaveCount(1);
  await page.getByLabel('Price', { exact: true }).fill('4500');
  await page.locator('.block', { hasText: 'Good' }).click();
  await page.getByRole('button', { name: 'Put it up' }).click();
  await expect(page.locator('.pinned')).toContainText('₹4,500');
  await expect(
    page.locator('.chat-note', { hasText: 'You answered the wanted post “Sitar”' }),
  ).toBeVisible();

  // The ordinary form has a draft of its own and starts empty.
  await page.goto('/sell');
  await expect(page.getByLabel('What is it?')).toHaveValue('');
});

test('signing in halfway comes back to the same post and to a filled-in form', async ({
  site,
  visit,
}) => {
  await member(site, 'halfway@example.com');
  const wanted = await need(await site.person({ name: 'Asha' }), { title: 'Harmonium' });
  const page = await visit('/wanted');
  const signIn = async () => {
    await page.getByLabel('Email').fill('halfway@example.com');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  await notice(page, 'Harmonium').getByRole('button', { name: 'I have one' }).click();
  await signIn();
  await expect(page).toHaveURL(`/wanted?answer=${wanted.id}`);
  await expect(page.getByRole('dialog')).toContainText('Asha needs: Harmonium');

  await page.context().clearCookies();
  await page.goto('/wanted/new');
  await page.getByLabel('What do you need?').fill('Tabla');
  await page.getByLabel('Anything else? (optional)').fill('Even a worn one.');
  await page.getByRole('button', { name: 'Post it' }).click();
  await signIn();
  await expect(page.getByLabel('Anything else? (optional)')).toHaveValue('Even a worn one.');
  await page.getByRole('button', { name: 'Post it' }).click();
  await expect(notice(page, 'Tabla')).toContainText('Even a worn one.');
});

test('your own posts can be edited and taken down, and nobody else’s can', async ({
  site,
  visit,
}) => {
  const asker = await site.person();
  await need(asker, { title: 'Flute' });
  const page = await visit('/wanted', asker);
  const own = page.locator('.own-notice');
  await expect(own.getByRole('button', { name: 'I have one' })).toHaveCount(0);
  await own.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('What do you need?').fill('Bamboo flute');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(own).toContainText('Bamboo flute');

  const other = await visit('/wanted', await site.person());
  await expect(notice(other, 'Bamboo flute').getByRole('link', { name: 'Edit' })).toHaveCount(0);
  await own.getByRole('button', { name: 'Take it down' }).click();
  await expect(own).toHaveCount(0);
  await other.reload();
  await expect(notice(other, 'Bamboo flute')).toHaveCount(0);
});
