import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { startGoogle } from './google.js';
import { startSite, until } from './helpers.js';
import { Listing } from '../src/models/Listing.js';
import { Session } from '../src/models/Session.js';
import { Trip } from '../src/models/Trip.js';
import { User } from '../src/models/User.js';

let google;
let site;
before(async () => {
  google = await startGoogle();
  site = await startSite({ google: google.settings });
});
after(async () => {
  await google.stop();
  await site.stop();
});
beforeEach(() => google.fail(false));

const password = 'kettle and books';

// Presses the button, and gives back the address at Google it leads to.
async function press(browser, next) {
  const query = next === undefined ? '' : `?next=${encodeURIComponent(next)}`;
  const { status, headers } = await browser.get(`/api/auth/google${query}`);
  assert.equal(status, 302);
  return headers.get('location');
}

// Follows Google's answer back to the site, and gives back where that leads.
async function land(browser, answer, on = site) {
  const { pathname, search } = new URL(answer);
  const { status, headers } = await browser.get(pathname + search);
  assert.equal(status, 302);
  return new URL(headers.get('location'), on.url);
}

async function comeAs(claims, { next, browser = site.visitor() } = {}) {
  google.be(claims);
  const place = await land(browser, google.sayYes(await press(browser, next)));
  return { browser, place };
}

const where = (place) => place.pathname + place.search;
const me = async (browser) => (await browser.get('/api/me')).body.user;

async function joinAs(claims, name = claims.name) {
  const { browser, place } = await comeAs(claims);
  assert.equal(where(place), '/welcome?next=%2F');
  const answer = await browser.post('/api/auth/google/new', { name });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return browser;
}

async function joinByEmail(email, name = 'Priya Verma') {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name, email, password });
  const { body } = await browser.post('/api/auth/confirm', { code: site.codeFor(email) });
  return Object.assign(browser, { id: body.user.id });
}

test('it asks Google for a name and an address and nothing else', async () => {
  const { searchParams: asked } = new URL(await press(site.visitor(), '/sell'));
  assert.equal(asked.get('scope'), 'openid email profile');
  assert.equal(asked.get('response_type'), 'code');
  assert.equal(asked.get('client_id'), 'client-1');
  assert.equal(asked.get('redirect_uri'), 'http://localhost:3000/api/auth/google/callback');
  // On a shared computer nobody should end up in the account of whoever was there before.
  assert.equal(asked.get('prompt'), 'select_account');
  assert.ok(asked.get('state').length > 30 && asked.get('nonce').length > 30);
});

test('someone new says what to be called, and then has an account without a password', async () => {
  const { browser, place } = await comeAs(
    { email: 'Meera@Example.com', name: 'Meera Iyer' },
    { next: '/item/1?a=b' },
  );
  assert.equal(where(place), '/welcome?next=%2Fitem%2F1%3Fa%3Db');
  assert.equal(await me(browser), null);
  assert.equal(await User.countDocuments({ email: 'meera@example.com' }), 0);
  assert.deepEqual((await browser.get('/api/auth/google/new')).body.pending, {
    name: 'Meera Iyer',
    email: 'meera@example.com',
  });
  const nameless = await browser.post('/api/auth/google/new', { name: ' ' });
  assert.equal(nameless.status, 400);
  assert.ok(nameless.body.fields.name);

  const { status, body } = await browser.post('/api/auth/google/new', { name: ' Meera ' });
  assert.equal(status, 200);
  assert.equal(body.user.name, 'Meera');
  assert.equal(body.user.verified, false);
  assert.equal(body.user.hasPassword, false);
  assert.equal((await me(browser)).email, 'meera@example.com');
  assert.equal((await User.findOne({ email: 'meera@example.com' })).passwordHash, undefined);
  // Nothing of it stays behind, and it can't be done again.
  assert.equal((await browser.post('/api/auth/google/new', { name: 'Again' })).status, 410);
  assert.equal(await Trip.countDocuments({ email: 'meera@example.com' }), 0);
});

test('a college address gets the badge, and its number is left out of the name', async () => {
  for (const [name, shown] of [
    ['RAHUL KUMAR 20214123', 'Rahul Kumar'],
    ['2022CA045 Rahul', 'Rahul'],
    ['Rahul Kumar (20214123)', 'Rahul Kumar'],
    ['20214123-RAHUL', 'Rahul'],
    ['Anne-Marie O’Neil Jr.', 'Anne-Marie O’Neil Jr.'],
    ['राहुल कुमार', 'राहुल कुमार'],
    ['20214123', ''],
    [undefined, ''],
    ['w'.repeat(60), 'w'.repeat(40)],
  ]) {
    const { browser } = await comeAs({ email: 'made.up.a@mnnit.ac.in', name });
    const { body } = await browser.get('/api/auth/google/new');
    assert.equal(body.pending.name, shown, String(name));
  }
  const browser = await joinAs({ email: 'made.up.rahul@mnnit.ac.in', name: 'Rahul' });
  assert.equal((await me(browser)).verified, true);
  assert.equal((await me(browser)).collegeEmail, 'made.up.rahul@mnnit.ac.in');
});

test('a name all in capitals is filled in the way people write it', async () => {
  for (const [name, shown] of [
    ['ASHA KUMARI', 'Asha Kumari'],
    ['ANNE-MARIE O’NEIL', 'Anne-Marie O’Neil'],
    ['A.K. GUPTA', 'A.K. Gupta'],
    ["ÉLODIE D'SOUZA", "Élodie D'Souza"],
    ['ASHA Kumari', 'ASHA Kumari'],
    ['Asha KUMARI', 'Asha KUMARI'],
    ['आशा KUMARI', 'आशा Kumari'],
  ]) {
    const { browser } = await comeAs({ email: 'in.capitals@example.com', name });
    const { body } = await browser.get('/api/auth/google/new');
    assert.equal(body.pending.name, shown, name);
  }
});

// Puts a college address on the account that's open in this browser.
async function addCollege(browser, email) {
  await browser.post('/api/me/college-email', { email });
  return browser.post('/api/auth/confirm', { code: site.codeFor(email) });
}
const turnOn = (browser, email, proof = { password }) =>
  browser.post('/api/me/google', { email, ...proof });
const signIn = (browser, email, more) =>
  browser.post('/api/auth/signin', { email, password, ...more });

test('the sign-in address leads into the account that has it', async () => {
  const priya = await joinByEmail('has.it@example.com');
  const people = await User.countDocuments();
  const { browser, place } = await comeAs(
    { email: 'Has.It@example.com', name: 'Someone' },
    { next: '/inbox' },
  );
  assert.equal(where(place), '/welcome?next=%2Finbox');
  const user = await me(browser);
  assert.deepEqual([user.id, user.name, user.hasPassword], [priya.id, 'Priya Verma', true]);
  assert.equal(await User.countDocuments(), people);
});

test('a college address does too, once its owner has turned that on with the password', async () => {
  const [email, college] = ['both@example.com', 'made.up.both@mnnit.ac.in'];
  const priya = await joinByEmail(email);
  await addCollege(priya, college);
  const people = await User.countDocuments();
  const come = async () => {
    const { browser, place } = await comeAs({ email: college }, { next: '/inbox' });
    return { place: where(place), browser, user: await me(browser) };
  };
  const { browser, ...refused } = await come();
  assert.deepEqual(refused, { place: '/signin?google=badge&next=%2Finbox', user: null });
  // Whose account it is isn't said, and it's no new person either.
  assert.deepEqual((await browser.get('/api/auth/google/new')).body, { pending: null });
  assert.equal((await browser.post('/api/auth/google/new', { name: 'Someone' })).status, 410);

  for (const proof of [{}, { password: 'wrong wrong' }, { code: '123456' }]) {
    assert.equal((await turnOn(priya, college, proof)).status, 400, JSON.stringify(proof));
  }
  assert.equal((await priya.post('/api/me/google', { password })).status, 400);
  assert.equal((await come()).user, null);
  const { status, body } = await turnOn(priya, college);
  assert.deepEqual([status, body.user.collegeOpens], [200, true]);
  // The usual address hears about it, and which one it is.
  const told = await until(
    () => site.mailTo(email).find(({ subject }) => /Google/.test(subject)),
    'the email about it',
  );
  assert.ok(told.text.includes(college));

  const opened = await come();
  assert.deepEqual([opened.place, opened.user.id], ['/welcome?next=%2Finbox', priya.id]);
  assert.equal(await User.countDocuments(), people);
  const off = await priya.del('/api/me/google');
  assert.deepEqual([off.status, off.body.user.collegeOpens], [200, false]);
  assert.equal((await come()).user, null);
  // Whoever is in that way already is out as well.
  assert.equal(await me(opened.browser), null);
  assert.equal((await me(priya)).id, priya.id);
});

test('it’s only turned on for the address people were shown', async () => {
  const [email, hers, his] = [
    'swapped@example.com',
    'made.up.hers@mnnit.ac.in',
    'made.up.his@mnnit.ac.in',
  ];
  const priya = await joinByEmail(email);
  await addCollege(priya, hers);
  // She has the question about her own address in front of her when someone swaps it for his.
  await priya.del('/api/me/college-email');
  await addCollege(priya, his);
  const { status, body } = await turnOn(priya, hers);
  assert.equal(status, 409);
  assert.match(body.error, /Reload/);
  for (const address of [hers, his]) {
    assert.equal(await me((await comeAs({ email: address })).browser), null);
  }
});

test('turning it on again and again doesn’t use up the emails', async () => {
  const [email, college] = ['again.and.again@example.com', 'made.up.again@mnnit.ac.in'];
  const priya = await joinByEmail(email);
  await addCollege(priya, college);
  const answers = [];
  for (let i = 0; i < 12; i += 1) answers.push(await turnOn(priya, college));
  assert.deepEqual([answers[0].status, answers.at(-1).status], [200, 429]);
  // She has a password and never asked for a code.
  assert.doesNotMatch(answers.at(-1).body.error, /code/);
  assert.ok(site.mailTo(email).length < 14);
});

test('without a password, turning that on takes a code from the inbox', async () => {
  const [email, college] = ['no.pass.yet@example.com', 'made.up.no.pass@mnnit.ac.in'];
  const asha = await joinAs({ email, name: 'Asha' });
  await addCollege(asha, college);
  for (const proof of [{}, { password: '' }, { password }, { code: '123456' }]) {
    assert.ok((await turnOn(asha, college, proof)).status >= 400, JSON.stringify(proof));
  }
  // A code for one thing is no good for the other.
  await asha.post('/api/me/code', { purpose: 'delete' });
  const other = { code: site.codeFor(email) };
  assert.equal((await turnOn(asha, college, other)).status, 410);
  assert.equal((await asha.post('/api/me/code', { purpose: 'signup' })).status, 400);

  const asked = await asha.post('/api/me/code', { purpose: 'google' });
  assert.equal(asked.body.pending.email, email);
  const right = { code: site.codeFor(email) };
  assert.equal((await asha.del('/api/me', right)).status, 410);
  assert.equal((await turnOn(asha, college, right)).status, 200);
  const { browser } = await comeAs({ email: college });
  assert.equal((await me(browser)).id, (await me(asha)).id);
});

test('whoever puts their address on someone else’s account doesn’t get into it', async () => {
  const kabirs = 'made.up.kabir@mnnit.ac.in';
  const priya = await joinByEmail('left.open@example.com');
  // A minute at her open session is enough for this, and for nothing more.
  assert.equal((await addCollege(priya, kabirs)).status, 200);
  assert.equal((await turnOn(priya, kabirs, { password: 'a guess' })).status, 400);
  assert.equal((await priya.post('/api/me/code', { purpose: 'google' })).status, 400);
  const { browser, place } = await comeAs({ email: kabirs });
  assert.equal(where(place), '/signin?google=badge');
  assert.equal(await me(browser), null);

  // Whatever he leaves behind in her browser, signing in there as always changes nothing.
  await priya.post('/api/auth/signout');
  await comeAs({ email: kabirs }, { browser: priya });
  assert.equal((await signIn(priya, 'left.open@example.com', { google: true })).status, 200);
  assert.equal(await me((await comeAs({ email: kabirs })).browser), null);

  // Nor can he be on the way in while it's added.
  const newcomer = await comeAs({ email: 'made.up.quick@mnnit.ac.in', name: 'Quick' });
  const other = await joinByEmail('other.open@example.com');
  await addCollege(other, 'made.up.quick@mnnit.ac.in');
  const joined = await newcomer.browser.post('/api/auth/google/new', { name: 'Quick' });
  assert.equal(joined.status, 409);
  assert.equal(await me(newcomer.browser), null);
});

test('a new password shuts that way in again', async () => {
  const [email, college] = ['shut@example.com', 'made.up.shut@mnnit.ac.in'];
  const priya = await joinByEmail(email);
  await addCollege(priya, college);
  const opens = async () => Boolean(await me((await comeAs({ email: college })).browser));
  await turnOn(priya, college);
  assert.equal(await opens(), true);
  assert.equal((await priya.post('/api/me/password', { current: password, password })).status, 200);
  assert.equal(await opens(), false);

  await turnOn(priya, college);
  assert.equal(await opens(), true);
  const browser = site.visitor();
  await browser.post('/api/auth/forgot', { email });
  const code = await until(() => site.codeFor(email), 'the code');
  assert.equal((await browser.post('/api/auth/confirm', { code, password })).status, 200);
  assert.equal(await opens(), false);
});

test('a college address from before works the same way, and can be taken off', async () => {
  const [email, college] = ['older@example.com', 'made.up.older@mnnit.ac.in'];
  const user = await joinByEmail(email);
  await User.collection.updateOne({ email }, { $set: { collegeEmail: college } });
  assert.equal(where((await comeAs({ email: college })).place), '/signin?google=badge');
  assert.equal((await turnOn(user, college)).status, 200);
  const inside = (await comeAs({ email: college })).browser;
  assert.equal((await me(inside)).id, user.id);
  // It isn't swapped for another by accident. First it has to go.
  const other = { email: 'made.up.swap@mnnit.ac.in' };
  assert.equal((await user.post('/api/me/college-email', other)).status, 409);

  const off = await user.del('/api/me/college-email');
  assert.equal(off.status, 200);
  assert.equal(await me(inside), null);
  const { verified, collegeEmail, collegeOpens } = off.body.user;
  assert.deepEqual([verified, collegeEmail, collegeOpens], [false, '', false]);
  const stored = await User.findOne({ email }).lean();
  assert.deepEqual(
    [stored.collegeEmail, stored.verifiedAt, stored.googleEmail],
    Array(3).fill(undefined),
  );
  // Now it's free for whoever it really belongs to, and so is the place for the right one.
  assert.equal((await addCollege(await joinByEmail('rightful@example.com'), college)).status, 200);
  assert.equal((await addCollege(user, other.email)).status, 200);
  assert.equal(await me((await comeAs({ email: other.email })).browser), null);
});

test('a cookie planted beforehand shows its planter nothing', async () => {
  const planted = 'a-value-somebody-knows';
  const [hers, his] = [site.visitor(), site.visitor()];
  for (const { jar } of [hers, his]) jar.set('trip', planted);
  google.be({ email: 'next.at.the.lab@example.com', name: 'Asha' });
  // Another tab of hers is still on its way.
  const waiting = google.sayYes(await press(hers, '/sell'));
  await comeAs({ email: 'next.at.the.lab@example.com', name: 'Asha' }, { browser: hers });
  assert.notEqual(hers.jar.get('trip'), planted);
  assert.equal((await his.get('/api/auth/google/new')).body.pending, null);
  assert.equal((await his.post('/api/auth/google/new', { name: 'Me' })).status, 410);

  assert.equal((await hers.get('/api/auth/google/new')).body.pending.name, 'Asha');
  assert.equal(where(await land(hers, waiting)), '/welcome?next=%2Fsell');
  assert.equal((await hers.post('/api/auth/google/new', { name: 'Asha' })).status, 200);
});

test('signing out forgets who was about to join, or about to set a password', async () => {
  const { browser } = await comeAs({ email: 'about.to@example.com', name: 'About To' });
  await browser.post('/api/auth/signout');
  assert.equal((await browser.get('/api/auth/google/new')).body.pending, null);
  assert.equal(await Trip.countDocuments({ email: 'about.to@example.com' }), 0);

  const person = await joinByEmail('halfway.out@example.com');
  await person.post('/api/auth/forgot', { email: 'halfway.out@example.com' });
  assert.ok((await person.get('/api/auth/pending')).body.pending);
  await person.post('/api/auth/signout');
  assert.equal((await person.get('/api/auth/pending')).body.pending, null);
});

test('an address with unusual characters can join too', async () => {
  const email = 'r&d=lab/1@example.com';
  const { browser } = await comeAs({ email, name: 'Lab' });
  const { body } = await browser.get('/api/auth/google/new');
  const answer = await browser.post('/api/auth/google/new', body.pending);
  assert.deepEqual([answer.status, answer.body.user?.email], [200, email]);
});

test('of two college addresses on their way at once, the first one stays', async () => {
  const first = await joinByEmail('two.codes@example.com');
  const second = site.visitor();
  await signIn(second, 'two.codes@example.com');
  const emails = ['made.up.first@mnnit.ac.in', 'made.up.second@mnnit.ac.in'];
  await first.post('/api/me/college-email', { email: emails[0] });
  await second.post('/api/me/college-email', { email: emails[1] });
  const confirm = (browser, email) =>
    browser.post('/api/auth/confirm', { code: site.codeFor(email) });
  assert.equal((await confirm(first, emails[0])).status, 200);
  assert.equal((await confirm(second, emails[1])).status, 409);
  assert.equal((await me(first)).collegeEmail, emails[0]);
});

test('the sign-in address comes first when two accounts share one', async () => {
  const shared = 'made.up.shared@mnnit.ac.in';
  await site.person({ email: 'other@example.com', collegeEmail: shared });
  const owner = await site.person({ email: shared, collegeEmail: 'made.up.owner@mnnit.ac.in' });
  const { browser } = await comeAs({ email: shared });
  assert.equal((await me(browser)).id, owner.id);
});

test('an address Google has not checked is refused', async () => {
  await joinByEmail('unchecked@example.com');
  for (const email of ['unchecked@example.com', 'nobody.yet@example.com']) {
    for (const email_verified of [false, 'false', undefined]) {
      const { browser, place } = await comeAs({ email, email_verified }, { next: '/sell' });
      assert.equal(where(place), '/signin?google=unverified&next=%2Fsell');
      assert.equal(await me(browser), null);
      assert.equal((await browser.get('/api/auth/google/new')).body.pending, null);
    }
  }
});

test('an answer that was not meant for this site, this moment or this browser is refused', async (t) => {
  t.mock.method(console, 'error', () => {});
  const email = 'target@example.com';
  await joinByEmail(email);
  for (const wrong of [
    { iss: 'https://accounts.example' },
    { aud: 'another-site' },
    { exp: Math.floor(Date.now() / 1000) - 60 },
    { nonce: 'from another time' },
    { nonce: undefined },
    { email: undefined },
  ]) {
    const { browser, place } = await comeAs({ email, ...wrong });
    assert.equal(where(place), '/signin?google=failed', JSON.stringify(wrong));
    assert.equal(await me(browser), null);
  }
  assert.equal(console.error.mock.callCount(), 6);
  // Google writes its own name both ways.
  const { browser } = await comeAs({ email, iss: 'accounts.google.com' });
  assert.equal((await me(browser)).email, email);
});

test('the way back works once, in time, and only in the browser that set out', async (t) => {
  t.mock.method(console, 'error', () => {});
  const email = 'once@example.com';
  await joinByEmail(email);
  google.be({ email });
  const failed = '/signin?google=failed';

  const [hers, his] = [site.visitor(), site.visitor()];
  const answer = google.sayYes(await press(hers));
  await press(his);
  assert.equal(where(await land(his, answer)), failed);
  assert.equal(where(await land(site.visitor(), answer)), failed);
  assert.equal(await me(his), null);
  assert.equal(where(await land(hers, answer)), '/welcome?next=%2F');
  assert.equal(where(await land(hers, answer)), failed);
  // Google would take this one, because it's a new code. We don't, because the trip is over.
  const asked = await press(hers);
  assert.equal(where(await land(hers, google.sayYes(asked))), '/welcome?next=%2F');
  assert.equal(where(await land(hers, google.sayYes(asked))), failed);

  const slow = google.sayYes(await press(hers));
  await Trip.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal(where(await land(hers, slow)), failed);

  const made = `${site.url}/api/auth/google/callback`;
  for (const query of ['', '?state=made-up&code=1', '?state=a&state=b&code=1', '?state[$ne]=1']) {
    assert.equal(where(await land(hers, made + query)), failed, query);
  }
});

test('two tabs can be on their way at once', async () => {
  await joinByEmail('tabs@example.com');
  google.be({ email: 'tabs@example.com' });
  const browser = site.visitor();
  const answers = [];
  for (const next of ['/one', '/two']) answers.push(google.sayYes(await press(browser, next)));
  assert.equal(where(await land(browser, answers[0])), '/welcome?next=%2Fone');
  assert.equal(where(await land(browser, answers[1])), '/welcome?next=%2Ftwo');
});

test('with two of them in one browser, people join with the address they were shown', async () => {
  const browser = site.visitor();
  const own = { email: 'two.of.them@example.com', name: 'Asha' };
  await comeAs(own, { browser });
  await comeAs({ email: 'made.up.two@mnnit.ac.in', name: 'Asha' }, { browser });
  const { status, body } = await browser.post('/api/auth/google/new', own);
  assert.deepEqual([status, body.user.email], [200, own.email]);
  assert.equal(await User.countDocuments({ email: 'made.up.two@mnnit.ac.in' }), 0);
});

test('it never leads on to another site', async () => {
  await joinByEmail('stay@example.com');
  for (const next of [
    '//evil.example',
    'https://evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    `/${'a'.repeat(2000)}`,
  ]) {
    const { place } = await comeAs({ email: 'stay@example.com' }, { next });
    assert.equal(where(place), '/welcome?next=%2F', next);
  }
  const browser = site.visitor();
  const twice = await browser.get('/api/auth/google?next=/a&next=//evil.example');
  assert.equal(
    where(await land(browser, google.sayYes(twice.headers.get('location')))),
    '/welcome?next=%2F',
  );
});

test('saying no at Google leads back without a fuss', async () => {
  const browser = site.visitor();
  const place = await land(browser, google.sayNo(await press(browser, '/sell')));
  assert.equal(where(place), '/signin?google=cancelled&next=%2Fsell');
  assert.equal(await me(browser), null);
});

test('with Google away people are told, and the site stays up', async (t) => {
  t.mock.method(console, 'error', () => {});
  google.be({ email: 'away@example.com' });
  const browser = site.visitor();
  const answer = google.sayYes(await press(browser, '/sell'));
  google.fail(true);
  assert.equal(where(await land(browser, answer)), '/signin?google=failed&next=%2Fsell');
  assert.equal((await browser.get('/healthz')).status, 200);
  assert.equal(console.error.mock.callCount(), 1);
});

test('a suspended account stays closed this way too', async () => {
  const person = await site.person({ email: 'closed@example.com', suspended: true });
  const { browser, place } = await comeAs({ email: 'closed@example.com' });
  assert.equal(where(place), '/signin?google=suspended');
  assert.equal(await me(browser), null);
  assert.equal(await Session.countDocuments({ user: person.id }), 1);
});

test('asking to join twice at once makes one account', async () => {
  const { browser } = await comeAs({ email: 'double@example.com', name: 'Double' });
  const answers = await Promise.all(
    Array.from({ length: 4 }, () => browser.post('/api/auth/google/new', { name: 'Double' })),
  );
  assert.ok(answers.some(({ status }) => status === 200));
  assert.ok(answers.every(({ status }) => [200, 410].includes(status)));
  assert.equal(await User.countDocuments({ email: 'double@example.com' }), 1);
});

test('someone who joined by email in the meantime keeps that account', async () => {
  const { browser } = await comeAs({ email: 'meanwhile@example.com', name: 'From Google' });
  const other = await joinByEmail('meanwhile@example.com', 'By Email');
  const { status, body } = await browser.post('/api/auth/google/new', { name: 'From Google' });
  assert.equal(status, 200);
  assert.equal(body.user.id, other.id);
  assert.equal(body.user.name, 'By Email');
});

test('someone without a password sets one through the reset email', async () => {
  const email = 'nopass@example.com';
  const browser = await joinAs({ email, name: 'No Pass' });
  assert.equal((await site.visitor().post('/api/auth/signin', { email, password })).status, 401);
  assert.equal((await browser.post('/api/auth/forgot', { email })).status, 200);
  const code = await until(() => site.codeFor(email), 'the code');
  assert.equal((await browser.post('/api/auth/confirm', { code, password })).status, 200);
  assert.equal((await me(browser)).hasPassword, true);
  assert.equal((await site.visitor().post('/api/auth/signin', { email, password })).status, 200);
});

test('deleting an account without a password takes a code from its inbox', async () => {
  const email = 'leaving@example.com';
  const browser = await joinAs({ email, name: 'Leaving' });
  const { id } = await me(browser);
  await site.listing({ id }, { title: 'Bucket' });
  for (const body of [{}, { password }, { password: '' }, { code: '123456' }]) {
    assert.ok((await browser.del('/api/me', body)).status >= 400, JSON.stringify(body));
  }
  // A code for something else is no proof for this.
  await browser.post('/api/me/college-email', { email: 'made.up.leaving@mnnit.ac.in' });
  const other = site.codeFor('made.up.leaving@mnnit.ac.in');
  assert.equal((await browser.del('/api/me', { code: other })).status, 410);

  const asked = await browser.post('/api/me/code', { purpose: 'delete' });
  assert.equal(asked.status, 200);
  assert.equal(asked.body.pending.email, email);
  const code = site.codeFor(email);
  assert.match(site.mailTo(email).at(-1).text, /delete your account/);
  // And this one is good for nothing else.
  assert.equal((await browser.post('/api/auth/confirm', { code })).status, 410);
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  const refused = await browser.del('/api/me', { code: wrong });
  assert.equal(refused.status, 400);
  assert.match(refused.body.fields.code, /4 tries left/);
  assert.equal((await browser.del('/api/me', { code })).status, 200);
  assert.equal(await User.countDocuments({ email }), 0);
  assert.equal(await Listing.countDocuments({ seller: id }), 0);
  assert.equal(await me(browser), null);
});

test('an account with a password is still deleted with that, and not with a code', async () => {
  const email = 'haspass@example.com';
  const browser = await joinByEmail(email);
  assert.equal((await browser.post('/api/me/code', { purpose: 'delete' })).status, 400);
  assert.equal((await browser.del('/api/me', { code: '123456' })).status, 400);
  assert.equal((await browser.del('/api/me', { password })).status, 200);
});

test('nobody can fill the database by pressing the button', async () => {
  const browser = site.visitor();
  let place = '';
  for (let i = 0; i < 130 && !place.startsWith('/signin'); i += 1) {
    place = (await browser.get('/api/auth/google?next=/sell')).headers.get('location');
  }
  assert.equal(place, '/signin?google=busy&next=%2Fsell');
});
