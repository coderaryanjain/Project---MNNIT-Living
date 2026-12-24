import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startGoogle } from './google.js';
import { startSite } from './helpers.js';

let google;
let site;
before(async () => {
  google = await startGoogle();
  site = await startSite({
    studentsOnly: true,
    url: 'https://living.example',
    google: google.settings,
  });
});
after(async () => {
  await site.stop();
  await google.stop();
});

const details = { name: 'Priya', password: 'kettle and books' };

test('sign-up can be limited to college addresses', async () => {
  const browser = site.visitor();
  const outside = await browser.post('/api/auth/signup', { ...details, email: 'a@example.com' });
  assert.equal(outside.status, 400);
  assert.match(outside.body.fields.email, /mnnit\.ac\.in/);
  const inside = await browser.post('/api/auth/signup', {
    ...details,
    email: 'made.up.a@mnnit.ac.in',
  });
  assert.equal(inside.status, 200);
});

test('joining with Google is limited too, but nobody who is in already is kept out', async () => {
  await site.person({ email: 'graduate@example.com' });
  for (const [email, place] of [
    ['b@example.com', '/signin?google=students'],
    ['graduate@example.com', '/welcome?next=%2F'],
    ['made.up.c@mnnit.ac.in', '/welcome?next=%2F'],
  ]) {
    google.be({ email });
    const browser = site.visitor();
    const asked = await browser.get('/api/auth/google');
    assert.match(asked.headers.getSetCookie()[0], /HttpOnly; Secure; SameSite=Lax/);
    const { pathname, search } = new URL(google.sayYes(asked.headers.get('location')));
    assert.equal((await browser.get(pathname + search)).headers.get('location'), place, email);
  }
});

test('cookies are secure when the site is on https', async () => {
  const browser = site.visitor();
  const answer = await browser.post('/api/auth/signup', {
    ...details,
    email: 'made.up.b@mnnit.ac.in',
  });
  assert.match(answer.headers.getSetCookie()[0], /Secure/);
});
