import { photo } from '../server/test/helpers.js';
import { User } from '../server/src/models/User.js';
import { expect, member, password, post, problems, test } from './site.js';

const button = (page) => page.getByRole('link', { name: 'Continue with Google' });
const name = (page) => page.getByLabel('Name', { exact: true });

// Presses the button on whichever page this is, and says yes at Google as `person`.
async function goThrough(page, site, person) {
  site.google.be(person);
  await button(page).click();
  await page.getByRole('link', { name: 'Yes, go on' }).click();
}

test('someone new joins with Google and finds what they had typed', async ({ site, visit }) => {
  const listing = await post(await site.person({ name: 'Rohan' }), { title: 'Table lamp' });
  const page = await visit(`/item/${listing.id}`);
  await page.getByLabel('Message Rohan').fill('Can I come at six?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await goThrough(page, site, { email: 'meera.g@example.com', name: 'Meera Iyer 20214123' });

  await expect(page.getByRole('heading', { name: 'What should people call you?' })).toBeVisible();
  await expect(page.getByText('meera.g@example.com')).toBeVisible();
  await expect(name(page)).toHaveValue('Meera Iyer');
  await name(page).fill(' ');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.locator('.field-error')).toBeVisible();
  await expect(name(page)).toBeFocused();
  await name(page).fill('Meera');
  await page.getByRole('button', { name: 'Join', exact: true }).click();

  await expect(page).toHaveURL(`/item/${listing.id}`);
  await expect(page.getByText('You’re in.')).toBeVisible();
  await expect(page.locator('.top-nav').getByRole('button', { name: 'Meera' })).toBeVisible();
  await expect(page.getByLabel('Message Rohan')).toHaveValue('Can I come at six?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent.')).toBeVisible();
  // Back leads to Google at once. The page for names isn't there any more.
  await page.goBack();
  await expect(page).toHaveTitle('Google');
});

test('a half-filled listing, its photo and a tapped heart survive the way through', async ({
  site,
  visit,
}) => {
  const email = 'through@example.com';
  await member(site, email);
  const lamp = await post(await site.person(), { title: 'Heart me' });
  const page = await visit('/?q=heart+me');
  await page.locator('.tile .save').click();
  await expect(page).toHaveURL(/signin/);
  await goThrough(page, site, { email });
  await expect(page).toHaveURL('/?q=heart+me');
  await page.goto('/me/saved');
  await expect(page.locator('.tile-title')).toHaveText([lamp.title]);

  await page.context().clearCookies();
  const form = await visit('/sell');
  await form.locator('.photos input').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await photo(900, 1200),
  });
  await expect(form.locator('.photos img')).toHaveCount(1);
  await form.getByLabel('What is it?').fill('Through Google');
  await form.getByLabel('Price', { exact: true }).fill('800');
  await form.locator('.block', { hasText: 'Sports' }).click();
  await form.locator('.block', { hasText: 'Good' }).click();
  await form.locator('.spot', { hasText: 'Patel' }).click();
  await form.getByRole('button', { name: 'Put it up' }).click();
  await goThrough(form, site, { email });
  await expect(form).toHaveURL('/sell');
  await expect(form.getByLabel('What is it?')).toHaveValue('Through Google');
  await expect(form.locator('.photos img')).toHaveCount(1);
  await form.getByRole('button', { name: 'Put it up' }).click();
  await expect(form.locator('.listing-title')).toHaveText('Through Google');
});

test('a college address opens the account it is on once that is turned on in Settings', async ({
  site,
  visit,
}) => {
  const [email, college] = ['only.badge@example.com', 'made.up.only.badge@mnnit.ac.in'];
  const person = await member(site, email);
  await person.post('/api/me/college-email', { email: college });
  await person.post('/api/auth/confirm', { code: site.codeFor(college) });

  const page = await visit('/signin?next=%2Fme%2Fsettings');
  await goThrough(page, site, { email: college });
  const lead = page.locator('.auth-lead');
  await expect(lead).toContainText('on an account here, but only for its badge');
  // Anyone could be sitting here next, and the account may not even be theirs.
  await expect(lead).not.toContainText(college);
  await expect(lead.getByRole('link', { name: 'tell us' })).toHaveAttribute('href', '/feedback');
  expect(await problems(page)).toEqual([]);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/me/settings');

  const part = page.getByRole('region', { name: 'Verified student' });
  const dialog = page.getByRole('dialog');
  const turnOn = async (typed) => {
    await dialog.getByLabel('Your password').fill(typed);
    await dialog.getByRole('button', { name: 'Turn it on' }).click();
  };
  await part.getByRole('button', { name: 'Turn it on' }).click();
  await expect(dialog).toContainText(college);
  expect(await problems(page)).toEqual([]);
  await turnOn('not this one');
  await expect(dialog.locator('.field-error')).toBeVisible();
  await turnOn(password);
  await expect(dialog).toBeHidden();
  await expect(part.getByRole('button', { name: 'Turn it off' })).toBeVisible();

  const other = await visit('/signin?next=%2Fwanted');
  await goThrough(other, site, { email: college });
  await expect(other).toHaveURL('/wanted');

  // It says so when that doesn't work.
  await page.route('**/api/me/google', (route) => route.abort('connectionfailed'));
  await part.getByRole('button', { name: 'Turn it off' }).click();
  await expect(page.locator('.toast')).toContainText('reach the site');
  await page.unroute('**/api/me/google');
  await part.getByRole('button', { name: 'Turn it off' }).click();
  await expect(part.getByRole('button', { name: 'Turn it on' })).toBeVisible();
  // Whoever had come in that way is out at once.
  await expect(other.locator('.top-nav').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await part.getByRole('button', { name: 'Take the address off' }).click();
  await expect(dialog).toContainText('loses the badge');
  await dialog.getByRole('button', { name: 'Take it off' }).click();
  await expect(dialog).toBeHidden();
  await expect(part.getByLabel('College email')).toBeVisible();
  await page.goto(`/people/${person.id}`);
  await expect(page.getByRole('heading', { name: 'Priya Verma' })).toBeVisible();
  await expect(page.getByText('Verified student')).toHaveCount(0);
});

test('without a password that takes a code, and a college address comes with a warning', async ({
  site,
  visit,
}) => {
  const [email, college] = ['code.instead@example.com', 'made.up.code.instead@mnnit.ac.in'];
  const page = await visit('/signin');
  await goThrough(page, site, { email, name: 'Asha' });
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/me/settings');
  const signIn = page.getByRole('region', { name: 'Sign-in email' });
  await expect(signIn).toContainText('Set a password below first');
  await expect(signIn).not.toContainText('graduate');
  await User.updateOne({ email }, { collegeEmail: college });
  await page.reload();
  const part = page.getByRole('region', { name: 'Verified student' });
  const dialog = page.getByRole('dialog');
  await part.getByRole('button', { name: 'Turn it on' }).click();
  await dialog.getByRole('button', { name: 'Send me a code' }).click();
  await expect(dialog.getByLabel('Code')).toBeVisible();
  await dialog.getByLabel('Code').fill(site.codeFor(email));
  await dialog.getByRole('button', { name: 'Turn it on' }).click();
  await expect(part.getByRole('button', { name: 'Turn it off' })).toBeVisible();

  // Once this one stops working, neither Google nor the reset email would let them in.
  const student = await visit('/signin');
  await goThrough(student, site, { email: 'made.up.fresher@mnnit.ac.in', name: 'Meera' });
  await student.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(student).toHaveURL('/');
  await student.goto('/me/settings');
  await expect(student.getByRole('region', { name: 'Sign-in email' })).toContainText(
    'College addresses stop working after you graduate',
  );
  // It's what they sign in with, so there's nothing to turn on or take off.
  const badge = student.getByRole('region', { name: 'Verified student' });
  await expect(badge).toContainText('made.up.fresher@mnnit.ac.in');
  await expect(badge.getByRole('button')).toHaveCount(0);
});

test('changing your mind at Google is fine, and email still works', async ({ site, visit }) => {
  const email = 'changed.mind@example.com';
  await member(site, email);
  const page = await visit('/join?next=%2Fwanted%2Fnew');
  await button(page).click();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('nothing has changed')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/wanted/new');
});

test('whatever goes wrong on the way is said in plain words', async ({ visit }) => {
  for (const [why, words] of [
    ['failed', 'Try again'],
    ['unverified', 'hasn’t checked'],
    ['suspended', 'suspended'],
    ['students', '@mnnit.ac.in'],
    ['busy', 'five minutes'],
  ]) {
    const page = await visit(`/signin?google=${why}`);
    await expect(page.locator('.auth-lead')).toContainText(words);
  }
  const page = await visit('/signin?google=constructor');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('.auth-lead')).toHaveCount(0);
});

test('the name page has nothing to say to anyone who did not come from Google', async ({
  site,
  visit,
}) => {
  const page = await visit('/welcome');
  await expect(page.getByRole('heading', { name: 'Start again' })).toBeVisible();
  await page.locator('.auth').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/signin');
  const known = await visit('/welcome?next=//evil.example', await site.person());
  await expect(known).toHaveURL('/');
});

test('the name page fits a phone and has no serious problems', async ({ site, visit }) => {
  for (const colorScheme of ['light', 'dark']) {
    const page = await visit('/join', null, {
      colorScheme,
      viewport: { width: 360, height: 700 },
    });
    // As wide as a name gets. All in capitals it would be made smaller.
    const wide = `w${'W'.repeat(59)}`;
    await goThrough(page, site, { email: `${'w'.repeat(60)}@example.com`, name: wide });
    await expect(name(page)).toHaveValue(wide.slice(0, 40));
    expect(await problems(page)).toEqual([]);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
  }
});

test('without a password, one can be set or the account deleted with a code', async ({
  site,
  visit,
}) => {
  const email = 'no.password@example.com';
  const page = await visit('/signin?next=%2Fme%2Fsettings');
  await goThrough(page, site, { email, name: 'Nopass' });
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page).toHaveURL('/me/settings');
  await expect(page.getByLabel('Current password')).toHaveCount(0);
  await expect(page.getByLabel('New email')).toHaveCount(0);

  const remove = page.getByRole('button', { name: 'Delete your account' });
  const dialog = page.getByRole('dialog');
  await remove.click();
  await dialog.getByRole('button', { name: 'Send me a code' }).click();
  await expect(dialog.getByRole('button', { name: /^Send another in \d+s$/ })).toBeDisabled();
  await dialog.getByLabel('Code').fill('12');
  await dialog.getByRole('button', { name: 'Delete it all' }).click();
  await expect(dialog.getByText('It’s the 6 digits in the email.')).toBeVisible();
  const first = site.codeFor(email);
  // The page for codes has nothing to do with this one.
  await page.goto('/code');
  await expect(page).toHaveURL('/me/settings');

  await page.getByRole('button', { name: 'Set a password' }).click();
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await expect.poll(() => site.codeFor(email)).not.toBe(first);
  await page.getByLabel('Code').fill(site.codeFor(email));
  await page.getByLabel('New password').fill(password);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL('/me/settings');
  await expect(page.getByLabel('Current password')).toBeVisible();
  await remove.click();
  await expect(dialog.getByLabel('Your password')).toBeVisible();

  const other = await visit('/signin');
  await goThrough(other, site, { email: 'gone.by.code@example.com', name: 'Gone' });
  await other.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(other).toHaveURL('/');
  await other.goto('/me/settings');
  await other.getByRole('button', { name: 'Delete your account' }).click();
  await other.getByRole('button', { name: 'Send me a code' }).click();
  await expect(other.getByLabel('Code')).toBeVisible();
  await other.getByLabel('Code').fill(site.codeFor('gone.by.code@example.com'));
  await other.getByRole('button', { name: 'Delete it all' }).click();
  await expect(other.locator('.top-nav').getByRole('link', { name: 'Sign in' })).toBeVisible();
  expect(await User.countDocuments({ email: 'gone.by.code@example.com' })).toBe(0);
});

test('without keys there is no button', async ({ visit }) => {
  const page = await visit('/signin', null, {
    before: (tab) =>
      tab.route('**/signin', async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        expect(html).toContain('"google":true');
        await route.fulfill({ response, body: html.replace('"google":true', '"google":false') });
      }),
  });
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

test('what the site keeps is one tap away from joining and from every page', async ({ visit }) => {
  const page = await visit('/join');
  await page.locator('.auth').getByRole('link', { name: 'What we keep about you' }).click();
  await expect(page).toHaveURL('/privacy');
  for (const who of ['Render', 'MongoDB Atlas', 'Cloudinary', 'Brevo', 'Google']) {
    await expect(page.locator('main')).toContainText(who);
  }
  await page.goto('/about');
  await page.locator('.footer').getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL('/privacy');
});
