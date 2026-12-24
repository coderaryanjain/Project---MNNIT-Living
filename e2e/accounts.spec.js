import { expect, member, password, post, test } from './site.js';

async function join(page, site, email) {
  await page.getByLabel('Name', { exact: true }).fill('Meera Iyer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Choose a password').fill(password);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.getByLabel('Code').fill(site.codeFor(email));
  await page.getByRole('button', { name: 'Confirm' }).click();
}

async function signIn(page, email, secret = password) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

const badge = (page) => page.locator('.badge');

test('a normal address joins without a badge, and a college one brings it later', async ({
  site,
  visit,
}) => {
  const page = await visit('/join');
  await join(page, site, 'meera@example.com');
  await expect(page.getByText('You’re in.')).toBeVisible();
  await page.getByRole('button', { name: 'Meera' }).click();
  await page.getByRole('link', { name: 'My page' }).click();
  await expect(page.getByRole('heading', { name: 'Meera Iyer' })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'Change your details' }).click();
  await page.getByLabel('College email').fill('made.up.meera@mnnit.ac.in');
  await page.getByLabel('College email').press('Enter');
  await expect(page.getByRole('heading', { name: 'Check your college email' })).toBeVisible();
  await page.getByLabel('Code').fill(site.codeFor('made.up.meera@mnnit.ac.in'));
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('You’re a verified student now.')).toBeVisible();
  await expect(badge(page)).toBeVisible();
});

test('a college address joins with the badge', async ({ site, visit }) => {
  const page = await visit('/join');
  await join(page, site, 'made.up.arjun.2025@mnnit.ac.in');
  await expect(page.getByText('You’re in.')).toBeVisible();
  await page.goto('/me/settings');
  await expect(badge(page)).toBeVisible();
});

test('a wrong code counts down, and the page survives a reload', async ({ site, visit }) => {
  const page = await visit('/join');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await expect(page.getByText('What should people call you?')).toBeVisible();

  await page.getByLabel('Name', { exact: true }).fill('Slow Typist');
  await page.getByLabel('Email').fill('slow@example.com');
  await page.getByLabel('Choose a password').fill(password);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Send another in \d+s$/ })).toBeDisabled();
  await page.reload();
  await expect(page.getByText('slow@example.com')).toBeVisible();
  await page.getByLabel('Code').fill('12');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('It’s the 6 digits in the email.')).toBeVisible();
  const right = site.codeFor('slow@example.com');
  await page.getByLabel('Code').fill(right === '123456' ? '654321' : '123456');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('That’s not the code. 4 tries left.')).toBeVisible();
  await page.getByLabel('Code').fill(right);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('You’re in.')).toBeVisible();
});

test('an unknown email and a wrong password get the same answer', async ({ site, visit }) => {
  await member(site, 'known@example.com');
  const page = await visit('/signin');
  for (const email of ['nobody@example.com', 'known@example.com']) {
    await page.reload();
    await signIn(page, email, 'not the password');
    await expect(page.getByRole('alert')).toHaveText('That email and password don’t match.');
  }
  await signIn(page, 'known@example.com');
  await expect(page.getByRole('button', { name: 'Priya' })).toBeVisible();
});

test('a message written before joining is still there afterwards', async ({ site, visit }) => {
  const listing = await post(await site.person({ name: 'Rohan' }), { title: 'Drafter' });
  const page = await visit(`/item/${listing.id}`);
  await page.getByLabel('Message Rohan').fill('Is the scale included?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('link', { name: 'New here? Join' }).click();
  await join(page, site, 'newcomer@example.com');
  await expect(page).toHaveURL(`/item/${listing.id}`);
  await expect(page.getByLabel('Message Rohan')).toHaveValue('Is the scale included?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent. The answer will be in your inbox.')).toBeVisible();
});

test('a heart tapped before signing in is saved afterwards', async ({ site, visit }) => {
  await member(site, 'hearts@example.com');
  const listing = await post(await site.person(), { title: 'Table fan' });
  const page = await visit(`/item/${listing.id}`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await signIn(page, 'hearts@example.com');
  await expect(page).toHaveURL(`/item/${listing.id}`);
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
});

test('a new password signs out the other device while it is open', async ({ site, visit }) => {
  const priya = await member(site, 'forgetful@example.com');
  const phone = await visit('/me/listings', priya);
  await expect(phone.getByRole('button', { name: 'Priya' })).toBeVisible();

  const laptop = await visit('/forgot');
  await laptop.getByLabel('Email').fill('forgetful@example.com');
  await laptop.getByRole('button', { name: 'Send the code' }).click();
  await expect(laptop.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await laptop.getByLabel('Code').fill(site.codeFor('forgetful@example.com'));
  await laptop.getByLabel('New password').fill('a brand new one');
  await laptop.getByRole('button', { name: 'Change password' }).click();
  await expect(laptop.getByRole('button', { name: 'Priya' })).toBeVisible();
  await expect(phone).toHaveURL('/signin?next=%2Fme%2Flistings');
});

test('signing in from the header goes home, not back to a page about signing in', async ({
  site,
  visit,
}) => {
  await member(site, 'header@example.com');
  for (const path of ['/forgot', '/code', '/join?next=%2Fabout']) {
    const page = await visit(path);
    await page.locator('.top-nav').getByRole('link', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await signIn(page, 'header@example.com');
    await expect(page).toHaveURL(path.includes('about') ? '/about' : '/');
  }
});

test('a sign-in link never leads to another site', async ({ site, visit }) => {
  await member(site, 'careful@example.com');
  for (const next of [
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
  ]) {
    const page = await visit(`/signin?next=${encodeURIComponent(next)}`);
    await signIn(page, 'careful@example.com');
    await expect(page.getByRole('button', { name: 'Priya' })).toBeVisible();
    await expect(page).toHaveURL('/');
  }
});

test('settings are kept, and the usual spot is filled in when selling', async ({ site, visit }) => {
  const page = await visit('/me/settings', await site.person({ name: 'Kabir' }));
  await page.getByLabel('Course (optional)').fill('MCA');
  await page.getByLabel('Passing out in (optional)').selectOption({ index: 3 });
  await page.locator('.spot', { hasText: 'Azad' }).click();
  const about = page.getByRole('region', { name: 'About you' });
  await about.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Course (optional)')).toHaveValue('MCA');
  await page.goto('/sell');
  await expect(page.locator('.spot:has(:checked)')).toHaveText('Azad');
});
