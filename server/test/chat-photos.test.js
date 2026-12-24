import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { listingForm, pause, photo, startSite, until } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';
import { Message } from '../src/models/Message.js';

let site;
let admin;
let seller;
let buyer;
let outsider;
let listing;
let chat;
let small;
before(async () => {
  site = await startSite({ admins: ['admin@example.com'] });
  admin = await site.person({ name: 'Admin', email: 'admin@example.com' });
  small = await photo(120, 160);
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan Mishra' });
  buyer = await site.person({ name: 'Priya' });
  outsider = await site.person({ name: 'Kabir' });
  listing = await site.listing(seller, { title: 'Hero Sprint' });
  const answer = await write(buyer, `/api/listings/${listing.id}`, 'Is this still available?');
  chat = `/api/conversations/${answer.body.conversation}`;
});
after(() => site.stop());

let count = 0;
const next = () => `photo-${(count += 1)}`;
const write = (who, path, text) => who.post(`${path}/messages`, { text, clientId: next() });
function send(who, { files = [small], text, clientId = next(), to = chat, signal } = {}) {
  const form = new FormData();
  if (clientId) form.set('clientId', clientId);
  if (text !== undefined) form.set('text', text);
  for (const file of files)
    form.append('photos', new Blob([file], { type: 'image/jpeg' }), 'a.jpg');
  return who.post(`${to}/photos`, form, undefined, signal);
}
const sent = async (who, details) => {
  const { status, body } = await send(who, details);
  assert.equal(status, 201, JSON.stringify(body));
  return body.message;
};
const open = async (who) => (await who.get(chat)).body;
const kept = async () => (await readdir(site.photoDir).catch(() => [])).sort();
// Uploads are cleared away just after the answer.
const cleared = () =>
  until(async () => !(await readdir(site.uploadDir).catch(() => [])).length, 'the uploads to go');

test('a buyer can send photos once the seller has answered, a seller from the start', async () => {
  assert.equal((await open(buyer)).conversation.canSendPhotos, false);
  // Refused before anyone has looked at what it is, so nothing of it is stored either.
  const files = await kept();
  for (const file of [small, Buffer.from('not even a photo')]) {
    const { status, body } = await send(buyer, { files: [file] });
    assert.equal(status, 403);
    assert.match(body.error, /once Rohan has written back/);
  }
  await cleared();
  assert.deepEqual(await kept(), files);

  assert.equal((await open(seller)).conversation.canSendPhotos, true);
  await sent(seller);
  assert.equal((await open(buyer)).conversation.canSendPhotos, true);
  await sent(buyer);
});

test('someone who says they have one waits for a word back as well', async () => {
  const asker = await site.person({ name: 'Asha' });
  const { body } = await asker.post('/api/wanted', { title: 'Cycle' });
  const answer = await seller.post(`/api/wanted/${body.post.id}/answer`, { listing: listing.id });
  const to = `/api/conversations/${answer.body.conversation}`;
  assert.equal((await send(seller, { to })).status, 403);
  await write(asker, to, 'Can I see it?');
  await sent(seller, { to });
});

test('accepting an offer counts as an answer', async () => {
  const offer = await buyer.post(`${chat}/offers`, { amount: 90, clientId: next() });
  await seller.post(`${chat}/offers/${offer.body.message.id}/accept`);
  await sent(buyer);
});

test('both see it at once, and nobody else gets near it', async () => {
  const [his, hers, other] = [
    await site.tab(seller),
    await site.tab(buyer),
    await site.tab(outsider),
  ];
  const message = await sent(seller, { text: '  The chain  ', files: [await photo(900, 1200)] });
  assert.equal(message.kind, 'photo');
  assert.equal(message.text, 'The chain');
  const { medium, large, width, height, small: none } = message.photo;
  assert.deepEqual([width, height, none], [900, 1200, undefined]);
  for (const address of [medium, large]) {
    const picture = await sharp(Buffer.from(await (await fetch(site.url + address)).arrayBuffer()));
    assert.ok((await picture.metadata()).width <= 900);
  }
  for (const tab of [his, hers]) assert.deepEqual((await tab.hears('message')).message, message);
  assert.deepEqual((await open(buyer)).messages.at(-1), message);

  assert.equal((await send(outsider)).status, 404);
  assert.equal((await outsider.get(chat)).status, 404);
  assert.equal((await outsider.get(`${chat}/messages`)).status, 404);
  assert.equal((await send(site.visitor())).status, 401);
  await pause(50);
  assert.deepEqual(other.heard, []);
});

test('it says nothing about where and with what it was taken', async () => {
  const phone = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: '#0000ff' },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'PhoneMaker' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '25/1 29/1 30/1' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  assert.ok((await sharp(phone).metadata()).exif.includes('PhoneMaker'));
  const before = await kept();
  const message = await sent(seller, { files: [phone] });
  assert.deepEqual([message.photo.width, message.photo.height], [1200, 1600]);
  const files = (await kept()).filter((name) => !before.includes(name));
  assert.equal(files.length, 2);
  for (const name of files) {
    const bytes = await readFile(join(site.photoDir, name));
    const about = await sharp(bytes).metadata();
    assert.deepEqual([about.exif, about.orientation], [undefined, undefined]);
    assert.ok(about.height > about.width);
    assert.equal(bytes.includes('PhoneMaker'), false);
  }
});

test('sent again, or several times at once, it arrives once and leaves nothing lying about', async () => {
  const before = (await kept()).length;
  const clientId = next();
  const first = await sent(seller, { clientId, text: 'Look' });
  // A second try, after its answer got lost, may not even say the same.
  const again = await sent(seller, { clientId, text: 'Look here' });
  assert.deepEqual(again, first);
  assert.equal((await kept()).length, before + 2);

  const same = next();
  const answers = await Promise.all(
    Array.from({ length: 4 }, () => sent(seller, { clientId: same })),
  );
  assert.equal(new Set(answers.map(({ id }) => id)).size, 1);
  assert.equal((await kept()).length, before + 4);
  assert.equal(await Message.countDocuments({ clientId: same }), 1);
  assert.equal((await buyer.get('/api/me')).body.unread, 1);
  assert.equal((await open(buyer)).conversation.unread, 2);
  await cleared();
});

test('the inbox and the email say there is one, and the email has no picture in it', async () => {
  await sent(seller);
  const last = async () => (await buyer.get('/api/conversations')).body.items[0].last;
  assert.equal((await last()).text, 'Sent a photo');
  const email = await until(() => site.mailTo(buyer.email)[0], 'the email');
  assert.match(email.text, /Rohan Mishra sent you a photo about Hero Sprint/);
  assert.doesNotMatch(email.html, /<img|\/photos\//);
  await sent(seller, { text: 'Is this the size?' });
  assert.equal((await last()).text, 'Sent a photo: Is this the size?');
});

test('what is not exactly one photo is refused with a reason', async () => {
  const before = await kept();
  for (const [details, words] of [
    [{ files: [] }, /Pick a photo/],
    [{ files: [small, small] }, /one photo at a time/],
    [{ files: [Buffer.from('only text')] }, /JPG/],
    [{ text: 'a'.repeat(2001) }, /2000/],
    [{ clientId: '' }, /./],
  ]) {
    const { status, body } = await send(seller, details);
    assert.equal(status, 400, JSON.stringify(details));
    assert.match(JSON.stringify(body), words);
  }
  await cleared();
  assert.deepEqual(await kept(), before);
});

test('a closed chat takes none, and one that fails halfway leaves no picture behind', async (t) => {
  const before = await kept();
  await buyer.put(`/api/me/blocked/${seller.id}`);
  assert.equal((await send(seller)).status, 403);
  assert.equal((await send(buyer)).status, 403);
  assert.equal((await open(seller)).conversation.canSendPhotos, false);
  await buyer.del(`/api/me/blocked/${seller.id}`);

  t.mock.method(console, 'error', () => {});
  const create = t.mock.method(Message, 'create', async () => {
    throw new Error('No room, as the test asked');
  });
  assert.equal((await send(seller)).status, 500);
  create.mock.restore();
  assert.deepEqual(await kept(), before);
});

test('one that was stored keeps its picture, whatever goes wrong right after', async (t) => {
  t.mock.method(console, 'error', () => {});
  const update = t.mock.method(Conversation, 'findOneAndUpdate', async () => {
    throw new Error('Gone for a moment, as the test asked');
  });
  const clientId = next();
  assert.equal((await send(seller, { clientId })).status, 500);
  update.mock.restore();
  const message = await sent(seller, { clientId });
  for (const size of ['medium', 'large']) {
    assert.equal((await fetch(site.url + message.photo[size])).status, 200);
  }
  assert.equal((await open(buyer)).messages.at(-1).id, message.id);
});

test('thirty an hour is the most, and sending one again doesn’t count', async () => {
  const clientId = next();
  const first = await sent(seller, { clientId });
  for (let i = 0; i < 5; i += 1) assert.deepEqual(await sent(seller, { clientId }), first);
  for (let i = 0; i < 29; i += 1) await sent(seller);
  const { status, body } = await send(seller);
  assert.equal(status, 429);
  assert.match(body.error, /photos/);
  // The answer to one of them got lost. It has been sent all the same.
  assert.deepEqual(await sent(seller, { clientId }), first);
  assert.equal((await write(seller, chat, 'Words still work')).status, 201);
  await sent(buyer);
});

test('hanging up early doesn’t make room for more', async () => {
  // Bigger ones are being worked on, so these have to wait in line.
  const big = await photo(4000, 3000);
  let ahead = 6;
  const bigOnes = Array.from({ length: ahead }, async () => {
    const { status } = await outsider.post('/api/listings', listingForm({}, [big]));
    ahead -= 1;
    assert.equal(status, 201);
  });
  const waiting = async () => (await readdir(site.uploadDir).catch(() => [])).length;
  await until(async () => (await waiting()) === 6, 'the big ones to arrive');
  await pause(50);
  const calls = Array.from({ length: 30 }, () => new AbortController());
  const answers = calls.map(({ signal }) => send(seller, { signal }).catch(() => 'hung up'));
  await until(async () => (await waiting()) >= 30 + ahead, 'the small ones to arrive');
  await pause(100);
  for (const call of calls) call.abort();
  assert.deepEqual(await Promise.all(answers), Array(30).fill('hung up'));
  await Promise.all(bigOnes);
  assert.equal((await send(seller)).status, 429);
  await cleared();
});

test('the other one can report it, and an admin sees that photo and nothing else', async (t) => {
  const message = await sent(seller, { text: 'Between you and me' });
  const report = (who, id = message.id) =>
    who.post(`${chat}/photos/${id}/report`, { reason: 'rude', details: 'Not a cycle.' });
  assert.equal((await report(seller)).status, 400);
  assert.equal((await report(outsider)).status, 404);
  const words = (await open(buyer)).messages[0].id;
  assert.equal((await report(buyer, words)).status, 404);
  // Knowing its id is no use to anyone in another chat.
  const other = await write(outsider, `/api/listings/${listing.id}`, 'Me too');
  const elsewhere = `/api/conversations/${other.body.conversation}/photos/${message.id}/report`;
  assert.equal((await outsider.post(elsewhere, { reason: 'rude' })).status, 404);
  const remove = (who, id = message.id) => who.del(`/api/admin/photos/${id}`);
  // What nobody has reported is none of an admin's business.
  assert.equal((await remove(admin)).status, 404);
  assert.equal((await report(buyer)).status, 201);

  const reports = async () => (await admin.get('/api/admin/reports')).body.items;
  const [found] = (await reports()).filter(({ targetId }) => targetId === message.id);
  assert.equal(found.kind, 'photo');
  assert.equal(found.title, 'Photo about Hero Sprint');
  assert.equal(found.about.name, 'Rohan Mishra');
  assert.equal(found.photo.medium, message.photo.medium);
  assert.equal(JSON.stringify(found).includes('Between you'), false);

  assert.equal((await remove(buyer)).status, 404);
  // While the files can't be deleted it isn't gone, and an admin has to know that.
  const refused = t.mock.method(console, 'error', () => {});
  await chmod(site.photoDir, 0o555);
  const stuck = await remove(admin);
  await chmod(site.photoDir, 0o755);
  assert.equal(stuck.status, 502);
  assert.match(stuck.body.error, /Try again/);
  assert.equal(refused.mock.callCount(), 2);
  assert.equal((await open(buyer)).messages.at(-1).photo.key, message.photo.key);

  const [his, hers] = [await site.tab(seller), await site.tab(buyer)];
  assert.equal((await remove(admin)).status, 200);
  for (const tab of [his, hers]) await tab.hears('changed');
  const left = (await open(buyer)).messages.at(-1);
  assert.deepEqual([left.kind, left.photo, left.text], ['photo', null, 'Between you and me']);
  assert.equal((await fetch(site.url + message.photo.medium)).status, 404);
  const after = (await reports()).find(({ targetId }) => targetId === message.id);
  assert.deepEqual([after.gone, after.photo], [true, null]);
  assert.equal((await remove(admin)).status, 404);
  assert.equal((await report(buyer)).status, 404);
});

test('with an account go the photos it sent, and the chat says so', async () => {
  const before = await kept();
  const secret = { passwordHash: await bcrypt.hash('open sesame', 4) };
  const [he, she] = [await site.person(secret), await site.person(secret)];
  const { id } = await site.listing(he);
  const first = await write(she, `/api/listings/${id}`, 'Hi');
  const to = `/api/conversations/${first.body.conversation}`;
  await sent(he, { to, text: 'Mine' });
  const hers = await sent(she, { to });

  await he.del('/api/me', { password: 'open sesame' });
  const { messages } = (await she.get(to)).body;
  assert.deepEqual(
    messages.slice(1).map(({ photo: picture, text }) => [picture?.medium ?? null, text]),
    [
      [null, 'Mine'],
      [hers.photo.medium, ''],
    ],
  );
  assert.equal((await kept()).length, before.length + 2);
  await she.del('/api/me', { password: 'open sesame' });
  assert.deepEqual(await kept(), before);
});

test('one that is still on its way when the account closes stays nowhere', async () => {
  const before = await kept();
  const passwordHash = await bcrypt.hash('open sesame', 4);
  const big = await photo(1600, 2000);
  for (let i = 0; i < 8; i += 1) {
    const who = await site.person({ passwordHash });
    const { id } = await site.listing(who);
    const first = await write(buyer, `/api/listings/${id}`, 'Hi');
    const to = `/api/conversations/${first.body.conversation}`;
    await Promise.all([
      send(who, { to, files: [big] }),
      pause(i * 12).then(() => who.del('/api/me', { password: 'open sesame' })),
    ]);
    assert.deepEqual(await kept(), before, `closed after ${i * 12} ms`);
  }
});
