import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startSite, until } from './helpers.js';
import { Code } from '../src/models/Code.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';

let site;
before(async () => {
  site = await startSite();
});
after(() => site.stop());

const password = 'kettle and books';

async function join(email, name = 'Priya Verma') {
  const browser = site.visitor();
  const started = await browser.post('/api/auth/signup', { name, email, password });
  assert.equal(started.status, 200);
  const done = await browser.post('/api/auth/confirm', { code: site.codeFor(email) });
  assert.equal(done.status, 200);
  return browser;
}

const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

test('a normal address joins without a badge', async () => {
  const browser = site.visitor();
  const started = await browser.post('/api/auth/signup', {
    name: '  Priya   Verma ',
    email: 'Priya@Example.com',
    password,
  });
  assert.equal(started.status, 200);
  assert.equal(started.body.pending.email, 'priya@example.com');
  assert.equal(started.body.pending.purpose, 'signup');
  assert.equal(await User.countDocuments({ email: 'priya@example.com' }), 0);

  const done = await browser.post('/api/auth/confirm', { code: site.codeFor('priya@example.com') });
  assert.equal(done.status, 200);
  assert.equal(done.body.user.name, 'Priya Verma');
  assert.equal(done.body.user.verified, false);

  const me = await browser.get('/api/me');
  assert.equal(me.body.user.email, 'priya@example.com');
  assert.equal(JSON.stringify(me.body).includes('asswordHash'), false);
});

test('a college address joins with the badge', async () => {
  const browser = await join('made.up.rahul@mnnit.ac.in', 'Rahul');
  assert.equal((await browser.get('/api/me')).body.user.verified, true);
});

test('lookalike addresses get no badge', async () => {
  for (const email of ['a@mnnit.ac.in.example.com', 'b@notmnnit.ac.in', 'c@evil-mnnit.ac.in']) {
    const browser = await join(email);
    assert.equal((await browser.get('/api/me')).body.user.verified, false, email);
  }
});

test('joining twice looks the same on the page, and the email explains', async () => {
  await join('twice@example.com');
  const again = await site
    .visitor()
    .post('/api/auth/signup', { name: 'Someone', email: 'twice@example.com', password });
  assert.equal(again.status, 200);
  assert.equal(again.body.pending.purpose, 'signup');
  const latest = site.mailTo('twice@example.com').at(-1);
  assert.match(latest.text, /already have an account/i);
  assert.doesNotMatch(latest.text, /\b\d{6}\b/);
  assert.equal(await User.countDocuments({ email: 'twice@example.com' }), 1);
});

test('bad details get a message for each field', async () => {
  const { status, body } = await site
    .visitor()
    .post('/api/auth/signup', { name: ' ', email: 'nope', password: 'short' });
  assert.equal(status, 400);
  assert.deepEqual(Object.keys(body.fields).sort(), ['email', 'name', 'password']);
  assert.match(body.fields.password, /8/);
});

test('five wrong codes use the code up', async () => {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name: 'Asha', email: 'asha@example.com', password });
  const code = site.codeFor('asha@example.com');
  const first = await browser.post('/api/auth/confirm', { code: wrong(code) });
  assert.equal(first.status, 400);
  assert.match(first.body.fields.code, /4 tries left/);
  for (let i = 0; i < 4; i += 1) await browser.post('/api/auth/confirm', { code: wrong(code) });
  const tooLate = await browser.post('/api/auth/confirm', { code });
  assert.equal(tooLate.status, 429);
  assert.equal(await User.countDocuments({ email: 'asha@example.com' }), 0);
});

test('a code stops working after ten minutes', async () => {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name: 'Late', email: 'late@example.com', password });
  const saved = await Code.findOne({ email: 'late@example.com' });
  const minutes = (saved.expiresAt - saved.sentAt) / 60_000;
  assert.equal(minutes, 10);
  await Code.updateOne({ _id: saved._id }, { expiresAt: new Date(Date.now() - 1000) });
  const done = await browser.post('/api/auth/confirm', { code: site.codeFor('late@example.com') });
  assert.equal(done.status, 410);
  assert.match(done.body.error, /expired/i);
});

test('another code can be sent after a minute, and replaces the first', async () => {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name: 'Wait', email: 'wait@example.com', password });
  const old = site.codeFor('wait@example.com');

  const tooSoon = await browser.post('/api/auth/resend');
  assert.equal(tooSoon.status, 429);
  assert.ok(tooSoon.body.retryIn > 50 && tooSoon.body.retryIn <= 60);

  await Code.updateOne({ email: 'wait@example.com' }, { sentAt: new Date(Date.now() - 61_000) });
  assert.equal((await browser.post('/api/auth/resend')).status, 200);
  const fresh = site.codeFor('wait@example.com');
  if (old !== fresh) {
    assert.equal((await browser.post('/api/auth/confirm', { code: old })).status, 400);
  }
  assert.equal((await browser.post('/api/auth/confirm', { code: fresh })).status, 200);
});

test('a code only works in the browser that asked for it', async () => {
  const mine = site.visitor();
  await mine.post('/api/auth/signup', { name: 'Mine', email: 'mine@example.com', password });
  const code = site.codeFor('mine@example.com');
  assert.equal((await site.visitor().post('/api/auth/confirm', { code })).status, 410);

  const theirs = site.visitor();
  await theirs.post('/api/auth/signup', { name: 'Theirs', email: 'theirs@example.com', password });
  assert.equal((await theirs.post('/api/auth/confirm', { code })).status, 400);
});

test('the code page can be reloaded', async () => {
  const browser = site.visitor();
  assert.equal((await browser.get('/api/auth/pending')).body.pending, null);
  await browser.post('/api/auth/signup', { name: 'Reload', email: 'reload@example.com', password });
  const { pending } = (await browser.get('/api/auth/pending')).body;
  assert.equal(pending.email, 'reload@example.com');
  assert.ok(pending.resendIn > 50);
});

test('unknown email and wrong password give the same answer, and the server stays up', async () => {
  await join('known@example.com');
  const browser = site.visitor();
  const unknown = await browser.post('/api/auth/signin', { email: 'nobody@example.com', password });
  const mismatch = await browser.post('/api/auth/signin', {
    email: 'known@example.com',
    password: 'not this one',
  });
  assert.equal(unknown.status, 401);
  assert.equal(mismatch.status, 401);
  assert.deepEqual(unknown.body, mismatch.body);
  assert.equal((await browser.get('/healthz')).status, 200);
  const right = await browser.post('/api/auth/signin', { email: ' KNOWN@example.com', password });
  assert.equal(right.status, 200);
});

test('odd requests are answered, not crashed on', async () => {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name: 'Odd', email: 'odd@example.com', password });
  const tries = [
    await browser.post('/api/auth/signin', { email: { $gt: '' }, password: { $gt: '' } }),
    await browser.post('/api/auth/signin'),
    await browser.post('/api/auth/confirm', { code: ['123456'] }),
    await browser.get('/api/nothing-here'),
  ];
  assert.deepEqual(
    tries.map((answer) => answer.status),
    [400, 400, 400, 404],
  );
  for (const answer of tries) assert.equal(typeof answer.body.error, 'string');
});

test('resetting a password signs out every other device', async () => {
  const phone = await join('reset@example.com');
  const laptop = site.visitor();
  assert.equal(
    (await laptop.post('/api/auth/signin', { email: 'reset@example.com', password })).status,
    200,
  );

  const library = site.visitor();
  await library.post('/api/auth/forgot', { email: 'reset@example.com' });
  const code = site.codeFor('reset@example.com');
  const short = await library.post('/api/auth/confirm', { code, password: 'short' });
  assert.equal(short.status, 400);
  const done = await library.post('/api/auth/confirm', { code, password: 'a brand new one' });
  assert.equal(done.status, 200);

  assert.equal((await library.get('/api/me')).body.user.email, 'reset@example.com');
  assert.equal((await phone.get('/api/me')).body.user, null);
  assert.equal((await laptop.get('/api/me')).body.user, null);
  const old = await laptop.post('/api/auth/signin', { email: 'reset@example.com', password });
  assert.equal(old.status, 401);
});

test('resetting it while signed in ends every other session, but not for a moment this one', async () => {
  const email = 'reset.here@example.com';
  const browser = await join(email);
  const elsewhere = site.visitor();
  await elsewhere.post('/api/auth/signin', { email, password });
  const [here, there] = [await site.tab(browser), await site.tab(elsewhere)];
  await browser.post('/api/auth/forgot', { email });
  const code = await until(() => site.codeFor(email), 'the code');
  const answer = await browser.post('/api/auth/confirm', { code, password: 'another good one' });
  assert.equal(answer.status, 200);
  await until(() => there.socket.disconnected, 'the other browser to be cut off');
  // A page that hears its session has ended loads itself again, in the middle of everything.
  assert.equal(here.socket.connected, true);
  assert.equal((await browser.get('/api/me')).body.user.email, email);
  assert.equal((await elsewhere.get('/api/me')).body.user, null);
});

test('a name has to be something people can see', async () => {
  for (const name of ['\u200b\u200b', '\u200d', '\u3164', '\u2800 \u00ad', '\ufe0f', '\u034f']) {
    const answer = await site.visitor().post('/api/auth/signup', {
      name,
      email: 'unseen@example.com',
      password,
    });
    assert.equal(answer.status, 400, JSON.stringify(name));
    assert.ok(answer.body.fields.name);
  }
  // Hindi needs these characters inside words, so there they stay.
  const browser = await join('hindi@example.com', 'क्\u200dष');
  assert.equal((await browser.get('/api/me')).body.user.name, 'क्\u200dष');
});

test('asking to reset an unknown address looks the same and sends nothing', async () => {
  const answer = await site.visitor().post('/api/auth/forgot', { email: 'ghost@example.com' });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.pending.purpose, 'reset');
  assert.equal(site.mailTo('ghost@example.com').length, 0);
});

test('a college address can be added later, once', async () => {
  const browser = await join('later@example.com');
  const outside = await browser.post('/api/me/college-email', { email: 'later@example.org' });
  assert.equal(outside.status, 400);

  await browser.post('/api/me/college-email', { email: 'made.up.later@mnnit.ac.in' });
  const done = await browser.post('/api/auth/confirm', {
    code: site.codeFor('made.up.later@mnnit.ac.in'),
  });
  assert.equal(done.body.user.verified, true);
  assert.equal(done.body.user.email, 'later@example.com');

  // Whoever has that inbox and tries to join hears of the account, but not all of its address.
  await site.visitor().post('/api/auth/signup', {
    name: 'Someone',
    email: 'made.up.later@mnnit.ac.in',
    password,
  });
  const { text } = site.mailTo('made.up.later@mnnit.ac.in').at(-1);
  assert.match(text, /Sign in with l…r@example\.com/);
  assert.doesNotMatch(text, /later@example\.com/);

  const other = await join('other@example.com');
  const taken = await other.post('/api/me/college-email', { email: 'made.up.later@mnnit.ac.in' });
  assert.equal(taken.status, 400);
  assert.match(taken.body.fields.email, /another account/i);
});

test('the sign-in address can be changed and the badge stays', async () => {
  const browser = await join('made.up.final.year@mnnit.ac.in');
  const guess = await browser.post('/api/me/email', {
    email: 'home@example.com',
    password: 'wrong wrong',
  });
  assert.equal(guess.status, 400);
  await browser.post('/api/me/email', { email: 'home@example.com', password });
  const done = await browser.post('/api/auth/confirm', { code: site.codeFor('home@example.com') });
  assert.equal(done.body.user.email, 'home@example.com');
  assert.equal(done.body.user.verified, true);
  assert.match(site.mailTo('made.up.final.year@mnnit.ac.in').at(-1).text, /home@example\.com/);
  const back = await site
    .visitor()
    .post('/api/auth/signin', { email: 'home@example.com', password });
  assert.equal(back.status, 200);
});

test('a college address confirmed for signing in brings the badge as well', async () => {
  const browser = await join('plain@example.com');
  await browser.post('/api/me/email', { email: 'made.up.badge@mnnit.ac.in', password });
  const code = site.codeFor('made.up.badge@mnnit.ac.in');
  const done = await browser.post('/api/auth/confirm', { code });
  assert.equal(done.body.user.verified, true);
});

test('changing the password needs the old one and signs out other devices', async () => {
  const phone = await join('change@example.com');
  const laptop = site.visitor();
  await laptop.post('/api/auth/signin', { email: 'change@example.com', password });
  const guess = await laptop.post('/api/me/password', {
    current: 'nope nope nope',
    password: 'something else',
  });
  assert.equal(guess.status, 400);
  const done = await laptop.post('/api/me/password', {
    current: password,
    password: 'something else',
  });
  assert.equal(done.status, 200);
  assert.ok((await laptop.get('/api/me')).body.user);
  assert.equal((await phone.get('/api/me')).body.user, null);
});

test('signing out ends the session on the server too', async () => {
  const browser = await join('bye@example.com');
  const token = browser.jar.get('sid');
  await browser.post('/api/auth/signout');
  browser.jar.set('sid', token);
  assert.equal((await browser.get('/api/me')).body.user, null);
});

test('session tokens and codes are never stored as they are', async () => {
  const browser = await join('stored@example.com');
  const everything = JSON.stringify([
    await Session.find().lean(),
    await Code.find().lean(),
    await User.find().lean(),
  ]);
  assert.equal(everything.includes(browser.jar.get('sid')), false);
  assert.equal(everything.includes(`"${site.codeFor('stored@example.com')}"`), false);
  assert.equal(everything.includes(password), false);
});

test('without its keys there is no trace of joining with Google', async () => {
  const browser = site.visitor();
  assert.equal((await browser.get('/api/me')).body.google, false);
  for (const path of ['', '/callback', '/new']) {
    assert.equal((await browser.get(`/api/auth/google${path}`)).status, 404, path);
  }
});

test('the session cookie is locked down', async () => {
  const browser = site.visitor();
  await join('cookie@example.com');
  const answer = await browser.post('/api/auth/signin', { email: 'cookie@example.com', password });
  const cookie = answer.headers.getSetCookie().find((line) => line.startsWith('sid='));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
});

test('writes from other sites are refused', async () => {
  const browser = await join('origin@example.com');
  for (const origin of ['https://evil.example', 'null']) {
    const answer = await browser.patch('/api/me', { name: 'Hacked' }, { origin });
    assert.equal(answer.status, 403);
  }
  assert.equal((await browser.get('/api/me')).body.user.name, 'Priya Verma');
});

test('a whole hostel on one address can sign in, but one account cannot be guessed', async () => {
  const people = await Promise.all(
    Array.from({ length: 60 }, (_, i) => join(`hostel${i}@example.com`)),
  );
  assert.equal(people.length, 60);
  const answers = await Promise.all(
    people.map((_, i) =>
      site.visitor().post('/api/auth/signin', { email: `hostel${i}@example.com`, password }),
    ),
  );
  assert.ok(answers.every((answer) => answer.status === 200));

  const guesser = site.visitor();
  const guess = () =>
    guesser.post('/api/auth/signin', { email: 'hostel1@example.com', password: 'guess guess' });
  for (let i = 0; i < 10; i += 1) assert.equal((await guess()).status, 401);
  assert.equal((await guess()).status, 429);
  const neighbour = await site
    .visitor()
    .post('/api/auth/signin', { email: 'hostel2@example.com', password });
  assert.equal(neighbour.status, 200);
});

test('profile details can be changed and nonsense is refused', async () => {
  const browser = await join('profile@example.com');
  const saved = await browser.patch('/api/me', {
    name: 'Priya V',
    course: 'B.Tech CSE',
    year: 2027,
    spot: 'kngh',
    emailAlerts: false,
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(
    ['name', 'course', 'year', 'spot', 'emailAlerts'].map((key) => saved.body.user[key]),
    ['Priya V', 'B.Tech CSE', 2027, 'kngh', false],
  );
  const bad = await browser.patch('/api/me', { spot: 'mars', year: 1890 });
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ['spot', 'year']);
  await browser.patch('/api/me', { suspended: true, email: 'x@y.example', collegeEmail: 'a@b.c' });
  const after = await User.findOne({ email: 'profile@example.com' });
  assert.equal(after.collegeEmail, undefined);
  assert.equal(after.suspended, false);
});

test('a usual spot that can’t be picked any more counts as none', async () => {
  const browser = await site.person({ spot: 'library' });
  assert.equal((await browser.get('/api/me')).body.user.spot, '');
});

test('a session ends after 30 days without a visit, and each visit extends it', async () => {
  const browser = await join('visits@example.com');
  const user = (await User.findOne({ email: 'visits@example.com' }))._id;
  const day = 24 * 60 * 60 * 1000;
  await Session.updateOne({ user }, { expiresAt: new Date(Date.now() + 5 * day) });
  assert.ok((await browser.get('/api/me')).body.user);
  assert.ok((await Session.findOne({ user })).expiresAt - Date.now() > 29 * day);
  await Session.updateOne({ user }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await browser.get('/api/me')).body.user, null);
});
