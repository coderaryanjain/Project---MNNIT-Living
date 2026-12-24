import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startSite } from './helpers.js';

let site;
before(async () => {
  site = await startSite({ studentsOnly: true, url: 'https://living.example' });
});
after(() => site.stop());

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

test('cookies are secure when the site is on https', async () => {
  const browser = site.visitor();
  const answer = await browser.post('/api/auth/signup', {
    ...details,
    email: 'made.up.b@mnnit.ac.in',
  });
  assert.match(answer.headers.getSetCookie()[0], /Secure/);
});
