import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { DAY, startSite } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { Miss } from '../src/models/Miss.js';
import { Wanted } from '../src/models/Wanted.js';

let site;
let admin;
before(async () => {
  site = await startSite({ admins: ['admin@example.com'] });
});
beforeEach(async () => {
  admin = await site.person({ name: 'Aryan', email: 'admin@example.com', createdAt: ago(90) });
});
afterEach(() => Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({}))));
after(() => site.stop());

const ago = (days) => new Date(Date.now() - days * DAY);
const ask = async (who = admin) => {
  const { status, body } = await who.get('/api/admin/numbers');
  assert.equal(status, 200);
  return body;
};
// "all/week", so that a whole table reads at a glance.
const table = async () => {
  const { numbers } = await ask();
  const line = ({ all, week, rupees }) =>
    `${all}/${week}${rupees ? ` for ${rupees.all}/${rupees.week}` : ''}`;
  return Object.fromEntries(numbers.map((number) => [number.key, line(number)]));
};
const chat = (listing, buyer, seller, createdAt) =>
  Conversation.create({
    listing: listing._id,
    title: listing.title,
    buyer: buyer.id,
    seller: seller.id,
    last: { kind: 'text', text: 'Hi', from: buyer.id, at: createdAt },
    createdAt,
  });
const offer = (conversation, from, status, createdAt, answeredAt) =>
  Message.create({
    conversation: conversation._id,
    from: from.id,
    kind: 'offer',
    text: 'Offered',
    offer: { amount: 500, status, answeredAt },
    clientId: String(createdAt.getTime()),
    createdAt,
  });

// A small campus, worked out by hand. Everything about Sample is made up.
async function campus() {
  const rohan = await site.person({
    name: 'Rohan',
    collegeEmail: 'made.up.rohan@mnnit.ac.in',
    createdAt: ago(30),
  });
  const priya = await site.person({
    name: 'Priya',
    collegeEmail: 'made.up.priya@mnnit.ac.in',
    createdAt: ago(20),
    verifiedAt: ago(2),
  });
  const rahul = await site.person({ name: 'Rahul', createdAt: ago(3) });
  const sample = await site.person({
    name: 'Sample',
    sample: true,
    collegeEmail: 'made.up.sample@mnnit.ac.in',
  });

  const cycle = await site.listing(rohan, { title: 'Cycle', price: 2800, createdAt: ago(20) });
  await site.listing(rohan, { title: 'Lamp', price: 300, createdAt: ago(2) });
  await site.listing(rohan, { title: 'Hidden', hidden: true, createdAt: ago(5) });
  const kettle = await site.listing(rohan, {
    title: 'Kettle',
    price: 450,
    createdAt: ago(15),
    status: 'sold',
    soldAt: ago(1),
    soldFor: 400,
  });
  // Sold before the site kept the day and the price of a sale.
  const fan = await site.listing(priya, {
    title: 'Fan',
    price: 900,
    createdAt: ago(40),
    status: 'sold',
  });
  await Listing.collection.updateOne({ _id: fan._id }, { $set: { updatedAt: ago(12) } });
  const madeUp = await site.listing(sample, { title: 'Guitar', sample: true });
  await site.listing(sample, { title: 'Bat', sample: true, status: 'sold', soldAt: ago(1) });

  const one = await chat(cycle, priya, rohan, ago(8));
  await offer(one, priya, 'accepted', ago(8), ago(2));
  await offer(one, priya, 'declined', ago(1), ago(1));
  await chat(kettle, rahul, rohan, ago(3));
  const withSample = await chat(madeUp, rahul, sample, ago(1));
  await offer(withSample, rahul, 'accepted', ago(1), ago(1));

  await Wanted.create({ person: rahul.id, title: 'A trunk', createdAt: ago(3) });
  await Wanted.create({ person: priya.id, title: 'A bat', createdAt: ago(10) });
  await Wanted.create({ person: priya.id, title: 'A gun', hidden: true });
  await Wanted.create({ person: sample.id, title: 'A chair', sample: true });
  return { rohan, priya, rahul, cycle, kettle };
}
const right = {
  people: '4/1',
  verified: '2/1',
  up: '2/1',
  posted: '5/2',
  sold: '2/1 for 1300/400',
  chats: '2/1',
  offers: '1/1',
  wanted: '2/1',
};

test('everything is counted, in all and for the last week, and nothing made up', async () => {
  await campus();
  assert.deepEqual(await table(), right);
});

test('what people delete still counts as having happened', async () => {
  const { rohan, priya, rahul, cycle, kettle } = await campus();
  await rohan.del(`/api/listings/${kettle.id}`);
  assert.deepEqual(await table(), right);
  await rohan.del(`/api/listings/${cycle.id}`);
  assert.deepEqual(await table(), { ...right, up: '1/1' });

  // When everyone in a chat has gone, the chat goes too.
  for (const person of [rohan, priya, rahul]) {
    await person.post('/api/me/code', { purpose: 'delete' });
    const { status } = await person.del('/api/me', { code: site.codeFor(person.email) });
    assert.equal(status, 200);
  }
  assert.equal(await Conversation.countDocuments({ buyer: priya.id }), 0);
  assert.deepEqual(await table(), { ...right, up: '0/0', wanted: '0/0' });
});

test('the seven days are days in India, today included', async () => {
  // Half past midnight in India is still the day before in London.
  const day = new Date(Date.now() - 6 * DAY).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });
  const midnight = new Date(`${day}T00:00:00+05:30`);
  const seller = await site.person({ createdAt: ago(90) });
  await site.listing(seller, { createdAt: midnight });
  const early = await site.listing(seller, { createdAt: new Date(midnight - 1) });
  const inTime = await site.listing(seller, { createdAt: new Date(midnight.getTime() + 1800_000) });
  assert.equal((await table()).posted, '3/2');
  for (const { id } of [early, inTime]) await seller.del(`/api/listings/${id}`);
  assert.equal((await table()).posted, '3/2');
});

test('a sale counts with what was really paid, until it’s undone', async () => {
  const seller = await site.person({ name: 'Rohan', createdAt: ago(90) });
  const buyer = await site.person({ name: 'Priya', createdAt: ago(90) });
  const listing = await site.listing(seller, { price: 2800, createdAt: ago(20) });
  const path = `/api/listings/${listing.id}`;
  const { body } = await buyer.post(`${path}/offers`, { amount: 2500, clientId: 'offer' });
  const mark = (status, who = null) => seller.post(`${path}/status`, { status, buyer: who });

  await seller.post(`/api/conversations/${body.conversation}/offers/${body.message.id}/accept`);
  assert.equal((await table()).offers, '1/1');
  await mark('sold', buyer.id);
  assert.equal((await table()).sold, '1/1 for 2500/2500');
  await mark('available');
  assert.equal((await table()).sold, '0/0 for 0/0');

  await mark('sold');
  assert.equal((await table()).sold, '1/1 for 2800/2800');
  // Saying later who bought it doesn't make it a sale of today.
  await Listing.updateOne({ _id: listing.id }, { soldAt: ago(10) });
  await mark('sold', buyer.id);
  assert.equal((await table()).sold, '1/0 for 2800/0');
});

test('an offer counts from the day it was accepted, not from when it was made', async () => {
  const seller = await site.person({ createdAt: ago(90) });
  const buyer = await site.person({ createdAt: ago(90) });
  const listing = await site.listing(seller, { price: 700, createdAt: ago(40) });
  const old = await chat(listing, buyer, seller, ago(30));
  const made = await offer(old, buyer, 'open', ago(30));
  await Conversation.updateOne({ _id: old._id }, { openOffer: made._id });
  const { status } = await seller.post(`/api/conversations/${old._id}/offers/${made._id}/accept`);
  assert.equal(status, 200);
  assert.equal((await table()).offers, '1/1');
});

test('an old sale stays an old one when its buyer is named later', async () => {
  const seller = await site.person({ createdAt: ago(90) });
  const buyer = await site.person({ createdAt: ago(90) });
  const listing = await site.listing(seller, { price: 700, status: 'sold', createdAt: ago(40) });
  await Listing.collection.updateOne({ _id: listing._id }, { $set: { updatedAt: ago(12) } });
  await chat(listing, buyer, seller, ago(20));
  const { status } = await seller.post(`/api/listings/${listing.id}/status`, {
    status: 'sold',
    buyer: buyer.id,
  });
  assert.equal(status, 200);
  assert.equal((await table()).sold, '1/0 for 700/0');
});

test('the badge counts from the day it was given', async () => {
  const visitor = site.visitor();
  const joining = {
    name: 'Meera',
    email: 'made.up.meera@mnnit.ac.in',
    password: 'kettle and books',
  };
  await visitor.post('/api/auth/signup', joining);
  await visitor.post('/api/auth/confirm', { code: site.codeFor(joining.email) });
  assert.equal((await table()).verified, '1/1');

  const older = await site.person({ createdAt: ago(60) });
  await older.post('/api/me/college-email', { email: 'made.up.older@mnnit.ac.in' });
  await older.post('/api/auth/confirm', { code: site.codeFor('made.up.older@mnnit.ac.in') });
  assert.equal((await table()).verified, '2/2');
});

test('searches that found nothing are counted by the day, and never with who searched', async () => {
  const seller = await site.person({ name: 'Rohan' });
  await site.listing(seller, { title: 'Steel kettle' });
  const madeUp = await site.person({ name: 'Sample', sample: true });
  await site.listing(madeUp, { title: 'Acoustic guitar', sample: true });
  const miss = async (q, who = site.visitor()) => {
    const { status, body } = await who.post('/api/listings/missed', { q });
    assert.equal(status, 200);
    assert.deepEqual(body, { ok: true });
  };
  for (const q of ['tabla', ' TABLA', 'tabla ']) await miss(q, seller);
  // Only a made-up one matches, so nobody really has a guitar.
  await miss('guitar');
  await miss('casio   991');
  await miss('casio 991');
  // Found, or nobody else's business.
  for (const q of [
    'kettles',
    'me@example.com',
    '9876543210',
    '98765 43210',
    '987-654-3210',
    'ask for 20214123',
    '९८७६५४३२१०',
    '९८७६५ ४३२१०',
    'x',
    '',
  ]) {
    await miss(q);
  }
  assert.deepEqual((await ask()).missed, [
    { words: 'tabla', times: 3 },
    { words: 'casio 991', times: 2 },
    { words: 'guitar', times: 1 },
  ]);
  for (const record of await Miss.find().lean()) {
    assert.deepEqual(Object.keys(record).sort(), ['_id', 'count', 'createdAt', 'day', 'words']);
  }

  // Nonsense isn't taken in, and other sites can't send any.
  assert.equal((await site.visitor().post('/api/listings/missed', { q: { $ne: 1 } })).status, 200);
  const elsewhere = { origin: 'https://evil.example' };
  const { status } = await site.visitor().post('/api/listings/missed', { q: 'sitar' }, elsewhere);
  assert.equal(status, 403);
  assert.equal((await ask()).missed.length, 3);
});

test('nobody can fill the database with searches', async () => {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  await Miss.insertMany(
    Array.from({ length: 500 }, (_, i) => ({ day, words: `word${i}`, count: 1 })),
  );
  const visitor = site.visitor();
  for (const q of ['one more', 'word7']) await visitor.post('/api/listings/missed', { q });
  assert.equal(await Miss.countDocuments(), 500);
  // Those it already knows still count.
  assert.deepEqual((await ask()).missed[0], { words: 'word7', times: 2 });
});

test('misses are listed for a month and kept for ninety days', async () => {
  const day = (days) => ago(days).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const old = (words, days, count) =>
    Miss.create({ words, day: day(days), count, createdAt: ago(days) });
  await old('sitar', 40, 9);
  await old('trunk', 20, 2);
  await old('trunk', 3, 2);
  await old('tabla', 1, 3);
  assert.deepEqual((await ask()).missed, [
    { words: 'trunk', times: 4 },
    { words: 'tabla', times: 3 },
  ]);
  const indexes = await Miss.collection.indexes();
  const lifetimes = indexes.map((index) => index.expireAfterSeconds).filter(Boolean);
  assert.deepEqual(lifetimes, [90 * 24 * 60 * 60]);
});

test('only admins see any of it', async () => {
  for (const who of [site.visitor(), await site.person()]) {
    assert.equal((await who.get('/api/admin/numbers')).status, 404);
  }
});
