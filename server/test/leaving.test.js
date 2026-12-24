import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, listingForm, photo, startSite } from './helpers.js';
import { dayInIndia, plainDay } from '../../shared/format.js';
import { Listing } from '../src/models/Listing.js';
import { User } from '../src/models/User.js';

let site;
let seller;
let buyer;
let listing;
before(async () => {
  site = await startSite();
});
beforeEach(async () => {
  await Listing.deleteMany({});
  seller = await site.person({ name: 'Rohan Mishra' });
  buyer = await site.person({ name: 'Priya' });
  listing = await site.listing(seller, { title: 'Hero Sprint', price: 2800, spot: 'tilak' });
});
after(() => site.stop());

const day = (offset) => dayInIndia(new Date(Date.now() + offset * DAY));
const leave = (leavingOn) => seller.patch('/api/me', { leavingOn });
const leaving = (date) => User.updateOne({ _id: seller.id }, { leavingOn: date });
const market = async (query = '') => (await buyer.get(`/api/listings${query}`)).body;
const age = (days, more = {}) =>
  Listing.updateOne(
    { _id: listing.id },
    { freshUntil: new Date(Date.now() + (45 - days) * DAY), ...more },
  );
const mine = async () =>
  (await seller.get('/api/me/listings')).body.items.find((item) => item.id === listing.id);

test('the date shows on the profile, the listing, the tiles and in link previews', async () => {
  const date = day(20);
  assert.equal((await leave(date)).body.user.leavingOn, date);
  const [profile, page, tiles] = await Promise.all([
    buyer.get(`/api/people/${seller.id}`),
    buyer.get(`/api/listings/${listing.id}`),
    market(),
  ]);
  assert.equal(profile.body.person.leavingOn, date);
  assert.equal(profile.body.selling[0].goBy, date);
  assert.equal(page.body.listing.goBy, date);
  assert.equal(tiles.items[0].goBy, date);

  const shared = await site.visitor().get(`/item/${listing.id}`);
  assert.ok(shared.body.includes(`content="Must go by ${plainDay(date)}. Good condition.`));
  const person = await site.visitor().get(`/people/${seller.id}`);
  assert.ok(person.body.includes(`<title>Rohan is leaving on ${plainDay(date)}</title>`));
  assert.ok(person.body.includes('content="1 thing to go."'));
});

test('it still shows on the day itself and is gone the day after', async () => {
  const shows = async () => {
    const { person } = (await buyer.get(`/api/people/${seller.id}`)).body;
    const [tile] = (await market()).items;
    const { body } = await site.visitor().get(`/item/${listing.id}`);
    return [Boolean(person.leavingOn), Boolean(tile.goBy), body.includes('Must go by')];
  };
  await leaving(day(0));
  assert.deepEqual(await shows(), [true, true, true]);
  await leaving(day(-1));
  assert.deepEqual(await shows(), [false, false, false]);
  assert.equal((await seller.get('/api/me')).body.user.leavingOn, null);
});

test('past, far-off and made-up dates are refused, and it can be cleared', async () => {
  for (const date of [day(-1), day(800), '2027-02-30', '12 May', 20270512, { $gt: '' }]) {
    const { status, body } = await leave(date);
    assert.equal(status, 400, JSON.stringify(date));
    assert.ok(body.fields.leavingOn);
  }
  assert.equal((await leave(day(0))).status, 200);
  assert.equal((await leave(null)).body.user.leavingOn, null);
});

test('sold things no longer have to go', async () => {
  await leave(day(5));
  await seller.post(`/api/listings/${listing.id}/status`, { status: 'sold' });
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).body.listing.goBy, null);
});

test('after 30 days the seller is asked, and only the seller', async () => {
  await age(29);
  assert.equal((await mine()).stillThere, 'fine');
  await age(31);
  assert.equal((await mine()).stillThere, 'asking');
  assert.equal((await seller.get(`/api/listings/${listing.id}`)).body.listing.stillThere, 'asking');
  assert.equal((await market()).total, 1);
  const theirs = await buyer.get(`/api/listings/${listing.id}`);
  assert.equal('stillThere' in theirs.body.listing, false);
});

test('a new listing is good for 45 days', async () => {
  const { body } = await seller.post('/api/listings', listingForm({}, [await photo()]));
  const { freshUntil } = await Listing.findById(body.listing.id);
  assert.ok(Math.abs(freshUntil - Date.now() - 45 * DAY) < 60_000);
});

test('after 45 days it leaves the market everywhere, and one tap brings it back', async () => {
  await buyer.post('/api/wanted', { title: 'Hero' });
  const places = async () => [
    (await market()).total,
    (await market()).counts.all,
    (await buyer.get('/api/listings/picks')).body.items.length,
    (await buyer.get(`/api/people/${seller.id}`)).body.selling.length,
    (await buyer.get('/api/me/wanted')).body.items[0].matches.length,
  ];
  assert.deepEqual(await places(), [1, 1, 1, 1, 1]);
  await age(46);
  assert.deepEqual(await places(), [0, 0, 0, 0, 0]);
  assert.equal((await mine()).stillThere, 'gone');
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 200);

  const path = `/api/listings/${listing.id}/fresh`;
  assert.equal((await buyer.post(path)).status, 403);
  assert.equal((await seller.post(path)).status, 200);
  assert.deepEqual(await places(), [1, 1, 1, 1, 1]);
  assert.equal((await mine()).stillThere, 'fine');
});

test('editing it or putting it back up counts as an answer', async () => {
  const { body } = await seller.post('/api/listings', listingForm({}, [await photo()]));
  const { id, photos } = body.listing;
  const expire = () => Listing.updateOne({ _id: id }, { freshUntil: new Date(0) });
  const until = async () => (await Listing.findById(id)).freshUntil;
  await expire();
  const order = JSON.stringify([photos[0].key]);
  await seller.patch(`/api/listings/${id}`, listingForm({ order }));
  assert.ok((await until()) > Date.now());
  await expire();
  await seller.post(`/api/listings/${id}/status`, { status: 'available' });
  assert.ok((await until()) > Date.now());
});

test('samples never expire and sold things are never asked about', async () => {
  const sample = await site.listing(seller, { title: 'Sample lamp', sample: true });
  assert.ok(sample.freshUntil.getFullYear() > 9000);
  await age(60, { status: 'sold' });
  assert.equal((await mine()).stillThere, 'fine');
});

test('saved things say how much they have come down since', async () => {
  const save = () => buyer.put(`/api/listings/${listing.id}/save`);
  const drop = async () => (await buyer.get('/api/me/saved')).body.items[0].drop;
  const reprice = (price) => Listing.updateOne({ _id: listing.id }, { price });
  await save();
  assert.equal(await drop(), 0);
  await reprice(2500);
  assert.equal(await drop(), 300);
  await save();
  assert.equal(await drop(), 300);
  await reprice(3000);
  assert.equal(await drop(), 0);
  await buyer.del(`/api/listings/${listing.id}/save`);
  await save();
  await reprice(0);
  assert.equal(await drop(), 3000);
});
