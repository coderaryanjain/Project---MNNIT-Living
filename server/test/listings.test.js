import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import sharp from 'sharp';
import { listingForm, pause, photo, startSite, until } from './helpers.js';
import { Listing } from '../src/models/Listing.js';
import { User } from '../src/models/User.js';

let site;
let seller;
let buyer;
before(async () => {
  site = await startSite();
  seller = await site.person({
    name: 'Rohan',
    spot: 'nbh',
    collegeEmail: 'made.up.rohan@mnnit.ac.in',
  });
  buyer = await site.person({ name: 'Priya' });
});
after(() => site.stop());

const post = async (details, photos) => {
  const answer = await seller.post(
    '/api/listings',
    listingForm(details, photos ?? [await photo()]),
  );
  assert.equal(answer.status, 201, JSON.stringify(answer.body));
  return answer.body.listing;
};
const stored = async (path) => Buffer.from(await (await fetch(site.url + path)).arrayBuffer());

test('a listing is posted with its photos and shows up in the market', async () => {
  const listing = await post({ title: '  Hero   Sprint cycle ' }, [
    await photo(1200, 1600),
    await photo(1600, 1200, '#335577'),
  ]);
  assert.equal(listing.title, 'Hero Sprint cycle');
  assert.equal(listing.price, 2800);
  assert.equal(listing.photos.length, 2);
  assert.equal(listing.seller.name, 'Rohan');
  assert.equal(listing.seller.verified, true);
  assert.equal(listing.mine, true);

  for (const size of ['small', 'medium', 'large']) {
    const response = await fetch(site.url + listing.photos[0][size]);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^image\/(webp|jpeg)$/);
  }
  const seen = await buyer.get(`/api/listings/${listing.id}`);
  assert.equal(seen.body.listing.mine, false);
  const market = await site.visitor().get('/api/listings');
  assert.equal(market.body.items[0].id, listing.id);
});

test('posting needs an account', async () => {
  const answer = await site.visitor().post('/api/listings', listingForm({}, [await photo()]));
  assert.equal(answer.status, 401);
});

test('each missing or silly detail gets its own message', async () => {
  const answer = await seller.post(
    '/api/listings',
    listingForm({
      title: '',
      price: 'cheap',
      category: 'cars',
      condition: 'mint',
      spot: 'room 214',
      description: 'x'.repeat(2001),
    }),
  );
  assert.equal(answer.status, 400);
  assert.deepEqual(Object.keys(answer.body.fields).sort(), [
    'category',
    'condition',
    'description',
    'photos',
    'price',
    'spot',
    'title',
  ]);
  for (const price of ['-1', '12.5', '500001', '1e3']) {
    const { status, body } = await seller.post(
      '/api/listings',
      listingForm({ price }, [await photo()]),
    );
    assert.equal(status, 400, price);
    assert.ok(body.fields.price, price);
  }
});

test('sending the same form twice makes one listing', async () => {
  const postKey = 'double-tap-0001';
  const bytes = await photo();
  const answers = await Promise.all(
    [1, 2, 3].map(() => seller.post('/api/listings', listingForm({ postKey }, [bytes]))),
  );
  assert.deepEqual([...new Set(answers.map((answer) => answer.body.listing.id))].length, 1);
  assert.equal(await Listing.countDocuments({ postKey }), 1);
  const later = await seller.post('/api/listings', listingForm({ postKey }, [bytes]));
  assert.equal(later.body.listing.id, answers[0].body.listing.id);
});

test('a sideways phone photo is stored upright, without its location', async () => {
  const left = await sharp({
    create: { width: 800, height: 1200, channels: 3, background: '#ff0000' },
  })
    .png()
    .toBuffer();
  const phone = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: '#0000ff' },
  })
    .composite([{ input: left, left: 0, top: 0 }])
    .jpeg()
    .withExif({
      IFD0: { Make: 'PhoneMaker' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '25/1 29/1 30/1' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  assert.ok((await sharp(phone).metadata()).exif.includes('PhoneMaker'));

  const listing = await post({}, [phone]);
  const [kept] = listing.photos;
  assert.deepEqual([kept.width, kept.height], [1200, 1600]);
  for (const size of ['small', 'medium', 'large']) {
    const bytes = await stored(kept[size]);
    const about = await sharp(bytes).metadata();
    assert.ok(about.height > about.width, size);
    assert.equal(about.exif, undefined);
    assert.equal(about.orientation, undefined);
    assert.equal(bytes.includes('PhoneMaker'), false);
    const corner = await sharp(bytes)
      .extract({ left: 5, top: 5, width: 5, height: 5 })
      .png()
      .toBuffer();
    const top = await sharp(corner).stats();
    assert.ok(top.channels[0].mean > 200, `${size} has red on top`);
  }
});

test('photos are kept in three sizes, and a busy one stays light enough for a phone', async () => {
  const lamp = await readFile(new URL('../samples/photos/desk-lamp-1.jpg', import.meta.url));
  const { photos } = await post({}, [await photo(1200, 1600), lamp]);
  const sizes = {};
  for (const size of ['small', 'medium', 'large']) {
    const { width, height } = await sharp(await stored(photos[0][size])).metadata();
    sizes[size] = `${width}x${height}`;
  }
  assert.deepEqual(sizes, { small: '480x600', medium: '760x1013', large: '1200x1600' });
  // A very tall one is never wider in the middle size than in the large one.
  const tall = (await post({}, [await photo(800, 6000)])).photos[0];
  assert.deepEqual([tall.width, tall.height], [213, 1600]);
  assert.equal((await sharp(await stored(tall.medium)).metadata()).width, 213);
  assert.ok((await stored(photos[1].medium)).length <= 110 * 1024);
});

test('things that are not photos are refused', async () => {
  const script = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>');
  for (const bytes of [Buffer.from('just some text'), script, (await photo()).subarray(0, 300)]) {
    const answer = await seller.post('/api/listings', listingForm({}, [bytes]));
    assert.equal(answer.status, 400);
    assert.match(answer.body.fields.photos, /JPG/);
  }
});

test('a small file that opens into something enormous is refused, a big phone photo is not', async () => {
  const flat = { width: 3300, height: 3300, channels: 4, background: '#33669980' };
  const answer = await seller.post(
    '/api/listings',
    listingForm({}, [await sharp({ create: flat }).png().toBuffer()]),
  );
  assert.equal(answer.status, 400);
  assert.match(answer.body.fields.photos, /too big to open/);
  await post({}, [await photo(4032, 3024)]);
});

test('kinds of picture that need far more memory than their size are not opened', async () => {
  const flat = { width: 64, height: 64, channels: 3, background: '#336699' };
  for (const kind of ['avif', 'gif', 'tiff']) {
    const file = await sharp({ create: flat }).toFormat(kind).toBuffer();
    const answer = await seller.post('/api/listings', listingForm({}, [file]));
    assert.equal(answer.status, 400, kind);
    assert.match(answer.body.fields.photos, /isn’t a photo we can read/);
  }
});

test('an upload leaves nothing behind when the connection drops at its very end', async () => {
  // Big enough to be still on its way to the disk when the connection goes.
  const packed = new Response(listingForm({}, [Buffer.alloc(5 * 1024 * 1024, 7)]));
  const body = Buffer.from(await packed.arrayBuffer());
  const { host, port, origin } = new URL(site.url);
  const head = [
    'POST /api/listings HTTP/1.1',
    `Host: ${host}`,
    `Origin: ${origin}`,
    `Cookie: sid=${seller.jar.get('sid')}`,
    `Content-Type: ${packed.headers.get('content-type')}`,
    `Content-Length: ${body.length}`,
  ];
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write(Buffer.concat([Buffer.from(`${head.join('\r\n')}\r\n\r\n`), body]), () =>
          socket.destroy(),
        );
      });
      socket.once('close', resolve);
    });
  }
  await pause(300);
  await until(async () => !(await readdir(site.uploadDir)).length, 'the uploads to go');
});

test('text that no form would send is not held on to', async () => {
  const answer = await seller.post(
    '/api/listings',
    listingForm({ padding: 'x'.repeat(100_000) }, [await photo()]),
  );
  assert.equal(answer.status, 400);
  // A long description still hears what is wrong with it.
  const long = await seller.post(
    '/api/listings',
    listingForm({ description: 'क'.repeat(5000) }, [await photo()]),
  );
  assert.match(long.body.fields.description, /under 2000/);
});

test('uploads are cleared away once they have been dealt with', async () => {
  await post({}, [await photo(), await photo()]);
  await seller.post('/api/listings', listingForm({ title: '' }, [await photo()]));
  await seller.post('/api/listings', listingForm({}, [Buffer.from('not a photo')]));
  await until(async () => !(await readdir(site.uploadDir)).length, 'the uploads to go');
});

test('a sixth photo and a huge file are refused with a reason', async () => {
  const small = await photo(300, 300);
  const six = await seller.post('/api/listings', listingForm({}, Array(6).fill(small)));
  assert.equal(six.status, 400);
  assert.match(six.body.fields.photos, /five/i);
  const huge = await seller.post('/api/listings', listingForm({}, [Buffer.alloc(13_000_000)]));
  assert.equal(huge.status, 400);
  assert.match(huge.body.fields.photos, /12 MB/);
});

test('editing can keep, drop, reorder and add photos', async () => {
  const before = await post({}, [await photo(), await photo(), await photo()]);
  const [first, second, third] = before.photos;
  const files = await readdir(site.photoDir);
  assert.equal(files.filter((file) => file.startsWith(second.key)).length, 3);

  const form = listingForm(
    {
      title: 'Hero Sprint, new tyres',
      price: 2500,
      order: JSON.stringify([third.key, 'new', first.key]),
    },
    [await photo(900, 900)],
  );
  const { status, body } = await seller.patch(`/api/listings/${before.id}`, form);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.listing.title, 'Hero Sprint, new tyres');
  assert.equal(body.listing.price, 2500);
  const keys = body.listing.photos.map((item) => item.key);
  assert.equal(keys.length, 3);
  assert.deepEqual([keys[0], keys[2]], [third.key, first.key]);
  const now = await readdir(site.photoDir);
  assert.equal(now.filter((file) => file.startsWith(second.key)).length, 0);

  const none = await seller.patch(`/api/listings/${before.id}`, listingForm({ order: '[]' }));
  assert.equal(none.status, 400);
  const borrowed = await seller.patch(
    `/api/listings/${before.id}`,
    listingForm({ order: JSON.stringify(['someone-elses-photo']) }),
  );
  assert.equal(borrowed.status, 400);
});

test('nobody but the seller can change a listing', async () => {
  const listing = await post();
  const path = `/api/listings/${listing.id}`;
  const form = () =>
    listingForm({ title: 'Mine now', order: JSON.stringify([listing.photos[0].key]) });
  for (const [who, status] of [
    [buyer, 403],
    [site.visitor(), 401],
  ]) {
    assert.equal((await who.patch(path, form())).status, status);
    assert.equal((await who.post(`${path}/status`, { status: 'sold' })).status, status);
    assert.equal((await who.del(path)).status, status);
  }
  const { body } = await buyer.get(path);
  assert.equal(body.listing.title, 'Hero Sprint cycle');
  assert.equal(body.listing.status, 'available');
});

test('reserve, put back, sell: sold things leave the market but keep their page', async () => {
  const listing = await post({ title: 'Boat Rockerz headphones' });
  const path = `/api/listings/${listing.id}`;
  const inMarket = async () =>
    (await buyer.get('/api/listings?q=rockerz')).body.items.map((item) => item.status);

  await seller.post(`${path}/status`, { status: 'reserved' });
  assert.deepEqual(await inMarket(), ['reserved']);
  await seller.post(`${path}/status`, { status: 'available' });
  assert.deepEqual(await inMarket(), ['available']);
  const sold = await seller.post(`${path}/status`, { status: 'sold' });
  assert.equal(sold.body.listing.status, 'sold');
  assert.deepEqual(await inMarket(), []);

  assert.equal((await buyer.get(path)).body.listing.status, 'sold');
  const profile = await buyer.get(`/api/people/${seller.id}`);
  assert.ok(profile.body.sold.some((item) => item.id === listing.id));
  assert.ok(profile.body.selling.every((item) => item.id !== listing.id));
  assert.equal((await seller.post(`${path}/status`, { status: 'stolen' })).status, 400);
});

test('deleting removes the page and the photo files', async () => {
  const listing = await post();
  assert.equal((await seller.del(`/api/listings/${listing.id}`)).status, 200);
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).status, 404);
  const files = await readdir(site.photoDir);
  assert.equal(files.filter((file) => file.startsWith(listing.photos[0].key)).length, 0);
});

test('hidden listings are gone for everyone but their seller', async () => {
  const listing = await site.listing(seller, { title: 'Hidden thing', hidden: true });
  const path = `/api/listings/${listing.id}`;
  assert.equal((await buyer.get(path)).status, 404);
  assert.equal((await seller.get(path)).body.listing.hidden, true);
  assert.equal((await buyer.get('/api/listings?q=hidden+thing')).body.total, 0);
  const profile = await buyer.get(`/api/people/${seller.id}`);
  assert.equal(JSON.stringify(profile.body).includes('Hidden thing'), false);
  const mine = await seller.get('/api/me/listings');
  assert.ok(mine.body.items.some((item) => item.title === 'Hidden thing'));
});

test('saved things stay on the list when they sell and go when they are deleted', async () => {
  const listing = await post({ title: 'Save me' });
  const path = `/api/listings/${listing.id}`;
  const saved = async () => (await buyer.get('/api/me/saved')).body.items;
  assert.equal((await site.visitor().put(`${path}/save`)).status, 401);

  await buyer.put(`${path}/save`);
  await buyer.put(`${path}/save`);
  assert.deepEqual(
    (await saved()).map((item) => [item.title, item.status, item.saved]),
    [['Save me', 'available', true]],
  );
  assert.equal((await buyer.get(path)).body.listing.saved, true);
  assert.equal((await buyer.get('/api/listings?q=save+me')).body.items[0].saved, true);
  assert.equal((await seller.get(path)).body.listing.saved, false);

  await seller.post(`${path}/status`, { status: 'sold' });
  assert.equal((await saved())[0].status, 'sold');
  await buyer.del(`${path}/save`);
  assert.equal((await saved()).length, 0);
  await buyer.put(`${path}/save`);
  await seller.del(path);
  assert.equal((await saved()).length, 0);
});

test('odd ids are not found rather than crashed on', async () => {
  for (const id of ['1', 'undefined', '6b2c4a883b50eedbc8edbbf1', '%00', '__proto__']) {
    assert.equal((await buyer.get(`/api/listings/${id}`)).status, 404, id);
    assert.equal((await buyer.get(`/api/people/${id}`)).status, 404, id);
  }
});

test('public answers carry nothing private', async () => {
  const listing = await post();
  await User.updateOne({ _id: seller.id }, { blocked: [buyer.id] });
  const answers = await Promise.all([
    site.visitor().get(`/api/listings/${listing.id}`),
    site.visitor().get('/api/listings'),
    site.visitor().get('/api/listings/picks'),
    site.visitor().get(`/api/listings/${listing.id}/more`),
    site.visitor().get(`/api/people/${seller.id}`),
  ]);
  await User.updateOne({ _id: seller.id }, { blocked: [] });
  for (const { status, body } of answers) {
    assert.equal(status, 200);
    const text = JSON.stringify(body);
    assert.equal(text.includes('"nbh"'), false, 'usual pickup spot');
    for (const secret of [
      seller.email,
      'rohan@mnnit',
      'postKey',
      'blocked',
      'asswordHash',
      'search',
    ])
      assert.equal(text.includes(secret), false, secret);
  }
});
