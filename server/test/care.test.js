import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import { listingForm, photo, startSite, until } from './helpers.js';
import { Code } from '../src/models/Code.js';
import { Conversation } from '../src/models/Conversation.js';
import { Day } from '../src/models/Day.js';
import { Feedback } from '../src/models/Feedback.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { Report } from '../src/models/Report.js';
import { Save } from '../src/models/Save.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';
import { Wanted } from '../src/models/Wanted.js';

const inboxOfTheOwner = 'owner-inbox@example.org';
let site;
let admin;
let seller;
let buyer;
let listing;
before(async () => {
  site = await startSite({ feedbackEmail: inboxOfTheOwner, admins: ['admin@example.com'] });
  admin = await site.person({ name: 'Admin', email: 'admin@example.com' });
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan' });
  buyer = await site.person({ name: 'Priya' });
  listing = await site.listing(seller, { title: 'Hero Sprint cycle' });
});
after(() => site.stop());

const report = (who, path, details = {}) =>
  who.post(`${path}/report`, { reason: 'scam', details: 'Asked me to pay first.', ...details });
const openReports = async () => (await admin.get('/api/admin/reports')).body.items;
const write = (who, path, text) => who.post(`${path}/messages`, { text, clientId: text });
const firstChat = async (who) =>
  `/api/conversations/${(await who.get('/api/conversations')).body.items[0].id}`;

test('a report is stored, emailed, and only admins can read it', async () => {
  const answer = await report(buyer, `/api/listings/${listing.id}`);
  assert.equal(answer.status, 201);
  const [first] = await openReports();
  assert.equal(first.kind, 'listing');
  assert.equal(first.title, 'Hero Sprint cycle');
  assert.equal(first.details, 'Asked me to pay first.');
  assert.equal(first.about.name, 'Rohan');
  assert.equal(first.reporter.name, 'Priya');
  const email = await until(() => site.mailTo(inboxOfTheOwner).at(-1), 'a report email');
  assert.match(email.text, /Hero Sprint cycle/);
  assert.match(email.text, /Asked me to pay first/);

  assert.equal((await buyer.get('/api/admin/reports')).status, 404);
  assert.equal((await site.visitor().get('/api/admin/reports')).status, 404);
  assert.equal((await site.visitor().post(`/api/listings/${listing.id}/report`, {})).status, 401);
});

test('reporting twice counts once, and nonsense reasons are refused', async () => {
  const path = `/api/people/${seller.id}`;
  await report(buyer, path);
  const again = await report(buyer, path, { details: 'Again.' });
  assert.equal(again.status, 201);
  assert.equal(await Report.countDocuments({ target: seller.id }), 1);
  assert.equal((await report(buyer, path, { reason: 'boring' })).status, 400);
  assert.equal((await report(seller, path)).status, 400);
});

test('an admin can hide a listing, show it again and close the report', async () => {
  await report(buyer, `/api/listings/${listing.id}`);
  const path = `/api/admin/listings/${listing.id}/hidden`;
  assert.equal((await buyer.put(path)).status, 404);
  await admin.put(path);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 404);
  assert.equal((await admin.get(`/api/listings/${listing.id}`)).status, 200);
  const [entry] = (await openReports()).filter((item) => item.targetId === listing.id);
  assert.equal(entry.hidden, true);
  await admin.del(path);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 200);

  await admin.post(`/api/admin/reports/${entry.id}/close`);
  assert.equal((await openReports()).filter((item) => item.id === entry.id).length, 0);
});

test('what was hidden or suspended can still be undone once the report is closed', async () => {
  const post = await Wanted.create({ person: buyer.id, title: 'A rude thing' });
  await report(buyer, `/api/listings/${listing.id}`);
  const paths = {
    listing: `/api/admin/listings/${listing.id}/hidden`,
    wanted: `/api/admin/wanted/${post.id}/hidden`,
    person: `/api/admin/people/${seller.id}/suspended`,
  };
  for (const path of Object.values(paths)) await admin.put(path);
  for (const { id } of await openReports()) await admin.post(`/api/admin/reports/${id}/close`);

  const off = async () => (await admin.get('/api/admin/reports')).body.off;
  assert.deepEqual(
    (await off()).map(({ kind, id, title }) => [kind, id, title]),
    [
      ['listing', listing.id, 'Hero Sprint cycle'],
      ['wanted', post.id, 'A rude thing'],
      ['person', seller.id, 'Rohan'],
    ],
  );
  for (const path of Object.values(paths)) await admin.del(path);
  assert.deepEqual(await off(), []);
});

test('suspending takes effect at once and can be lifted', async () => {
  await User.updateOne({ _id: seller.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  const tab = await site.tab(seller);
  const path = `/api/admin/people/${seller.id}/suspended`;
  assert.equal((await admin.put(path)).status, 200);

  assert.equal((await seller.get('/api/me')).body.user, null);
  await until(() => !tab.socket.connected, 'the tab to be cut off');
  const signIn = () =>
    site.visitor().post('/api/auth/signin', { email: seller.email, password: 'open sesame' });
  const refused = await signIn();
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /suspended/i);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 404);
  assert.equal((await buyer.get(`/api/people/${seller.id}`)).status, 404);

  await admin.del(path);
  assert.equal((await signIn()).status, 200);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 200);
  const self = await admin.put(`/api/admin/people/${admin.id}/suspended`);
  assert.equal(self.status, 400);
});

test('feedback is stored and emailed, and the address it goes to is never shown', async () => {
  const visitor = site.visitor();
  const answers = [
    await visitor.post('/api/feedback', { message: 'Love the tags.', email: 'fan@example.com' }),
    await buyer.post('/api/feedback', { message: 'Add a map.' }),
    await visitor.post('/api/feedback', { message: ' ' }),
    await visitor.get('/api/me'),
    await buyer.get('/api/me'),
    await buyer.get(`/api/listings/${listing.id}`),
  ];
  assert.deepEqual(
    answers.slice(0, 3).map((answer) => answer.status),
    [201, 201, 400],
  );
  for (const answer of answers) {
    assert.equal(JSON.stringify(answer.body).includes(inboxOfTheOwner), false);
    assert.equal(JSON.stringify([...answer.headers]).includes(inboxOfTheOwner), false);
  }
  const [first, second] = await Feedback.find().sort({ _id: 1 });
  assert.equal(first.email, 'fan@example.com');
  assert.equal(second.email, buyer.email);
  await until(() =>
    site.mailTo(inboxOfTheOwner).some((email) => email.text.includes('Add a map.')),
  );
});

test('nothing being sent while its account closes or is suspended is left behind', async () => {
  const passwordHash = await bcrypt.hash('open sesame', 4);
  const picture = await photo(1600, 2000);
  for (const [how, stop] of [
    ['deleted', (who) => who.del('/api/me', { password: 'open sesame' })],
    ['suspended', (who) => admin.put(`/api/admin/people/${who.id}/suspended`)],
  ]) {
    for (let i = 0; i < 6; i += 1) {
      const who = await site.person({ passwordHash });
      await Promise.all([
        who.post('/api/listings', listingForm({ title: 'Late' }, [picture, picture])),
        who.post('/api/wanted', { title: 'Late' }),
        new Promise((resolve) => setTimeout(resolve, i * 15)).then(() => stop(who)),
      ]);
      const theirs = { hidden: false, paused: false };
      assert.equal(await Listing.countDocuments({ seller: who.id, ...theirs }), 0, how);
      assert.equal(await Wanted.countDocuments({ person: who.id, ...theirs }), 0, how);
    }
  }
});

test('something whose owner is gone is simply not there', async () => {
  const nobody = { id: '6b2c4a883b50eedbc8edbbf1' };
  const orphan = await site.listing(nobody);
  const post = await Wanted.create({ person: nobody.id, title: 'Nobody needs this' });
  for (const [who, status] of [
    [admin, 404],
    [buyer, 404],
    [site.visitor(), 404],
  ]) {
    assert.equal((await who.get(`/api/listings/${orphan.id}`)).status, status);
    assert.equal((await who.get(`/api/wanted/${post.id}`)).status, status);
    const board = await who.get('/api/wanted');
    assert.equal(board.status, 200);
    assert.equal(
      board.body.items.some(({ id }) => id === post.id),
      false,
    );
  }
  await orphan.deleteOne();
  await post.deleteOne();
});

test('deleting an account removes everything of theirs and leaves the chats readable', async () => {
  await User.updateOne({ _id: seller.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  const posted = await seller.post(
    '/api/listings',
    listingForm({ title: 'Guitar' }, [await photo()]),
  );
  const guitar = posted.body.listing;
  await buyer.put(`/api/listings/${guitar.id}/save`);
  await seller.put(`/api/listings/${(await site.listing(buyer)).id}/save`);
  await write(buyer, `/api/listings/${guitar.id}`, 'Is it in tune?');
  await report(seller, `/api/people/${buyer.id}`);
  await report(buyer, `/api/people/${seller.id}`);
  // A college address they never confirmed, and how many emails there were about them.
  await seller.post('/api/me/college-email', { email: 'made.up.never@mnnit.ac.in' });
  await write(seller, await firstChat(seller), 'Come and hear it');
  await until(() => Day.exists({ by: seller.id }), 'an alert to be counted');

  assert.equal((await seller.del('/api/me', { password: 'wrong wrong' })).status, 400);
  assert.equal((await seller.del('/api/me', { password: 'open sesame' })).status, 200);

  assert.equal((await seller.get('/api/me')).body.user, null);
  assert.equal(await User.countDocuments({ _id: seller.id }), 0);
  assert.equal(await Session.countDocuments({ user: seller.id }), 0);
  assert.equal(await Listing.countDocuments({ seller: seller.id }), 0);
  assert.equal(await Save.countDocuments({ user: seller.id }), 0);
  assert.equal(await Save.countDocuments({ listing: guitar.id }), 0);
  assert.equal(await Code.countDocuments({ user: seller.id }), 0);
  assert.equal(await Day.countDocuments({ by: seller.id }), 0);
  const files = await readdir(site.photoDir);
  assert.equal(files.filter((file) => file.startsWith(guitar.photos[0].key)).length, 0);
  assert.equal(await Report.countDocuments({ target: seller.id }), 0);
  assert.equal((await Report.findOne({ target: buyer.id })).reporter, null);

  const [chat] = (await buyer.get('/api/conversations')).body.items;
  assert.equal(chat.other.name, 'Deleted account');
  assert.equal(chat.closed, 'deleted');
  const { messages } = (await buyer.get(`/api/conversations/${chat.id}`)).body;
  assert.deepEqual(
    messages.map(({ text }) => text),
    ['Is it in tune?', 'Come and hear it'],
  );
  const reply = await write(buyer, `/api/conversations/${chat.id}`, 'Hello?');
  assert.equal(reply.status, 403);

  await User.updateOne({ _id: buyer.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  await buyer.del('/api/me', { password: 'open sesame' });
  assert.equal(await Conversation.countDocuments({ _id: chat.id }), 0);
  assert.equal(await Message.countDocuments({ conversation: chat.id }), 0);
});

test('people in a chat hear at once when its listing changes', async () => {
  const { body } = await write(buyer, `/api/listings/${listing.id}`, 'Hi there');
  const tab = await site.tab(buyer);
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'reserved' });
  assert.equal((await tab.hears('changed')).id, body.conversation);
});
