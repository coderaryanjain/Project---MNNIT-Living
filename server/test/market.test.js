import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, startSite } from './helpers.js';
import { Listing } from '../src/models/Listing.js';

let site;
let ask;
const things = [
  ['Hero Sprint cycle', 2800, 'cycles', 'good', 'tilak'],
  ['Atlas roadster bicycle', 1500, 'cycles', 'worn', 'nbh'],
  ['Electric kettle, 1.5 L', 450, 'room', 'like-new', 'svbh'],
  ['First year books, take all', 0, 'books', 'worn', 'raman'],
  ['Casio fx-991ES calculator', 550, 'electronics', 'good', 'malaviya'],
  ['साइकिल पंप', 120, 'cycles', 'good', 'kngh'],
  ['Study lamp', 300, 'room', 'good', 'tilak'],
];

before(async () => {
  site = await startSite();
  const seller = await site.person({ name: 'Rohan' });
  for (const [i, [title, price, category, condition, spot]] of things.entries()) {
    const createdAt = new Date(Date.now() - i * DAY);
    await site.listing(seller, { title, price, category, condition, spot, createdAt });
  }
  ask = async (query = '') => (await site.visitor().get(`/api/listings?${query}`)).body;
});
after(() => site.stop());

const titles = (answer) => answer.items.map((item) => item.title.split(/[ ,]/)[0]);

test('partial words, plurals and other names for a thing all find it', async () => {
  for (const [q, found] of [
    ['cyc', ['Hero', 'Atlas', 'साइकिल']],
    ['cycles', ['Hero', 'Atlas', 'साइकिल']],
    ['bike', ['Hero', 'Atlas', 'साइकिल']],
    ['KETTLES', ['Electric']],
    ['calci', ['Casio']],
    ['991', ['Casio']],
    ['hero cyc', ['Hero']],
    ['cycle for tilak', ['Hero']],
    ['साइ', ['साइकिल']],
    ['ettle', []],
    ['spaceship', []],
  ]) {
    assert.deepEqual(titles(await ask(`q=${encodeURIComponent(q)}`)), found, q);
  }
});

test('search text is never treated as a pattern', async () => {
  for (const q of ['.*', '(', '[a-', '$', '\\']) {
    const answer = await site.visitor().get(`/api/listings?q=${encodeURIComponent(q)}`);
    assert.equal(answer.status, 200, q);
  }
  assert.equal((await ask('q=k.ttle')).total, 0);
});

test('filters narrow things down and can be combined', async () => {
  assert.deepEqual(titles(await ask('category=cycles')), ['Hero', 'Atlas', 'साइकिल']);
  assert.deepEqual(titles(await ask('category=free')), ['First']);
  assert.deepEqual(titles(await ask('condition=worn')), ['Atlas', 'First']);
  assert.deepEqual(titles(await ask('condition=worn,like-new')), ['Atlas', 'Electric', 'First']);
  assert.deepEqual(titles(await ask('at=tilak,nbh')), ['Hero', 'Atlas', 'Study']);
  assert.deepEqual(titles(await ask('min=300&max=550')), ['Electric', 'Casio', 'Study']);
  assert.deepEqual(titles(await ask('at=tilak&max=500')), ['Study']);
});

test('sorting by price works both ways and newest comes first otherwise', async () => {
  const prices = (answer) => answer.items.map((item) => item.price);
  assert.deepEqual(prices(await ask('sort=low')), [0, 120, 300, 450, 550, 1500, 2800]);
  assert.deepEqual(prices(await ask('sort=high')), [2800, 1500, 550, 450, 300, 120, 0]);
  assert.equal((await ask()).items[0].title, 'Hero Sprint cycle');
});

test('counts follow the search and the filters, not the chosen category', async () => {
  const { counts, total } = await ask('category=room');
  assert.equal(total, 2);
  assert.deepEqual(counts, { all: 7, free: 1, cycles: 3, room: 2, books: 1, electronics: 1 });
  assert.deepEqual((await ask('at=tilak&category=cycles')).counts, {
    all: 2,
    free: 0,
    cycles: 1,
    room: 1,
  });
});

test('a place that can’t be picked any more is ignored in old links', async () => {
  for (const at of ['library', 'azad', 'gate,canteen'])
    assert.equal((await ask(`at=${at}`)).total, 7);
  assert.deepEqual(titles(await ask('at=library,tilak')), ['Hero', 'Study']);
});

test('nonsense in the address is ignored', async () => {
  const answer = await ask('category=cars&condition=x,good&at=mars&min=abc&sort=fun&page=-4&q=');
  assert.equal(answer.total, 4);
  const doubled = await site.visitor().get('/api/listings?q=hero&q=atlas&min=1&min=2');
  assert.equal(doubled.status, 200);
});

test('long lists come a page at a time without repeats', async () => {
  const seller = await site.person();
  const at = new Date(Date.now() - 100 * DAY);
  await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      site.listing(seller, { title: `Notebook ${i}`, price: 40, category: 'books', createdAt: at }),
    ),
  );
  const first = await ask('q=notebook');
  assert.equal(first.items.length, 24);
  assert.equal(first.total, 30);
  assert.ok(first.next);
  const second = await ask(`q=notebook&after=${first.next}`);
  assert.equal(second.items.length, 6);
  assert.equal(second.next, null);
  const ids = [...first.items, ...second.items].map((item) => item.id);
  assert.equal(new Set(ids).size, 30);
  await Listing.deleteMany({ title: /^Notebook/ });
});

test('nothing repeats or goes missing when the list changes between two pages', async () => {
  const seller = await site.person();
  const at = (i) => new Date(Date.now() - 100 * DAY - i * 1000);
  const make = (i, price) =>
    site.listing(seller, { title: `Diary ${i}`, price, category: 'books', createdAt: at(i) });
  for (const sort of ['new', 'low', 'high']) {
    await Promise.all(Array.from({ length: 40 }, (_, i) => make(i, 10 + (i % 5))));
    const first = await ask(`q=diary&sort=${sort}`);
    // One goes and two arrive before the first page's end.
    await Listing.updateOne({ _id: first.items[3].id }, { status: 'sold' });
    await Promise.all([make(-1, sort === 'high' ? 99 : 1), make(-2, sort === 'high' ? 99 : 1)]);
    const second = await ask(`q=diary&sort=${sort}&after=${first.next}`);
    const ids = [...first.items, ...second.items].map((item) => item.id);
    assert.equal(ids.length, 40, sort);
    assert.equal(new Set(ids).size, 40, sort);
    await Listing.deleteMany({ title: /^Diary/ });
  }
  assert.equal((await ask('q=hero&after=nonsense')).items.length, 1);
});

test('the headline gets real things that are still for sale', async () => {
  const { body } = await site.visitor().get('/api/listings/picks');
  assert.ok(body.items.length >= 5);
  for (const item of body.items) assert.ok(item.title && item.photo && item.spot);
});

test('more like this comes from the same category or spot, without the thing itself', async () => {
  const cycle = await Listing.findOne({ title: 'Hero Sprint cycle' });
  const { body } = await site.visitor().get(`/api/listings/${cycle.id}/more`);
  assert.deepEqual(titles(body).sort(), ['Atlas', 'Study', 'साइकिल'].sort());
});
