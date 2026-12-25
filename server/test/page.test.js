import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startSite } from './helpers.js';
import { Listing } from '../src/models/Listing.js';
import { Session } from '../src/models/Session.js';

let site;
let seller;
let listing;
before(async () => {
  site = await startSite({ url: 'https://living.example' });
  seller = await site.person({ name: 'Rohan <b>' });
  listing = await site.listing(seller, {
    title: 'Hero Sprint cycle',
    price: 120000,
    description: 'New brake wires last month.\nTyres are fine.',
  });
});
after(() => site.stop());

const page = (path) => site.visitor().get(path);
const tag = (html, name) =>
  html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];
const first = (html) =>
  JSON.parse(html.match(/<script type="application\/json" id="first">(.*?)<\/script>/s)[1]);

test('a shared listing shows its title, price, spot and photo', async () => {
  const { status, body, headers } = await page(`/item/${listing.id}`);
  assert.equal(status, 200);
  assert.match(headers.get('content-type'), /html/);
  assert.match(body, /<title>Hero Sprint cycle, ₹1,20,000 at Tilak<\/title>/);
  assert.equal(tag(body, 'og:title'), 'Hero Sprint cycle, ₹1,20,000 at Tilak');
  assert.match(tag(body, 'og:description'), /New brake wires last month\. Tyres are fine\./);
  assert.equal(tag(body, 'og:url'), `https://living.example/item/${listing.id}`);
  assert.match(tag(body, 'og:image'), /^https:\/\/living\.example\/photos\/[\w-]+\.jpg$/);
  assert.equal(tag(body, 'twitter:card'), 'summary_large_image');
  assert.equal(first(body).listing.listing.title, 'Hero Sprint cycle');
});

test('free and sold things say so', async () => {
  const free = await site.listing(seller, { title: 'Old notes', price: 0, spot: 'nbh' });
  assert.match((await page(`/item/${free.id}`)).body, /<title>Old notes, free at NBH<\/title>/);
  const sold = await site.listing(seller, { title: 'Kettle', status: 'sold' });
  assert.match((await page(`/item/${sold.id}`)).body, /<title>Kettle, sold<\/title>/);
});

test('something from a place that’s gone still opens, without saying where', async () => {
  const fan = await site.listing(seller, { title: 'Table fan', price: 700, spot: 'library' });
  const { status, body } = await page(`/item/${fan.id}`);
  assert.equal(status, 200);
  assert.match(body, /<title>Table fan, ₹700<\/title>/);
});

test('nothing in a listing can break out of the page', async () => {
  const nasty = await site.listing(seller, {
    title: '"><script>alert(1)</script>',
    description: '</script><img src=x onerror=alert(2)> \u2028 $& $1',
  });
  const { body } = await page(`/item/${nasty.id}`);
  assert.equal(body.includes('<script>alert(1)'), false);
  assert.equal(body.includes('<img src=x'), false);
  assert.match(tag(body, 'og:title'), /^&quot;&gt;&lt;script&gt;/);
  assert.equal(body.match(/<script/g).length, 3);
  assert.equal(
    first(body).listing.listing.description,
    '</script><img src=x onerror=alert(2)> \u2028 $& $1',
  );
});

test('missing, hidden and made-up pages answer 404', async () => {
  const hidden = await site.listing(seller, { title: 'Secret thing', hidden: true });
  for (const path of [
    `/item/${hidden.id}`,
    '/item/6b2c4a883b50eedbc8edbbf1',
    '/item/nonsense',
    '/people/nonsense',
    '/no/such/page',
  ]) {
    const { status, body } = await page(path);
    assert.equal(status, 404, path);
    assert.match(body, /<div id="root">/);
    assert.equal(body.includes('Secret thing'), false);
  }
});

test('only the built client is served', async () => {
  assert.equal((await page('/assets/app-1.js')).status, 200);
  assert.match((await page('/assets/app-1.js')).headers.get('cache-control'), /immutable/);
  for (const path of [
    '/package.json',
    '/server/src/app.js',
    '/.env',
    '/..%2f..%2fpackage.json',
    '/assets/..%2f..%2f..%2fpackage.json',
    '/assets/missing.js',
  ]) {
    const { status, body } = await page(path);
    assert.equal(status, 404, path);
    assert.equal(body.includes('workspaces'), false, path);
  }
});

test('scripts are sent already squeezed to browsers that can open them', async () => {
  const ask = (accept) =>
    fetch(`${site.url}/assets/app-1.js`, { headers: { 'accept-encoding': accept } });
  const squeezed = await ask('gzip, br');
  assert.equal(squeezed.headers.get('content-encoding'), 'br');
  assert.match(squeezed.headers.get('content-type'), /^text\/javascript/);
  assert.match(squeezed.headers.get('cache-control'), /immutable/);
  const plain = await ask('identity');
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.equal(await squeezed.text(), await plain.text());
});

test('the main photo is asked for before the app starts', async () => {
  const early = (html) => html.match(/<link rel="preload" as="image"[^>]*>/)?.[0];
  const shown = await page(`/item/${listing.id}`);
  const { medium, large } = first(shown.body).listing.listing.photo;
  assert.ok(early(shown.body).includes(`imagesrcset="${medium} 760w, ${large} 1200w"`));

  const home = await page('/');
  assert.ok(early(home.body).includes(first(home.body).picks.items[0].photo.medium));
  for (const path of ['/?q=cycle', '/about']) {
    assert.equal(early((await page(path)).body), undefined, path);
  }
});

test('the front page arrives with its listings and who is signed in', async () => {
  const { body, headers } = await seller.get('/?q=cycle&sort=low');
  const data = first(body);
  assert.equal(data.me.user.id, seller.id);
  assert.equal(data.market.search, 'q=cycle&sort=low');
  assert.equal(data.market.page.items[0].title, 'Hero Sprint cycle');
  assert.ok(data.picks.items.length);
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.equal(first((await page('/')).body).me.user, null);
});

test('with the database away people still get the site, which says what is wrong', async (t) => {
  t.mock.method(console, 'error', () => {});
  const away = async () => Promise.reject(new Error('No database, as the test asked'));
  t.mock.method(Listing, 'find', () => ({
    sort: () => ({ limit: away, skip: () => ({ limit: away }) }),
  }));
  t.mock.method(Session, 'findOne', () => ({ populate: away }));
  for (const who of [site.visitor(), seller]) {
    const { status, headers, body } = await who.get('/');
    assert.equal(status, 500);
    assert.match(headers.get('content-type'), /html/);
    assert.match(body, /<div id="root">/);
    assert.equal(body.includes('id="first"'), false);
    assert.equal(body.includes('as the test asked'), false);
  }
});

test('a quiet connection stays open for as long as a proxy may still use it', async () => {
  const { headers } = await page('/healthz');
  const [, seconds] = headers.get('keep-alive').match(/timeout=(\d+)/);
  assert.ok(seconds > 100, `closed after ${seconds} seconds`);
});

test('private pages ask not to be indexed, public ones do not', async () => {
  for (const path of ['/inbox', '/me/listings', '/signin', '/admin']) {
    assert.equal(tag((await page(path)).body, 'robots'), 'noindex', path);
  }
  for (const path of ['/', '/about', `/item/${listing.id}`]) {
    assert.equal(tag((await page(path)).body, 'robots'), undefined, path);
  }
});

test('the content policy allows the theme script and no other inline code', async () => {
  const { body, headers } = await page('/');
  const policy = headers.get('content-security-policy');
  const script = body.match(/<script>(.*?)<\/script>/s)[1];
  const hash = createHash('sha256').update(script).digest('base64');
  assert.ok(policy.includes(`script-src 'self' 'sha256-${hash}'`));
  assert.equal(policy.includes('unsafe'), false);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /connect-src 'self' wss:\/\/living\.example/);
  assert.match(headers.get('strict-transport-security'), /max-age/);
});
