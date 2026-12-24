import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startSite, until } from './helpers.js';
import { dayInIndia } from '../../shared/format.js';
import { alertsPerDay, alertsPerPerson } from '../src/lib/budget.js';
import { Code } from '../src/models/Code.js';
import { Day } from '../src/models/Day.js';

// Set up as it runs online, where everyone's address comes in a header from Cloudflare.
let site;
before(async () => {
  site = await startSite({ behindCloudflare: true });
});
after(() => site.stop());

const password = 'kettle and books';
const at = (address) => ({ 'cf-connecting-ip': address });
const times = (count, ask) => Promise.all(Array.from({ length: count }, (_, i) => ask(i)));
const statuses = (answers) => answers.map(({ status }) => status);

async function member(email, network) {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name: 'Priya', email, password }, at(network));
  await browser.post('/api/auth/confirm', { code: site.codeFor(email) }, at(network));
  return browser;
}
const signIn = (email, given, network) =>
  site.visitor().post('/api/auth/signin', { email, password: given }, at(network));

test('nobody can keep a whole network from signing in', async () => {
  await member('hostel@example.com', '10.0.0.1');
  for (let i = 0; i < 7; i += 1) {
    await times(100, () => site.visitor().post('/api/auth/signout', {}, at('10.0.0.1')));
  }
  assert.equal((await signIn('hostel@example.com', password, '10.0.0.1')).status, 200);

  const tries = await times(130, () =>
    site.visitor().post('/api/auth/confirm', { code: '123456' }, at('10.0.0.1')),
  );
  const stopped = tries.find(({ status }) => status === 429);
  assert.ok(stopped, 'a flood of failures is stopped');
  assert.ok(Number(stopped.headers.get('retry-after')) <= 60);
  assert.equal((await signIn('hostel@example.com', password, '10.0.0.2')).status, 200);
});

test('wrong passwords from elsewhere lock nobody out, and guessing from everywhere is stopped', async () => {
  await member('target@example.com', '10.1.0.1');
  const guess = (network) => signIn('target@example.com', 'guess guess', network);
  assert.deepEqual(statuses(await times(10, () => guess('10.1.0.2'))), Array(10).fill(401));
  assert.equal((await guess('10.1.0.2')).status, 429);
  assert.equal((await signIn('target@example.com', password, '10.1.0.1')).status, 200);

  for (const last of [3, 4, 5, 6]) await times(10, () => guess(`10.1.0.${last}`));
  assert.equal((await guess('10.1.0.7')).status, 429);
});

const joinFrom = (email, network) =>
  site.visitor().post('/api/auth/signup', { name: 'Many', email, password }, at(network));

test('from one network an inbox gets five codes an hour and ten a day', async () => {
  const email = 'many@example.com';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await joinFrom(email, '10.2.0.1')).status, 200);
  }
  assert.match((await joinFrom(email, '10.2.0.1')).body.error, /in an hour/);
  // That doesn't keep its owner out.
  assert.equal((await joinFrom(email, '10.2.0.2')).status, 200);

  await Code.updateMany({ email }, { sentAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
  assert.equal((await joinFrom(email, '10.2.0.1')).status, 200);
  await Code.updateOne({ email }, { sends: 5 });
  assert.match((await joinFrom(email, '10.2.0.1')).body.error, /tomorrow/);
  assert.equal(site.mailTo(email).length, 7);
});

test('from everywhere together it gets twenty an hour', async () => {
  const email = 'swamped@example.com';
  for (const last of [3, 4, 5, 6]) {
    await times(5, () => joinFrom(email, `10.2.0.${last}`));
  }
  assert.equal(site.mailTo(email).length, 20);
  assert.match((await joinFrom(email, '10.2.0.7')).body.error, /in an hour/);
});

test('codes that could not be sent do not count', async (t) => {
  t.mock.method(console, 'error', () => {});
  const email = 'mail.was.down@example.com';
  site.unreachable.add(email);
  for (let i = 0; i < 6; i += 1) {
    assert.equal((await joinFrom(email, '10.2.1.1')).status, 502);
  }
  site.unreachable.delete(email);
  assert.equal((await joinFrom(email, '10.2.1.1')).status, 200);
});

test('a flood of requests for codes stops its network for five minutes at most', async () => {
  const forgot = (i, network) =>
    site.visitor().post('/api/auth/forgot', { email: `nobody${i}@example.com` }, at(network));
  await times(120, (i) => forgot(i, '10.2.2.1'));
  const stopped = await forgot(121, '10.2.2.1');
  assert.equal(stopped.status, 429);
  assert.ok(Number(stopped.headers.get('retry-after')) <= 300);
  assert.equal((await forgot(122, '10.2.2.2')).status, 200);
});

test('asking many times at the same moment does not get around that', async () => {
  const burst = { name: 'Burst', email: 'burst@example.com', password };
  await times(12, () => site.visitor().post('/api/auth/signup', burst, at('10.3.0.1')));
  assert.ok(site.mailTo(burst.email).length <= 5);

  const browser = site.visitor();
  const again = { name: 'Again', email: 'again@example.com', password };
  await browser.post('/api/auth/signup', again, at('10.3.0.1'));
  await Code.updateOne({ email: again.email }, { sentAt: new Date(0) });
  const answers = await times(8, () => browser.post('/api/auth/resend', {}, at('10.3.0.1')));
  assert.equal(statuses(answers).filter((status) => status === 200).length, 1);
  assert.equal(site.mailTo(again.email).length, 2);
});

test('someone signed in can send ten codes an hour, whoever they are for', async () => {
  const person = await site.person();
  const ask = (i) => person.post('/api/me/college-email', { email: `made.up.${i}@mnnit.ac.in` });
  assert.deepEqual(statuses(await times(10, ask)), Array(10).fill(200));
  assert.equal((await ask(11)).status, 429);
});

test('everything else that writes has a limit of its own, for each person', async () => {
  const seller = await site.person();
  const listing = await site.listing(seller);
  const item = `/api/listings/${listing.id}`;
  for (const [count, method, path] of [
    [100, 'patch', item],
    [100, 'post', `${item}/status`],
    [60, 'post', `${item}/messages`],
    [10, 'post', `${item}/report`],
    [10, 'post', '/api/feedback'],
    [20, 'post', '/api/me/password'],
  ]) {
    const [busy, calm] = [await site.person(), await site.person()];
    const answers = await times(count, () => busy[method](path, {}));
    assert.ok(
      answers.every(({ status }) => status === 400 || status === 403),
      path,
    );
    assert.equal((await busy[method](path, {})).status, 429, path);
    assert.notEqual((await calm[method](path, {})).status, 429, path);
  }
});

test('alerts stop for the day before they use up the emails that codes need', async () => {
  const [seller, buyer] = [await site.person(), await site.person()];
  const ask = async () => {
    const { id } = await site.listing(seller);
    await buyer.post(`/api/listings/${id}/messages`, { text: 'Hi', clientId: id });
  };
  await ask();
  await until(() => site.mailTo(seller.email).length === 1, 'the alert');
  await Day.updateOne({ day: dayInIndia(), by: '' }, { alerts: alertsPerDay });
  await ask();
  await member('late.joiner@example.com', '10.4.0.1');
  assert.equal(site.mailTo(seller.email).length, 1);

  await Day.deleteMany({});
  await ask();
  await until(() => site.mailTo(seller.email).length === 2, 'the next day’s alert');
});

test('an alert that fails does not count, and nobody can use up everyone else’s', async (t) => {
  t.mock.method(console, 'error', () => {});
  const [seller, noisy, calm] = [await site.person(), await site.person(), await site.person()];
  const used = async () => (await Day.findOne({ day: dayInIndia(), by: '' }))?.alerts ?? 0;
  const ask = async (who) => {
    const { id } = await site.listing(seller);
    await who.post(`/api/listings/${id}/messages`, { text: 'Hi', clientId: id });
  };
  const before = await used();
  site.unreachable.add(seller.email);
  await ask(noisy);
  await until(() => console.error.mock.callCount(), 'the failure');
  await until(async () => (await used()) === before, 'the count to go back');
  site.unreachable.delete(seller.email);

  await Day.updateOne({ day: dayInIndia(), by: noisy.id }, { alerts: alertsPerPerson });
  await ask(noisy);
  await ask(calm);
  await until(() => site.mailTo(seller.email).length, 'the alert');
  assert.equal(site.mailTo(seller.email).length, 1);
  assert.equal(await used(), before + 1);
});
