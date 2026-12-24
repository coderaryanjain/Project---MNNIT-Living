import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { startSite, until } from './helpers.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { User } from '../src/models/User.js';

let site;
let seller;
let buyer;
let rival;
let listing;
before(async () => {
  site = await startSite();
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan' });
  buyer = await site.person({ name: 'Priya' });
  rival = await site.person({ name: 'Kabir' });
  listing = await site.listing(seller, { title: 'Hero Sprint', price: 2800 });
});
after(() => site.stop());

let sent = 0;
const offer = (who, path, amount) =>
  who.post(`${path}/offers`, { amount, clientId: `offer-${(sent += 1)}` });

// Someone asks with an offer. Gives back the chat and the offer.
async function open(who = buyer, amount = 2500) {
  const { status, body } = await offer(who, `/api/listings/${listing.id}`, amount);
  assert.equal(status, 201, JSON.stringify(body));
  return { chat: `/api/conversations/${body.conversation}`, id: body.message.id };
}
const answer = (who, { chat, id }, what) => who.post(`${chat}/offers/${id}/${what}`);
const show = async (who, chat) => (await who.get(chat)).body;
const offers = async (who, chat) =>
  (await show(who, chat)).messages
    .filter((message) => message.kind === 'offer')
    .map(({ offer: { amount, status } }) => [amount, status]);
const stored = () => Listing.findById(listing.id);

test('an offer reaches the other person live, and the inbox says how much', async () => {
  const tab = await site.tab(seller);
  const { chat } = await open();
  const event = await tab.hears('message');
  assert.equal(event.message.kind, 'offer');
  assert.deepEqual(event.message.offer, { amount: 2500, status: 'open' });
  const [row] = (await seller.get('/api/conversations')).body.items;
  assert.equal(row.last.text, 'Offered ₹2,500');
  assert.equal(row.unread, 1);
  assert.deepEqual(await offers(buyer, chat), [[2500, 'open']]);
});

test('accepting reserves it for that buyer at that price, and both can see so', async () => {
  const mine = await open();
  const tab = await site.tab(buyer);
  assert.equal((await answer(seller, mine, 'accept')).status, 200);
  assert.deepEqual(await offers(buyer, mine.chat), [[2500, 'accepted']]);
  for (const who of [seller, buyer]) {
    const { conversation, messages } = await show(who, mine.chat);
    assert.equal(conversation.listing.status, 'reserved');
    assert.deepEqual(conversation.deal, { price: 2500 });
    assert.equal(messages.at(-1).kind, 'note');
    assert.equal(messages.at(-1).text, 'accepted ₹2,500');
  }
  assert.equal((await tab.hears('message')).message.text, 'accepted ₹2,500');
  await tab.hears('changed');
});

test('nobody else learns who it is reserved for, or for how much', async () => {
  const theirs = await open(rival, 2400);
  const mine = await open(buyer, 2517);
  await answer(seller, mine, 'accept');
  const answers = await Promise.all([
    site.visitor().get(`/api/listings/${listing.id}`),
    rival.get(`/api/listings/${listing.id}`),
    site.visitor().get('/api/listings'),
    site.visitor().get(`/api/people/${seller.id}`),
    site.visitor().get(`/item/${listing.id}`),
    rival.get(theirs.chat),
    rival.get('/api/conversations'),
  ]);
  for (const { status, body } of answers) {
    assert.equal(status, 200);
    const text = JSON.stringify(body);
    for (const secret of ['2517', '2,517', buyer.id, 'Priya', '"deal":{']) {
      assert.equal(text.includes(secret), false, secret);
    }
  }
  assert.equal(answers[0].body.listing.status, 'reserved');
});

test('only the two people can make or answer an offer, and nobody answers their own', async () => {
  const mine = await open();
  for (const [who, status] of [
    [rival, 404],
    [site.visitor(), 401],
  ]) {
    assert.equal((await offer(who, mine.chat, 2000)).status, status);
    assert.equal((await answer(who, mine, 'accept')).status, status);
    assert.equal((await answer(who, mine, 'decline')).status, status);
  }
  assert.equal((await answer(buyer, mine, 'accept')).status, 403);
  assert.equal((await answer(buyer, mine, 'decline')).status, 403);
  assert.equal((await offer(seller, `/api/listings/${listing.id}`, 2000)).status, 400);
  assert.equal((await stored()).status, 'available');

  // An offer from another chat can't be answered through this one.
  const other = await open(rival, 2600);
  assert.equal((await answer(seller, { chat: mine.chat, id: other.id }, 'accept')).status, 404);
});

test('a new offer from either side replaces the open one', async () => {
  const first = await open(buyer, 2300);
  const second = await offer(seller, first.chat, 2650);
  assert.deepEqual(await offers(buyer, first.chat), [
    [2300, 'replaced'],
    [2650, 'open'],
  ]);
  assert.equal((await answer(seller, first, 'accept')).status, 409);
  const counter = { chat: first.chat, id: second.body.message.id };
  assert.equal((await answer(buyer, counter, 'accept')).status, 200);
  assert.equal((await stored()).deal.price, 2650);
});

test('a declined offer is over, and another can follow', async () => {
  const first = await open(buyer, 1000);
  assert.equal((await answer(seller, first, 'decline')).status, 200);
  assert.equal((await show(buyer, first.chat)).messages.at(-1).text, 'declined ₹1,000');
  assert.equal((await answer(seller, first, 'accept')).status, 409);
  assert.equal((await answer(seller, first, 'decline')).status, 409);
  assert.equal((await offer(buyer, first.chat, 2500)).status, 201);
  assert.deepEqual(await offers(seller, first.chat), [
    [1000, 'declined'],
    [2500, 'open'],
  ]);
});

test('accepting the same offer twice at once gives one reservation', async () => {
  const mine = await open();
  const answers = await Promise.all([1, 2, 3].map(() => answer(seller, mine, 'accept')));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409]);
  assert.equal(
    await Message.countDocuments({ kind: 'note', text: /accepted/, from: seller.id }),
    1,
  );
});

test('accepting two people at once reserves it for one of them', async () => {
  const [one, two] = [await open(buyer, 2500), await open(rival, 2600)];
  const answers = await Promise.all([answer(seller, one, 'accept'), answer(seller, two, 'accept')]);
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409]);
  const { deal } = await stored();
  const won = answers[0].status === 200 ? [buyer, 2500] : [rival, 2600];
  assert.deepEqual([String(deal.buyer), deal.price], [won[0].id, won[1]]);
  const accepted = [...(await offers(buyer, one.chat)), ...(await offers(rival, two.chat))];
  assert.equal(accepted.filter(([, status]) => status === 'accepted').length, 1);
});

test('putting it back up ends the deal, tells the buyer, and lets another offer through', async () => {
  const [mine, theirs] = [await open(buyer, 2500), await open(rival, 2400)];
  await answer(seller, mine, 'accept');
  assert.equal((await answer(seller, theirs, 'accept')).status, 409);
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'available' });

  const { conversation, messages } = await show(buyer, mine.chat);
  assert.equal(conversation.deal, null);
  assert.equal(messages.at(-1).text, 'put it back up for sale');
  assert.equal((await show(rival, theirs.chat)).messages.at(-1).kind, 'offer');
  assert.equal((await answer(seller, theirs, 'accept')).status, 200);
  assert.equal(String((await stored()).deal.buyer), rival.id);
});

test('an acceptance cut short halfway can be finished or undone', async (t) => {
  t.mock.method(console, 'error', () => {});
  const mine = await open(buyer, 2500);
  for (const model of [Listing, Message]) {
    const fail = async () => Promise.reject(new Error('Stopped, as the test asked'));
    t.mock.method(model, 'updateOne', fail, { times: 1 });
    assert.equal((await answer(seller, mine, 'accept')).status, 500, model.modelName);
    if ((await stored()).status === 'reserved') {
      assert.deepEqual((await show(buyer, mine.chat)).conversation.deal, { price: 2500 });
      await seller.post(`/api/listings/${listing.id}/status`, { status: 'available' });
    }
    assert.deepEqual(await offers(buyer, mine.chat), [[2500, 'open']], model.modelName);
  }
  assert.equal((await answer(seller, mine, 'accept')).status, 200);
  assert.equal(String((await stored()).deal.buyer), buyer.id);
  assert.equal((await answer(seller, mine, 'accept')).status, 409);
});

test('if the offer is answered elsewhere at that moment, the reservation is given back', async (t) => {
  const mine = await open(buyer, 2500);
  const update = Listing.updateOne.bind(Listing);
  const meanwhile = async (...args) => {
    const done = await update(...args);
    await Message.updateOne({ _id: mine.id }, { 'offer.status': 'declined' });
    return done;
  };
  t.mock.method(Listing, 'updateOne', meanwhile, { times: 1 });
  assert.equal((await answer(seller, mine, 'accept')).status, 409);
  const { status, deal } = await stored();
  assert.deepEqual([status, deal], ['available', undefined]);
});

test('free, reserved, sold, hidden and deleted things take no offers', async () => {
  const { chat } = await open();
  const cases = [
    [{ price: 0 }, 409],
    [{ price: 2800, status: 'reserved' }, 409],
    [{ status: 'sold' }, 409],
    [{ status: 'available', hidden: true }, 409],
  ];
  for (const [change, status] of cases) {
    await Listing.updateOne({ _id: listing.id }, change);
    const result = await offer(buyer, chat, 2000);
    assert.equal(result.status, status, JSON.stringify(change));
    assert.equal((await show(buyer, chat)).conversation.canOffer, false);
  }
  await seller.del(`/api/listings/${listing.id}`);
  assert.equal((await offer(buyer, chat, 2000)).status, 409);
  assert.equal((await offers(buyer, chat)).length, 1);
});

test('silly amounts are refused', async () => {
  const { chat } = await open();
  for (const amount of [0, -5, 12.5, 500001, '2000', null, { $gt: 0 }]) {
    assert.equal((await offer(buyer, chat, amount)).status, 400, String(amount));
  }
});

test('an offer sent again after a lost connection counts once and does not come back', async () => {
  const { chat } = await open(buyer, 2000);
  const body = { amount: 2100, clientId: 'lift' };
  const again = await Promise.all([1, 2].map(() => buyer.post(`${chat}/offers`, body)));
  assert.equal(new Set(again.map((result) => result.body.message.id)).size, 1);
  await offer(seller, chat, 2600);
  await buyer.post(`${chat}/offers`, body);
  assert.deepEqual(await offers(buyer, chat), [
    [2000, 'replaced'],
    [2100, 'replaced'],
    [2600, 'open'],
  ]);
});

test('blocking stops offers and answers too', async () => {
  const mine = await open();
  await seller.put(`/api/me/blocked/${buyer.id}`);
  assert.equal((await offer(buyer, mine.chat, 2600)).status, 403);
  assert.equal((await answer(seller, mine, 'accept')).status, 403);
});

test('someone who is away is told about the offer by email', async () => {
  await open();
  const [email] = await until(() => {
    const all = site.mailTo(seller.email);
    return all.length && all;
  }, 'an email');
  assert.match(email.text, /Priya offered ₹2,500 for Hero Sprint/);
});

test('if the buyer deletes their account, the thing goes back up', async () => {
  const mine = await open();
  await answer(seller, mine, 'accept');
  await User.updateOne({ _id: buyer.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  await buyer.del('/api/me', { password: 'open sesame' });
  const { status, deal } = await stored();
  assert.equal(status, 'available');
  assert.equal(deal?.buyer, undefined);
});
