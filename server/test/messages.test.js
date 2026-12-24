import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, startSite, until } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { User } from '../src/models/User.js';

let site;
let seller;
let buyer;
let outsider;
let listing;
before(async () => {
  site = await startSite();
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan' });
  buyer = await site.person({ name: 'Priya' });
  outsider = await site.person({ name: 'Kabir' });
  listing = await site.listing(seller, { title: 'Hero Sprint cycle', price: 2800 });
});
after(() => site.stop());

let sent = 0;
const words = (text) => ({ text, clientId: `message-${(sent += 1)}` });
const first = async (text = 'Is this still available?') => {
  const answer = await buyer.post(`/api/listings/${listing.id}/messages`, words(text));
  assert.equal(answer.status, 201, JSON.stringify(answer.body));
  return answer.body.conversation;
};
const inbox = async (person) => (await person.get('/api/conversations')).body.items;
const open = async (person, id) => (await person.get(`/api/conversations/${id}`)).body;

test('the first message opens one chat per buyer and item', async () => {
  const chat = await first();
  assert.equal(await first('I can come by today.'), chat);
  const [mine] = await inbox(buyer);
  const [theirs] = await inbox(seller);
  assert.equal(mine.id, chat);
  assert.equal(mine.role, 'buyer');
  assert.equal(mine.other.name, 'Rohan');
  assert.equal(theirs.role, 'seller');
  assert.equal(theirs.other.name, 'Priya');
  assert.equal(theirs.listing.title, 'Hero Sprint cycle');
  assert.equal(theirs.last.text, 'I can come by today.');
  assert.equal(theirs.unread, 2);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).body.listing.conversation, chat);

  const other = await site.listing(seller, { title: 'Pump' });
  const second = await buyer.post(`/api/listings/${other.id}/messages`, words('And this?'));
  assert.notEqual(second.body.conversation, chat);
});

test('two first messages at the same moment still make one chat', async () => {
  const answers = await Promise.all(
    ['Hi', 'Is it there?', 'Hello'].map((text) =>
      buyer.post(`/api/listings/${listing.id}/messages`, words(text)),
    ),
  );
  assert.equal(new Set(answers.map((answer) => answer.body.conversation)).size, 1);
  assert.equal(await Conversation.countDocuments({ listing: listing.id }), 1);
});

test('messages reach both people live, in every tab they have open', async () => {
  const tabs = [await site.tab(seller), await site.tab(seller), await site.tab(buyer)];
  const chat = await first('Is this still available?');
  for (const tab of tabs) {
    const event = await tab.hears('message');
    assert.equal(event.conversation, chat);
    assert.equal(event.message.text, 'Is this still available?');
    assert.equal(event.message.from, buyer.id);
  }
  assert.equal(tabs[0].heard[0].unread, 1);
  assert.equal(tabs[2].heard[0].unread, 0);

  await seller.post(`/api/conversations/${chat}/messages`, words('Yes, come to Tilak.'));
  await until(() => tabs[2].heard.some((item) => item.message?.text === 'Yes, come to Tilak.'));
});

test('a third person can neither read, send nor hear anything', async () => {
  const tab = await site.tab(outsider);
  const chat = await first();
  const path = `/api/conversations/${chat}`;
  for (const [who, status] of [
    [outsider, 404],
    [site.visitor(), 401],
  ]) {
    assert.equal((await who.get(path)).status, status);
    assert.equal((await who.get(`${path}/messages`)).status, status);
    assert.equal((await who.post(`${path}/messages`, words('Hello?'))).status, status);
    assert.equal((await who.post(`${path}/read`)).status, status);
  }
  assert.equal((await inbox(outsider)).length, 0);
  const theirs = [await site.tab(seller), await site.tab(buyer)];
  // Each from a tab of its own, because one tab can only say it's typing once a second.
  for (const said of [{ id: chat }, { id: { $ne: null } }, undefined]) {
    (await site.tab(outsider)).socket.emit('typing', said);
  }
  await pause(80);
  assert.deepEqual(tab.heard, []);
  for (const { heard } of theirs) assert.deepEqual(heard, []);
  assert.equal(await Message.countDocuments({ conversation: chat }), 1);
});

test('unread goes up, reading clears it everywhere and the sender sees that', async () => {
  const chat = await first('One');
  await first('Two');
  const mine = await site.tab(buyer);
  const [phone, laptop] = [await site.tab(seller), await site.tab(seller)];
  assert.equal((await seller.get('/api/me')).body.unread, 1);
  assert.equal((await open(buyer, chat)).conversation.seenAt, null);

  await seller.post(`/api/conversations/${chat}/read`);
  const seen = await mine.hears('read');
  assert.equal(seen.id, chat);
  assert.ok(Date.parse(seen.seenAt));
  for (const tab of [phone, laptop]) {
    assert.deepEqual(await tab.hears('cleared'), { event: 'cleared', id: chat, unread: 0 });
  }
  assert.equal((await seller.get('/api/me')).body.unread, 0);
  assert.equal((await inbox(seller))[0].unread, 0);
  assert.ok((await open(buyer, chat)).conversation.seenAt);
});

test('a message sent again after a dropped connection is stored once', async () => {
  const chat = await first();
  const message = words('Can you do 2,500?');
  const path = `/api/conversations/${chat}/messages`;
  const answers = await Promise.all([buyer.post(path, message), buyer.post(path, message)]);
  const later = await buyer.post(path, message);
  const ids = [...answers, later].map((answer) => answer.body.message.id);
  assert.equal(new Set(ids).size, 1);
  assert.equal(await Message.countDocuments({ conversation: chat }), 2);
  assert.equal((await inbox(seller))[0].unread, 2);
});

test('a message sent again much later changes nothing', async () => {
  const chat = await first();
  const late = words('Can you do 2,500?');
  const path = `/api/conversations/${chat}/messages`;
  await buyer.post(path, late);
  for (let i = 0; i < 22; i += 1) await seller.post(path, words(`Line ${i}`));
  assert.equal((await buyer.post(path, late)).status, 201);
  const [mine] = await inbox(buyer);
  assert.deepEqual([mine.unread, mine.last.text], [22, 'Line 21']);
  assert.equal((await inbox(seller))[0].unread, 0);
});

test('history comes back in order, a page at a time', async () => {
  const chat = await first('0');
  for (let i = 1; i < 65; i += 1) {
    await Message.create({
      conversation: chat,
      from: i % 2 ? seller.id : buyer.id,
      text: String(i),
      clientId: `old-${i}`,
    });
  }
  const now = await open(buyer, chat);
  assert.equal(now.messages.length, 40);
  assert.equal(now.messages.at(-1).text, '64');
  assert.equal(now.earlier, true);
  const before = await buyer.get(
    `/api/conversations/${chat}/messages?before=${now.messages[0].id}`,
  );
  assert.deepEqual(
    [...before.body.messages, ...now.messages].map((message) => Number(message.text)),
    Array.from({ length: 65 }, (_, i) => i),
  );
  assert.equal(before.body.earlier, false);
  assert.equal((await buyer.get(`/api/conversations/${chat}/messages?before=junk`)).status, 404);
});

test('someone who is away gets one email until they read the chat', async () => {
  const chat = await first('Is this still available?');
  await until(() => site.mailTo(seller.email).length === 1, 'an email');
  const [email] = site.mailTo(seller.email);
  assert.match(email.subject, /Priya/);
  assert.match(email.text, /Hero Sprint cycle/);
  assert.match(email.text, new RegExp(`/inbox/${chat}`));
  assert.equal(email.text.includes(buyer.email), false);

  await first('Hello?');
  await pause(60);
  assert.equal(site.mailTo(seller.email).length, 1);
  await seller.post(`/api/conversations/${chat}/read`);
  await first('One more thing');
  await until(() => site.mailTo(seller.email).length === 2, 'a second email');
});

test('an email that could not be sent is tried again with the next message', async (t) => {
  t.mock.method(console, 'error', () => {});
  site.unreachable.add(seller.email);
  await first('Is this still available?');
  await until(() => console.error.mock.callCount(), 'the failure');
  site.unreachable.delete(seller.email);
  await first('Hello?');
  await until(() => site.mailTo(seller.email).length === 1, 'the email');
});

test('marking it as sold does not mean its seller has read the chat', async () => {
  const chat = await first('Can I come by at six?');
  const status = { status: 'sold', buyer: buyer.id };
  assert.equal((await seller.post(`/api/listings/${listing.id}/status`, status)).status, 200);
  assert.equal((await seller.get('/api/me')).body.unread, 1);
  assert.equal((await open(buyer, chat)).conversation.seenAt, null);
});

test('a message whose chat never heard of it is put right when it is sent again', async (t) => {
  const message = words('Is this still available?');
  const path = `/api/listings/${listing.id}/messages`;
  // As if the server had stopped between storing the message and telling the chat about it.
  t.mock.method(console, 'error', () => {});
  const update = Conversation.findOneAndUpdate.bind(Conversation);
  const stop = t.mock.method(Conversation, 'findOneAndUpdate', (where, change, options) => {
    if (change.last) throw new Error('Stopped, as the test asked');
    return update(where, change, options);
  });
  assert.equal((await buyer.post(path, message)).status, 500);
  stop.mock.restore();
  assert.equal(await Message.countDocuments({ clientId: message.clientId }), 1);
  assert.equal((await inbox(seller)).length, 0);
  assert.equal((await buyer.post(path, message)).status, 201);
  const [row] = await inbox(seller);
  assert.equal(row.last.text, 'Is this still available?');
  assert.equal(row.unread, 1);
  await buyer.post(path, message);
  assert.equal((await inbox(seller))[0].unread, 1);
});

test('no email to people who are on the site or turned it off, and none to samples', async () => {
  await site.tab(seller);
  await first();
  const quiet = await site.person({ emailAlerts: false });
  const pretend = await site.person({ sample: true });
  for (const person of [quiet, pretend]) {
    const thing = await site.listing(person);
    await buyer.post(`/api/listings/${thing.id}/messages`, words('Hi'));
  }
  await pause(80);
  for (const person of [seller, quiet, pretend]) assert.equal(site.mailTo(person.email).length, 0);
});

test('blocking stops messages both ways until it is lifted', async () => {
  const chat = await first();
  const path = `/api/conversations/${chat}`;
  await seller.put(`/api/me/blocked/${buyer.id}`);
  const tab = await site.tab(seller);

  assert.equal((await buyer.post(`${path}/messages`, words('Hey'))).status, 403);
  assert.equal((await seller.post(`${path}/messages`, words('Hey'))).status, 403);
  const other = await site.listing(seller);
  assert.equal((await buyer.post(`/api/listings/${other.id}/messages`, words('Hey'))).status, 403);
  const buyersTab = await site.tab(buyer);
  buyersTab.socket.emit('typing', { id: chat });
  await pause(80);
  assert.equal(tab.heard.filter((item) => item.event !== 'changed').length, 0);

  assert.equal((await open(seller, chat)).conversation.closed, 'you-blocked');
  assert.equal((await open(buyer, chat)).conversation.closed, 'blocked');
  assert.deepEqual(
    (await seller.get('/api/me/blocked')).body.people.map((person) => person.name),
    ['Priya'],
  );

  assert.deepEqual(buyersTab.heard, []);
  await seller.del(`/api/me/blocked/${buyer.id}`);
  await buyersTab.hears('changed');
  assert.equal((await buyer.post(`${path}/messages`, words('Sorry'))).status, 201);
});

test('typing shows up for the other person only', async () => {
  const chat = await first();
  const [mine, theirs] = [await site.tab(buyer), await site.tab(seller)];
  mine.socket.emit('typing', { id: chat });
  assert.equal((await theirs.hears('typing')).id, chat);
  assert.deepEqual(mine.heard, []);
});

test('you cannot message yourself, and sold things take no new chats', async () => {
  const own = await seller.post(`/api/listings/${listing.id}/messages`, words('Me'));
  assert.equal(own.status, 400);
  const chat = await first();
  await Listing.updateOne({ _id: listing.id }, { status: 'sold' });
  const late = await outsider.post(`/api/listings/${listing.id}/messages`, words('Still there?'));
  assert.equal(late.status, 409);
  const known = await buyer.post(`/api/conversations/${chat}/messages`, words('Thanks for it'));
  assert.equal(known.status, 201);
});

test('empty and enormous messages are refused', async () => {
  for (const text of ['', '   \n ', 'x'.repeat(2001), null, { a: 1 }]) {
    const answer = await buyer.post(`/api/listings/${listing.id}/messages`, { text });
    assert.equal(answer.status, 400);
  }
  assert.equal(await Conversation.countDocuments({ listing: listing.id }), 0);
  assert.equal((await inbox(buyer)).length, 0);
});

test('a chat survives the listing being deleted or hidden', async () => {
  const chat = await first();
  await Listing.updateOne({ _id: listing.id }, { hidden: true });
  assert.deepEqual((await open(buyer, chat)).conversation.listing, {
    title: 'Hero Sprint cycle',
    gone: true,
  });
  await seller.del(`/api/listings/${listing.id}`);
  const after = await open(buyer, chat);
  assert.equal(after.conversation.listing.gone, true);
  assert.equal(after.messages.length, 1);
  assert.equal((await inbox(buyer))[0].listing.title, 'Hero Sprint cycle');
});

test('a suspended person is shown as gone and cannot be written to', async () => {
  const chat = await first();
  await User.updateOne({ _id: seller.id }, { suspended: true });
  const { conversation } = await open(buyer, chat);
  assert.equal(conversation.closed, 'suspended');
  const answer = await buyer.post(`/api/conversations/${chat}/messages`, words('Hi?'));
  assert.equal(answer.status, 403);
});

test('live connections need a session and the right origin, and end with the session', async () => {
  await assert.rejects(site.tab(null));
  await assert.rejects(site.tab(buyer, { origin: 'https://evil.example' }));
  const tab = await site.tab(buyer, { origin: site.url });
  await buyer.post('/api/auth/signout');
  await until(() => !tab.socket.connected, 'the tab to be cut off');
});
