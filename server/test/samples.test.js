import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import mongoose from 'mongoose';
import { CATEGORIES, CONDITIONS } from '../../shared/categories.js';
import { LIMITS } from '../../shared/limits.js';
import { findSpot, SPOTS } from '../../shared/spots.js';
import { addSamples, removeSamples } from '../samples/index.js';
import { listings, people, wanted } from '../samples/content.js';
import { readConfig } from '../src/config.js';
import { createPhotos } from '../src/lib/photos.js';
import { Listing } from '../src/models/Listing.js';
import { User } from '../src/models/User.js';
import { Wanted } from '../src/models/Wanted.js';
import { listingForm, pause, photo, startSite, until } from './helpers.js';

let site;
before(async () => {
  site = await startSite();
});
after(() => site.stop());

const photos = () => createPhotos({ ...readConfig({}), photoDir: site.photoDir });
const files = () => readdir(site.photoDir).catch(() => []);

// Every document in the database, apart from when it was last touched.
async function everything() {
  const all = {};
  for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
    const found = await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray();
    for (const item of found) delete item.updatedAt;
    all[name] = found;
  }
  return JSON.parse(JSON.stringify(all));
}

test('the samples are filled in properly', () => {
  const keys = (list) => list.map((item) => item.key);
  for (const item of listings) {
    assert.ok(item.title.length <= LIMITS.title, item.title);
    assert.ok(item.description.length > 40, item.title);
    assert.ok(keys(CATEGORIES).includes(item.category), item.title);
    assert.ok(keys(CONDITIONS).includes(item.condition), item.title);
    assert.ok(findSpot(item.spot), item.title);
    assert.ok(people[item.seller], item.title);
    assert.ok(item.photos.length >= 1 && item.photos.length <= LIMITS.photos, item.title);
  }
  for (const post of wanted) {
    assert.ok(findSpot(post.spot), post.title);
    assert.ok(people[post.person] && post.title.length <= LIMITS.title, post.title);
    assert.ok((post.note ?? '').length <= LIMITS.note, post.title);
  }
  assert.ok(listings.length >= 22 && listings.length <= 26);
  assert.equal(wanted.length, 6);
  // Between them they show off every painted name.
  const spots = new Set([...listings, ...wanted].map((item) => item.spot));
  assert.deepEqual(
    keys(SPOTS).filter((key) => !spots.has(key)),
    [],
  );
});

test('adding them twice gives one set, all marked, and nobody can sign in as one', async () => {
  const first = await addSamples(photos());
  assert.deepEqual(first, { listings: listings.length, wanted: 6 });
  assert.deepEqual(await addSamples(photos()), { listings: 0, wanted: 0 });
  assert.equal(await Listing.countDocuments(), listings.length);
  assert.equal(await Listing.countDocuments({ sample: true }), listings.length);
  assert.equal(await Wanted.countDocuments({ sample: true }), 6);
  const sampled = await User.find({ sample: true });
  assert.equal(sampled.length, Object.keys(people).length);
  for (const person of sampled) {
    assert.equal(person.passwordHash, undefined);
    assert.equal(person.collegeEmail, undefined);
    assert.match(person.email, /\.invalid$/);
  }
  const { body } = await site.visitor().get('/api/listings');
  assert.equal(body.total, listings.length);
  assert.equal(new Set(body.items.map((item) => item.createdAt)).size, body.items.length);

  // Half a set, as after a lost connection, is topped up.
  const lost = await Listing.findOneAndDelete({ sample: true });
  await photos().drop(lost.photos);
  assert.deepEqual(await addSamples(photos()), { listings: 1, wanted: 0 });
  await removeSamples(photos());
  assert.deepEqual(await files(), []);
});

test('nothing that reaches a browser says which ones are samples', async (t) => {
  t.after(() => removeSamples(photos()));
  await addSamples(photos());
  const priya = await site.person({ name: 'Priya' });
  const tab = await site.tab(priya);
  const lamp = await site.listing(priya, { title: 'Lamp' });
  const bike = await Listing.findOne({ sample: true, category: 'cycles' });
  const post = await Wanted.findOne({ sample: true });
  const path = `/api/listings/${bike.id}`;
  const asked = await priya.post(`${path}/messages`, { text: 'Hello?', clientId: 'f' });
  const answered = await priya.post(`/api/wanted/${post.id}/answer`, { listing: lamp.id });
  assert.deepEqual([asked.status, answered.status], [201, 200]);
  await priya.put(`${path}/save`);

  const telling = [];
  for (const address of [
    '/',
    '/wanted',
    `/item/${bike.id}`,
    `/people/${bike.seller}`,
    '/api/listings',
    '/api/listings/picks',
    path,
    `${path}/more`,
    `/api/people/${bike.seller}`,
    '/api/wanted',
    `/api/wanted/${post.id}`,
    '/api/me/saved',
    '/api/conversations',
    `/api/conversations/${asked.body.conversation}`,
  ]) {
    const { status, body } = await priya.get(address);
    assert.equal(status, 200, address);
    if (/sample/i.test(JSON.stringify(body))) telling.push(address);
  }
  assert.deepEqual(telling, []);
  assert.doesNotMatch(JSON.stringify([asked.body, answered.body, tab.heard]), /sample/i);
});

test('no email ever goes to a made-up address, however many people write', async (t) => {
  t.after(() => removeSamples(photos()));
  await addSamples(photos());
  const people = await User.find({ sample: true });
  const things = await Listing.find({ sample: true });
  const posts = await Wanted.find({ sample: true });
  // Rohan is real and gets all of it too, last. So we know that these things do send emails, and
  // that the made-up people don't use up the ones for everybody else.
  const rohan = await site.person({ name: 'Rohan' });
  people.push(rohan);
  things.push(await site.listing(rohan, { title: 'Pump' }));
  posts.push((await rohan.post('/api/wanted', { title: 'Mini drafter' })).body.post);

  for (let i = 0; i < 3; i += 1) {
    const person = await site.person();
    const { id: listing } = await site.listing(person, { title: 'Bucket' });
    for (const { id } of things) {
      const message = { text: 'Is this still available?', clientId: id };
      assert.equal((await person.post(`/api/listings/${id}/messages`, message)).status, 201);
    }
    for (const { id } of posts) {
      assert.equal((await person.post(`/api/wanted/${id}/answer`, { listing })).status, 200);
    }
  }
  const drafter = { title: 'Mini drafter, hardly used', category: 'lab', price: 250 };
  await (await site.person()).post('/api/listings', listingForm(drafter, [await photo()]));
  // Their addresses are in the code for anyone to read, so somebody may well try them.
  for (const { email } of people) {
    const join = { name: 'Someone', email, password: 'kettle and books' };
    assert.equal((await site.visitor().post('/api/auth/forgot', { email })).status, 200);
    assert.equal((await site.visitor().post('/api/auth/signup', join)).status, 200);
  }

  await until(() => site.mailTo(rohan.email).length === 9, 'all of Rohan’s emails');
  await pause(80);
  const madeUp = site.outbox.filter(({ to }) => to.endsWith('.invalid'));
  assert.deepEqual(
    madeUp.map(({ to, subject }) => `${to}: ${subject}`),
    [],
  );
});

test('removing them takes every sample and leaves everything else as it was', async () => {
  const rohan = await site.person({ name: 'Rohan' });
  const priya = await site.person({ name: 'Priya' });
  const { body } = await rohan.post('/api/listings', listingForm({}, [await photo()]));
  const cycle = body.listing;
  await rohan.post('/api/wanted', { title: 'Kettle', max: 500 });
  await priya.put(`/api/listings/${cycle.id}/save`);
  const talk = await priya.post(`/api/listings/${cycle.id}/messages`, {
    text: 'Still there?',
    clientId: 'a',
  });
  await priya.post(`/api/conversations/${talk.body.conversation}/offers`, {
    amount: 2000,
    clientId: 'b',
  });
  await priya.post(`/api/people/${rohan.id}/report`, { reason: 'other', details: 'Test.' });
  await priya.post('/api/feedback', { message: 'Nice.' });
  const pump = await site.listing(rohan, { title: 'Pump' });
  const other = await priya.post(`/api/listings/${pump.id}/messages`, {
    text: 'This too',
    clientId: 'c',
  });
  await rohan.post(`/api/listings/${pump.id}/status`, { status: 'sold', buyer: priya.id });
  await priya.post(`/api/conversations/${other.body.conversation}/review`, { good: true });
  const [before, filesBefore] = [await everything(), await files()];

  // Real people do everything they can to samples.
  await addSamples(photos());
  const kettle = await Listing.findOne({ sample: true, category: 'room' });
  const post = await Wanted.findOne({ sample: true });
  const path = `/api/listings/${kettle.id}`;
  await priya.put(`${path}/save`);
  const chat = await priya.post(`${path}/messages`, { text: 'Hello?', clientId: 'd' });
  assert.equal(chat.status, 201);
  await priya.post(`/api/conversations/${chat.body.conversation}/offers`, {
    amount: 300,
    clientId: 'e',
  });
  await priya.post(`${path}/report`, { reason: 'other' });
  await priya.post(`/api/people/${kettle.seller}/report`, { reason: 'rude' });
  await priya.post(`/api/wanted/${post.id}/report`, { reason: 'other' });
  await priya.put(`/api/me/blocked/${kettle.seller}`);
  const answered = await rohan.post(`/api/wanted/${post.id}/answer`, { listing: cycle.id });
  assert.equal(answered.status, 200);

  await removeSamples(photos());
  assert.deepEqual(await everything(), before);
  assert.deepEqual((await files()).sort(), filesBefore.sort());
});
