import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { listingForm, photo, startSite, until } from './helpers.js';
import { Listing } from '../src/models/Listing.js';

let site;
let seller;
let admin;
before(async () => {
  site = await startSite({ admins: ['admin@example.com'] });
  admin = await site.person({ name: 'Admin', email: 'admin@example.com' });
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan' });
});
afterEach(() => Listing.deleteMany({}));
after(() => site.stop());

// Newest first, as the market shows them.
async function stock(...titles) {
  const listings = [];
  for (const [i, title] of titles.entries()) {
    const createdAt = new Date(Date.now() - i * 60_000);
    listings.push(await site.listing(seller, { title, createdAt }));
  }
  return listings;
}
const suggest = async (q, who = site.visitor()) => {
  const { status, body } = await who.get(`/api/listings/suggest?${new URLSearchParams({ q })}`);
  assert.equal(status, 200);
  return body.items.map(({ title, name }) => title ?? `[${name}]`);
};

test('suggestions come from the second letter on, by any word, and six at most', async () => {
  await stock(
    'Study lamp',
    'Hero Sprint cycle',
    'Cycle pump',
    'Atlas roadster',
    'साइकिल पंप',
    'Tricycle for kids',
  );
  assert.deepEqual(await suggest('c'), []);
  assert.deepEqual(await suggest(' '), []);
  // What starts with it goes first, and otherwise the newest.
  assert.deepEqual(await suggest('cy'), ['[Cycles]', 'Cycle pump', 'Hero Sprint cycle']);
  assert.deepEqual(await suggest('CYCLES'), ['[Cycles]', 'Cycle pump', 'Hero Sprint cycle']);
  assert.deepEqual(await suggest('hero cy'), ['Hero Sprint cycle']);
  assert.deepEqual(await suggest('sprint'), ['Hero Sprint cycle']);
  // Other names for a thing find it here as they do in the search.
  assert.deepEqual(await suggest('bike'), ['[Cycles]', 'Hero Sprint cycle', 'Cycle pump']);
  assert.deepEqual(await suggest('साइ'), ['साइकिल पंप']);
  assert.deepEqual(await suggest('tabla'), []);
  assert.deepEqual(await suggest('(cy.*['), ['[Cycles]', 'Cycle pump', 'Hero Sprint cycle']);

  await stock(...Array.from({ length: 9 }, (_, i) => `Kettle number ${i + 1}`));
  assert.equal((await suggest('kettle')).length, 6);
});

test('the same title is only suggested once', async () => {
  await stock('Study lamp', 'study  LAMP', 'Study lamp, white');
  assert.deepEqual(await suggest('lamp'), ['Study lamp', 'Study lamp, white']);
});

test('only what can be bought is suggested, right after anything changes', async () => {
  const form = listingForm({ title: 'Brass kettle' }, [await photo()]);
  assert.deepEqual(await suggest('brass'), []);
  const { body } = await seller.post('/api/listings', form);
  const path = `/api/listings/${body.listing.id}`;
  const shown = async () => (await suggest('brass')).length === 1;
  assert.equal(await shown(), true);

  const steps = [
    ['hidden', () => admin.put(`/api/admin/listings/${body.listing.id}/hidden`), false],
    ['shown again', () => admin.del(`/api/admin/listings/${body.listing.id}/hidden`), true],
    ['reserved', () => seller.post(`${path}/status`, { status: 'reserved' }), true],
    ['sold', () => seller.post(`${path}/status`, { status: 'sold' }), false],
    ['not sold after all', () => seller.post(`${path}/status`, { status: 'available' }), true],
    ['suspended', () => admin.put(`/api/admin/people/${seller.id}/suspended`), false],
    ['back again', () => admin.del(`/api/admin/people/${seller.id}/suspended`), true],
    ['too old', () => Listing.updateOne({ _id: body.listing.id }, { freshUntil: 0 }), false],
  ];
  for (const [what, change, expected] of steps) {
    await change();
    assert.equal(await shown(), expected, what);
  }
  // Suspending signed him out, so somebody else has to have the one that goes.
  const other = await site.person();
  const { body: second } = await other.post(
    '/api/listings',
    listingForm({ title: 'Brass kettle' }, [await photo()]),
  );
  assert.equal(await shown(), true);
  await other.del(`/api/listings/${second.listing.id}`);
  assert.equal(await shown(), false);
});

test('one that runs out is no longer suggested, although nothing was changed', async () => {
  const [lamp] = await stock('Copper lamp');
  await Listing.updateOne({ _id: lamp.id }, { freshUntil: new Date(Date.now() + 300) });
  assert.deepEqual(await suggest('copper'), ['Copper lamp']);
  await until(async () => (await suggest('copper')).length === 0, 'the lamp to go');
});

test('typing costs the database next to nothing', async () => {
  await stock('Copper lamp', 'Copper wire');
  const reads = [];
  mongoose.set('debug', (collection, method) => reads.push(`${collection}.${method}`));
  try {
    await Promise.all(Array.from({ length: 10 }, () => suggest('copper', seller)));
    for (let i = 0; i < 10; i += 1) await suggest('cop', seller);
  } finally {
    mongoose.set('debug', false);
  }
  assert.deepEqual(reads, ['listings.find']);
});

test('things looked at before come back in the order asked for, without what’s gone', async () => {
  const [lamp, cycle, sold, hidden] = await stock('Lamp', 'Cycle', 'Kettle', 'Fan');
  await Listing.updateOne({ _id: sold.id }, { status: 'sold' });
  await Listing.updateOne({ _id: hidden.id }, { hidden: true });
  const again = async (ids, who = site.visitor()) => {
    const { status, body } = await who.get(`/api/listings/again?ids=${ids}`);
    assert.equal(status, 200);
    return body.items;
  };
  const titles = async (...ids) => (await again(ids.join(','))).map((item) => item.title);
  assert.deepEqual(await titles(cycle.id, sold.id, lamp.id, hidden.id), ['Cycle', 'Lamp']);
  assert.deepEqual(await titles(lamp.id, cycle.id, lamp.id), ['Lamp', 'Cycle']);
  assert.deepEqual(await titles('nonsense', '{"$gt":""}', lamp.id), ['Lamp']);
  assert.deepEqual(await titles(''), []);

  const buyer = await site.person();
  await buyer.put(`/api/listings/${lamp.id}/save`);
  const [first, second] = await again(`${lamp.id},${cycle.id}`, buyer);
  assert.deepEqual([first.saved, second.saved], [true, false]);
  assert.ok(first.photo.small);

  const many = await stock(...Array.from({ length: 12 }, (_, i) => `Book ${i}`));
  assert.equal((await titles(...many.map((item) => item.id))).length, 10);
});
