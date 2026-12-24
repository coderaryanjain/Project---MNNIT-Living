import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startSite, until } from './helpers.js';
import { alertsPerDay } from '../src/lib/budget.js';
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

test('one inbox gets five codes an hour and twenty a day at most', async () => {
  const email = 'many@example.com';
  const ask = () =>
    site.visitor().post('/api/auth/signup', { name: 'Many', email, password }, at('10.2.0.1'));
  for (let i = 0; i < 5; i += 1) assert.equal((await ask()).status, 200);
  assert.match((await ask()).body.error, /in an hour/);

  await Code.updateMany({ email }, { sentAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
  assert.equal((await ask()).status, 200);
  await Code.updateOne({ email }, { sends: 15 });
  assert.match((await ask()).body.error, /tomorrow/);
  assert.equal(site.mailTo(email).length, 6);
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
    [30, 'post', `${item}/report`],
    [30, 'post', '/api/feedback'],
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
  await Day.updateMany({}, { alerts: alertsPerDay });
  await ask();
  await member('late.joiner@example.com', '10.4.0.1');
  assert.equal(site.mailTo(seller.email).length, 1);

  await Day.updateMany({}, { day: '2026-01-01' });
  await ask();
  await until(() => site.mailTo(seller.email).length === 2, 'the next day’s alert');
});
