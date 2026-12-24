import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { DAY, listingForm, pause, photo, startSite, until } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { User } from '../src/models/User.js';
import { Wanted } from '../src/models/Wanted.js';

let site;
let admin;
let asker;
let seller;
before(async () => {
  site = await startSite({ admins: ['admin@example.com'] });
  admin = await site.person({ name: 'Admin', email: 'admin@example.com' });
});
beforeEach(async () => {
  await Wanted.deleteMany({});
  await Listing.deleteMany({});
  asker = await site.person({ name: 'Priya' });
  seller = await site.person({ name: 'Rohan' });
});
after(() => site.stop());

async function want(details = {}, who = asker) {
  const { status, body } = await who.post('/api/wanted', { title: 'Drafter', ...details });
  assert.equal(status, 201, JSON.stringify(body));
  return body.post;
}
async function sell(details = {}, who = seller) {
  const fields = { title: 'Mini drafter', price: 250, category: 'lab', ...details };
  const { status, body } = await who.post('/api/listings', listingForm(fields, [await photo()]));
  assert.equal(status, 201, JSON.stringify(body));
  return body;
}
const board = async (who = site.visitor()) => (await who.get('/api/wanted')).body;
const matches = async (who = asker) =>
  (await who.get('/api/me/wanted')).body.items.flatMap((post) =>
    post.matches.map((item) => item.title),
  );
const mails = () => site.mailTo(asker.email);

test('only the first field is needed, and everyone can read the board', async () => {
  await want({ title: '  A   drafter ' });
  await want({
    title: 'Table fan',
    max: 700,
    note: 'Before the summer.',
    category: 'room',
    spot: 'kngh',
  });
  const { items, total } = await board();
  assert.equal(total, 2);
  const [fan, drafter] = items;
  assert.deepEqual(
    [fan.title, fan.max, fan.note, fan.category, fan.spot, fan.person.name, fan.mine],
    ['Table fan', 700, 'Before the summer.', 'room', 'kngh', 'Priya', false],
  );
  assert.deepEqual([drafter.title, drafter.max, drafter.spot], ['A drafter', null, '']);
  assert.equal(JSON.stringify(items).includes(asker.email), false);
  assert.equal((await board(asker)).items[0].mine, true);
  assert.equal((await site.visitor().post('/api/wanted', { title: 'x' })).status, 401);
});

test('each silly detail gets its own message', async () => {
  const { status, body } = await asker.post('/api/wanted', {
    title: ' ',
    max: -5,
    note: 'x'.repeat(201),
    category: 'cars',
    spot: 'room 12',
  });
  assert.equal(status, 400);
  assert.deepEqual(Object.keys(body.fields).sort(), ['category', 'max', 'note', 'spot', 'title']);
  for (const max of [0, 1.5, '300', 500001]) {
    assert.equal((await asker.post('/api/wanted', { title: 'Fan', max })).status, 400, String(max));
  }
});

test('five open posts each, even when they arrive together', async () => {
  for (let i = 0; i < 4; i += 1) await want({ title: `Thing ${i}` });
  const answers = await Promise.all(
    [1, 2, 3].map((i) => asker.post('/api/wanted', { title: `Rush ${i}` })),
  );
  assert.ok(answers.some(({ status }) => status === 409));
  assert.ok((await Wanted.countDocuments({ person: asker.id })) <= 5);
  const [one] = (await asker.get('/api/me/wanted')).body.items;
  await asker.del(`/api/wanted/${one.id}`);
  assert.equal((await asker.post('/api/wanted', { title: 'Room for one more' })).status, 201);
});

test('the same form sent twice makes one post', async () => {
  const form = { title: 'Drafter', postKey: 'double-tap-0002' };
  const answers = await Promise.all([1, 2, 3].map(() => asker.post('/api/wanted', form)));
  assert.equal(new Set(answers.map(({ body }) => body.post.id)).size, 1);
  // Sent again after a change, it says what it says now.
  const again = await asker.post('/api/wanted', { ...form, max: 250 });
  assert.equal(again.body.post.id, answers[0].body.post.id);
  assert.equal(again.body.post.max, 250);
  assert.equal(await Wanted.countDocuments({ person: asker.id }), 1);
});

test('a long board comes a page at a time, whatever is posted meanwhile', async () => {
  const people = await Promise.all(Array.from({ length: 8 }, () => site.person()));
  for (const who of people) {
    await Wanted.create(Array.from({ length: 5 }, (_, i) => ({ person: who.id, title: `N${i}` })));
  }
  const first = await board();
  assert.equal(first.items.length, 30);
  await want({ title: 'Just now' });
  const { body } = await site.visitor().get(`/api/wanted?after=${first.next}`);
  const ids = [...first.items, ...body.items].map(({ id }) => id);
  assert.equal(new Set(ids).size, 40);
  assert.equal(body.next, null);
});

test('only the person who posted it can change it or take it down', async () => {
  const { id } = await want();
  const path = `/api/wanted/${id}`;
  assert.equal((await seller.patch(path, { title: 'Mine' })).status, 403);
  assert.equal((await seller.del(path)).status, 403);
  assert.equal((await site.visitor().del(path)).status, 401);
  const { body } = await asker.patch(path, { title: 'Mini drafter', max: 300 });
  assert.deepEqual([body.post.title, body.post.max], ['Mini drafter', 300]);
  assert.equal((await asker.del(path)).status, 200);
  assert.equal((await board()).total, 0);
  assert.equal((await asker.patch(path, { title: 'Gone' })).status, 404);
});

test('a new listing that fits shows on the post and is emailed', async () => {
  await want({ title: 'Drafters', max: 300, category: 'lab' });
  await sell({ title: 'Mini drafter', price: 350 });
  await sell({ title: 'Mini drafter', category: 'books' });
  await sell({ title: 'Drawing board' });
  await pause(60);
  assert.deepEqual(await matches(), []);
  assert.equal(mails().length, 0);

  const { listing } = await sell({ title: 'Omega mini drafter', price: 300 });
  const [email] = await until(() => mails().length && mails(), 'an email');
  assert.deepEqual(await matches(), ['Omega mini drafter']);
  assert.match(email.text, /Omega mini drafter/);
  assert.match(email.text, /₹300/);
  assert.match(email.text, new RegExp(`/item/${listing.id}`));
});

test('one email a day at most, however much turns up', async () => {
  await want({ title: 'Drafter' });
  await want({ title: 'Mini drafter' });
  await Promise.all([1, 2, 3].map(() => sell()));
  await until(() => mails().length, 'an email');
  await pause(80);
  assert.equal(mails().length, 1);
  await User.updateOne({ _id: asker.id }, { wantedMailAt: new Date(Date.now() - DAY - 1000) });
  await sell();
  await until(() => mails().length === 2, 'the next day’s email');
});

test('one email that fails neither stops the others nor uses up the day', async (t) => {
  t.mock.method(console, 'error', () => {});
  const others = [await site.person(), await site.person()];
  for (const who of [others[0], asker, others[1]]) await want({}, who);
  site.unreachable.add(asker.email);
  await sell();
  for (const { email } of others) {
    await until(() => site.mailTo(email).length === 1, 'the other emails');
  }
  site.unreachable.delete(asker.email);
  await until(() => console.error.mock.callCount(), 'the failure');
  await sell();
  await until(() => mails().length === 1, 'the email that failed before');
});

test('no email when someone turned them off', async () => {
  await asker.patch('/api/me', { emailAlerts: false });
  await want();
  await sell();
  await pause(80);
  assert.deepEqual(await matches(), ['Mini drafter']);
  assert.equal(mails().length, 0);
});

test('their own things and blocked people never match', async () => {
  await want();
  await sell({}, asker);
  await asker.put(`/api/me/blocked/${seller.id}`);
  await sell();
  const other = await site.person({ name: 'Kabir' });
  await other.put(`/api/me/blocked/${asker.id}`);
  await sell({}, other);
  await pause(80);
  assert.deepEqual(await matches(), []);
  assert.equal(mails().length, 0);
});

test('sold, reserved and hidden things drop out by themselves', async () => {
  await want();
  for (const change of [{ status: 'sold' }, { status: 'reserved' }, { hidden: true }]) {
    await Listing.updateOne({ _id: (await sell()).listing.id }, change);
  }
  assert.deepEqual(await matches(), []);
});

test('a post made only of symbols matches nothing', async () => {
  await want({ title: '???' });
  await sell();
  assert.deepEqual(await matches(), []);
});

test('"I have one" opens one chat, with the person who asked as the buyer', async () => {
  const post = await want({ max: 300 });
  const { listing } = await sell();
  const answer = () => seller.post(`/api/wanted/${post.id}/answer`, { listing: listing.id });
  const answers = await Promise.all([answer(), answer(), answer()]);
  assert.deepEqual([...new Set(answers.map(({ status }) => status))], [200]);
  const [chat, ...others] = new Set(answers.map(({ body }) => body.conversation));
  assert.equal(others.length, 0);
  assert.equal((await answer()).body.conversation, chat);
  assert.equal(await Conversation.countDocuments({ listing: listing.id }), 1);
  assert.equal(await Message.countDocuments({ conversation: chat }), 1);

  const [row] = (await asker.get('/api/conversations')).body.items;
  assert.deepEqual([row.id, row.role, row.other.name, row.unread], [chat, 'buyer', 'Rohan', 1]);
  assert.match(row.last.text, /answered the wanted post “Drafter”/);
});

test('answers that make no sense are refused', async () => {
  const post = await want();
  const path = `/api/wanted/${post.id}/answer`;
  const { listing } = await sell();
  const own = await sell({}, asker);
  const other = await site.person();
  assert.equal((await other.post(path, { listing: listing.id })).status, 403);
  assert.equal((await asker.post(path, { listing: own.listing.id })).status, 400);
  assert.equal((await seller.post(path, { listing: 'nonsense' })).status, 404);
  assert.equal((await site.visitor().post(path, { listing: listing.id })).status, 401);
  await Listing.updateOne({ _id: listing.id }, { status: 'sold' });
  assert.equal((await seller.post(path, { listing: listing.id })).status, 409);
  await Listing.updateOne({ _id: listing.id }, { status: 'available' });
  await asker.put(`/api/me/blocked/${seller.id}`);
  assert.equal((await seller.post(path, { listing: listing.id })).status, 403);
  assert.equal(await Conversation.countDocuments({ listing: listing.id }), 0);
});

test('a listing made for a post opens the chat in one step and sends one email', async () => {
  const post = await want();
  const { listing, conversation } = await sell({ answering: post.id, postKey: 'for-priya' });
  assert.ok(conversation);
  const again = await sell({ answering: post.id, postKey: 'for-priya' });
  assert.deepEqual([again.listing.id, again.conversation], [listing.id, conversation]);
  await until(() => mails().length, 'an email');
  await pause(80);
  assert.equal(mails().length, 1);
  assert.match(mails()[0].text, /Rohan has something for your wanted post/);

  // The post may be gone by the time the form is sent. The listing still goes up.
  await asker.del(`/api/wanted/${post.id}`);
  assert.equal((await sell({ answering: post.id })).conversation, undefined);
});

test('posts can be reported, hidden and shown again', async () => {
  const post = await want({ title: 'Something rude' });
  const { status } = await seller.post(`/api/wanted/${post.id}/report`, { reason: 'rude' });
  assert.equal(status, 201);
  const report = async () =>
    (await admin.get('/api/admin/reports')).body.items.find((item) => item.targetId === post.id);
  assert.deepEqual(
    [(await report()).kind, (await report()).title, (await report()).hidden],
    ['wanted', 'Something rude', false],
  );
  const path = `/api/admin/wanted/${post.id}/hidden`;
  assert.equal((await seller.put(path)).status, 404);
  await admin.put(path);
  assert.equal((await report()).hidden, true);
  assert.equal((await board()).total, 0);
  assert.equal((await asker.get('/api/me/wanted')).body.items[0].hidden, true);
  await admin.del(path);
  assert.equal((await board()).total, 1);
});

test('posts leave the board with a suspended account and go with a deleted one', async () => {
  await want();
  await admin.put(`/api/admin/people/${asker.id}/suspended`);
  assert.equal((await board()).total, 0);
  await admin.del(`/api/admin/people/${asker.id}/suspended`);
  assert.equal((await board()).total, 1);

  await want({ title: 'Kettle' }, seller);
  await User.updateOne({ _id: seller.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  await seller.del('/api/me', { password: 'open sesame' });
  assert.deepEqual(
    (await board()).items.map((item) => item.title),
    ['Drafter'],
  );
});

test('the board arrives with the page', async () => {
  await want({ title: 'Study </script> chair' });
  const { status, body } = await site.visitor().get('/wanted');
  assert.equal(status, 200);
  assert.match(body, /<title>Wanted \| MNNIT Living<\/title>/);
  const first = JSON.parse(body.match(/id="first">(.*?)<\/script>/s)[1]);
  assert.equal(first.wanted.items[0].title, 'Study </script> chair');
});
