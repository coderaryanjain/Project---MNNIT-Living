import { DAY } from '../server/test/helpers.js';
import { expect, member, password, post, test, theAdmin } from './site.js';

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

// Goes to every place where a name stands without the badge, as someone who has dealt with them.
async function everywhere(site, visit, details, look) {
  const rohan = await theAdmin(site);
  const person = await site.person(details);
  const { id } = await post(rohan, { title: 'Marked down' });
  const hello = { text: 'Hello', clientId: 'hello' };
  const { body } = await person.post(`/api/listings/${id}/messages`, hello);
  await person.post('/api/wanted', { title: 'Marker pens', spot: 'malaviya' });
  await person.post(`/api/listings/${id}/report`, { reason: 'other' });
  await rohan.post(`/api/listings/${id}/status`, { status: 'sold', buyer: person.id });
  const review = { good: true, text: 'Went well.' };
  await person.post(`/api/conversations/${body.conversation}/review`, review);
  await rohan.put(`/api/me/blocked/${person.id}`);
  await rohan.post(`/api/people/${person.id}/report`, { reason: 'other' });

  const page = await visit('/', rohan);
  const check = async (path, item) => {
    await page.goto(path);
    const place = page.locator(item, { hasText: person.name });
    await expect(place, path).toBeVisible();
    await look(place.getByRole('img', { name: 'Verified student' }), path);
  };
  for (const [path, item] of [
    ['/inbox', '.row'],
    [`/inbox/${body.conversation}`, '.chat-who'],
    ['/wanted', '.notice'],
    [`/people/${rohan.id}`, '.reviews li'],
    ['/me/settings', '.settings-blocked'],
    ['/admin', '.report-title'],
    ['/admin', '.report .muted'],
  ]) {
    await check(path, item);
  }
  await rohan.put(`/api/admin/people/${person.id}/suspended`);
  await check('/admin', '.off');
}

test('a verified student has the mark behind their name wherever the badge isn’t', async ({
  site,
  visit,
}) => {
  const meera = { name: 'Meera Pillai', collegeEmail: 'made.up.pillai@mnnit.ac.in' };
  await everywhere(site, visit, meera, async (mark, path) => {
    await expect(mark, path).toBeVisible();
    // There's room for all of it, so the mark mustn't make it wrap.
    const lines = await mark.evaluate((svg) => svg.previousElementSibling.getClientRects().length);
    expect(lines, path).toBe(1);
  });
  const kabir = { name: 'Kabir Anand' };
  await everywhere(site, visit, kabir, (mark, path) => expect(mark, path).toHaveCount(0));
});

for (const [kind, name] of [
  ['of one word', 'W'.repeat(40)],
  ['of many', 'Aishwarya Lakshmi Venkata Subrahmanyam R'],
]) {
  test(`on a phone the mark stays right behind a long name ${kind}`, async ({ site, visit }) => {
    const collegeEmail = `made.up.long.${name.length}.${kind.length}@mnnit.ac.in`;
    const look = async (mark, path) => {
      // Wide and narrow, because at some width the last word only just fits.
      for (let width = 320; width <= 400; width += 8) {
        await mark.page().setViewportSize({ width, height: 640 });
        await mark.scrollIntoViewIfNeeded();
        const where = await mark.evaluate(whereIs);
        expect(where, `${path} at ${width}`).toEqual({ seen: true, sameLine: true, near: true });
      }
    };
    await everywhere(site, visit, { name, collegeEmail }, look);
  });
}

test('what follows a name written from right to left stays behind it', async ({ site, visit }) => {
  const name = 'محمد عبداللہ خان';
  for (const collegeEmail of ['made.up.khan@mnnit.ac.in', undefined]) {
    const person = await site.person({ name, ...(collegeEmail && { collegeEmail }) });
    await person.post('/api/wanted', { title: collegeEmail ? 'Wall clock' : 'Alarm clock' });
  }
  // Only a time that starts with a number could move to the wrong side.
  const before = (tab) => tab.clock.setFixedTime(Date.now() + 5 * DAY);
  const page = await visit('/wanted', null, { before });
  for (const [title, parts] of [
    ['Wall clock', ['name', 'mark', 'comma', 'time']],
    ['Alarm clock', ['name', 'comma', 'time']],
  ]) {
    const line = page.locator('.notice', { hasText: title }).locator('p', { hasText: name });
    await expect(line).toContainText('5 days ago');
    expect(await line.evaluate(fromLeftToRight), title).toEqual(parts);
  }
});

function fromLeftToRight(line) {
  const range = document.createRange();
  const first = (text) => {
    range.setStart(text, 0);
    range.setEnd(text, 1);
    return range;
  };
  const link = line.querySelector('a');
  const parts = {
    name: link.querySelector('span') ?? link,
    mark: link.querySelector('svg'),
    comma: first(link.nextSibling).cloneRange(),
    time: first(line.querySelector('.notice-when').firstChild).cloneRange(),
  };
  const left = (part) => parts[part].getBoundingClientRect().left;
  return Object.keys(parts)
    .filter((part) => parts[part])
    .sort((a, b) => left(a) - left(b));
}

// Where the mark is, compared with where the name ends or is cut off. A comma stays with them.
function whereIs(mark) {
  const name = mark.previousElementSibling;
  const text = document.createRange();
  text.selectNodeContents(name);
  const last = [...text.getClientRects()].at(-1);
  const box = mark.getBoundingClientRect();
  const middle = [box.left + box.width / 2, box.top + box.height / 2];
  const cutOff = name.scrollWidth > name.clientWidth;
  const gap = box.left - (cutOff ? name.getBoundingClientRect() : last).right;
  const lines = [last];
  const next = (mark.closest('a') ?? mark).nextSibling;
  if (next?.textContent.startsWith(',')) {
    text.setStart(next, 0);
    text.setEnd(next, 1);
    lines.push(text.getBoundingClientRect());
  }
  return {
    seen: mark.contains(document.elementFromPoint(...middle)),
    sameLine: lines.every(({ top, bottom }) => middle[1] > top && middle[1] < bottom),
    near: gap > -1 && gap < 8,
  };
}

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
  await page.locator('.spot', { hasText: 'NBH' }).click();
  const about = page.getByRole('region', { name: 'About you' });
  await about.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Course (optional)')).toHaveValue('MCA');
  await page.goto('/sell');
  await expect(page.locator('.spot:has(:checked)')).toHaveText('NBH');
});
