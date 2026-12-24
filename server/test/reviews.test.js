import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { startSite, until } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';
import { Review } from '../src/models/Review.js';
import { User } from '../src/models/User.js';

let site;
let admin;
let seller;
let buyer;
let rival;
let listing;
let chat;
let rivalChat;
before(async () => {
  site = await startSite({ admins: ['admin@example.com'] });
  admin = await site.person({ name: 'Admin', email: 'admin@example.com' });
});
beforeEach(async () => {
  seller = await site.person({ name: 'Rohan' });
  buyer = await site.person({ name: 'Priya' });
  rival = await site.person({ name: 'Kabir' });
  listing = await site.listing(seller, { title: 'Hero Sprint', price: 2800 });
  chat = await ask(buyer);
  rivalChat = await ask(rival);
});
after(() => site.stop());

async function ask(who, thing = listing) {
  const { body } = await who.post(`/api/listings/${thing.id}/messages`, {
    text: 'Still there?',
    clientId: `hi-${who.id}`,
  });
  return `/api/conversations/${body.conversation}`;
}
const mark = (status, person, thing = listing) =>
  seller.post(`/api/listings/${thing.id}/status`, {
    status,
    ...(person !== undefined && { buyer: person && person.id }),
  });
const review = (who, path, details = {}) => who.post(`${path}/review`, { good: true, ...details });
const sale = async (who, path) => (await who.get(path)).body.conversation.sale;
const profile = async (person) => (await site.visitor().get(`/api/people/${person.id}`)).body;

test('putting a sold thing back up tells whoever it was sold to', async () => {
  await rival.post(`/api/listings/${listing.id}/offers`, { amount: 2500, clientId: 'o' });
  const offer = (await seller.get(rivalChat)).body.messages.at(-1).id;
  await seller.post(`${rivalChat}/offers/${offer}/accept`);
  await mark('sold', buyer);
  const lines = async (who, path) =>
    (await who.get(path)).body.messages.filter(({ kind }) => kind === 'note').map((m) => m.text);
  assert.deepEqual(await lines(rival, rivalChat), ['accepted ₹2,500', 'sold it to someone else']);
  await mark('available');
  assert.deepEqual(await lines(buyer, chat), ['marked it as sold', 'put it back up for sale']);
  assert.equal((await lines(rival, rivalChat)).length, 2);
});

test('a sale to two people at once can still be undone', async () => {
  await mark('sold', buyer);
  // What two requests at the same moment leave behind.
  await Conversation.updateOne({ listing: listing.id, buyer: rival.id }, { soldAt: new Date() });
  assert.equal((await mark('available')).status, 200);
  assert.equal((await review(buyer, chat)).status, 409);
  assert.equal((await review(rival, rivalChat)).status, 409);
  assert.equal((await mark('sold', rival)).status, 200);
  assert.equal((await review(rival, rivalChat)).status, 201);
});

test('of an undo and a review at the same moment, only one goes through', async () => {
  for (let i = 0; i < 12; i += 1) {
    const thing = await site.listing(seller, { title: `Thing ${i}`, price: 100 });
    const talk = await ask(buyer, thing);
    await mark('sold', buyer, thing);
    const answers = await Promise.all([mark('available', undefined, thing), review(buyer, talk)]);
    const [undone, reviewed] = answers.map(({ status }) => status < 300);
    assert.notEqual(undone, reviewed, `round ${i}`);
  }
});

test('the seller can see who asked, and nobody else can', async () => {
  const path = `/api/listings/${listing.id}/buyers`;
  await rival.post(`/api/listings/${listing.id}/offers`, { amount: 2500, clientId: 'o' });
  const { body } = await seller.get(path);
  assert.deepEqual(body.people.map((person) => person.name).sort(), ['Kabir', 'Priya']);
  assert.equal(JSON.stringify(body).includes('@'), false);
  assert.equal((await buyer.get(path)).status, 403);
  assert.equal((await site.visitor().get(path)).status, 401);
});

test('a sale to someone from the chats asks both of them, once, in that chat', async () => {
  assert.equal(await sale(buyer, chat), null);
  assert.equal((await mark('sold', buyer)).status, 200);
  for (const who of [buyer, seller]) assert.deepEqual(await sale(who, chat), { reviewed: false });
  assert.equal(await sale(rival, rivalChat), null);
  assert.equal(await sale(seller, rivalChat), null);

  const { messages } = (await buyer.get(chat)).body;
  assert.deepEqual([messages.at(-1).kind, messages.at(-1).text], ['note', 'marked it as sold']);
  const email = await until(() => site.mailTo(buyer.email).at(-1), 'an email');
  assert.match(email.text, /Rohan marked Hero Sprint as sold to you/);

  assert.equal((await review(buyer, chat, { text: ' As described. ' })).status, 201);
  assert.deepEqual(await sale(buyer, chat), { reviewed: true });
  assert.deepEqual(await sale(seller, chat), { reviewed: false });
  assert.equal((await review(seller, chat)).status, 201);
});

test('no review before a sale, for a sale to someone else, or by an outsider', async () => {
  assert.equal((await review(buyer, chat)).status, 409);
  await mark('sold', null);
  for (const who of [buyer, seller]) assert.equal((await review(who, chat)).status, 409);
  await mark('available');
  await mark('sold', buyer);
  assert.equal((await review(rival, rivalChat)).status, 409);
  assert.equal((await review(seller, rivalChat)).status, 409);
  assert.equal((await review(rival, chat)).status, 404);
  assert.equal((await review(site.visitor(), chat)).status, 401);
  assert.equal(await Review.countDocuments({ listing: listing.id }), 0);
});

test('the buyer has to be someone from its chats', async () => {
  const stranger = await site.person();
  for (const person of [stranger, seller, { id: 'nonsense' }, { id: { $ne: null } }]) {
    assert.equal((await mark('sold', person)).status, 400);
  }
  assert.equal((await buyer.get(`/api/listings/${listing.id}`)).body.listing.status, 'available');
});

test('one review each, even when it is sent twice at once', async () => {
  await mark('sold', buyer);
  const answers = await Promise.all([1, 2, 3].map(() => review(buyer, chat)));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409, 409]);
  assert.equal(await Review.countDocuments({ listing: listing.id }), 1);
});

test('silly reviews are refused', async () => {
  await mark('sold', buyer);
  for (const details of [{ good: 'yes' }, { good: null }, { text: 'x'.repeat(141) }]) {
    assert.equal((await review(buyer, chat, details)).status, 400, JSON.stringify(details));
  }
});

test('a sale can be undone until someone has reviewed it, and then it stays', async () => {
  await mark('sold', buyer);
  await mark('available');
  assert.equal(await sale(buyer, chat), null);
  assert.equal((await review(buyer, chat)).status, 409);

  await mark('sold', buyer);
  await mark('sold', rival);
  assert.equal(await sale(buyer, chat), null);
  assert.deepEqual(await sale(rival, rivalChat), { reviewed: false });

  await review(rival, rivalChat, { good: false });
  for (const [status, person] of [['available'], ['reserved'], ['sold', buyer], ['sold', null]]) {
    const answer = await mark(status, person);
    assert.equal(answer.status, 409, status);
    assert.match(answer.body.error, /already said how it went/);
  }
});

test('deleting the listing does not get anyone out of a review', async () => {
  await mark('sold', buyer);
  await seller.del(`/api/listings/${listing.id}`);
  assert.deepEqual(await sale(buyer, chat), { reviewed: false });
  assert.equal((await review(buyer, chat, { good: false, text: 'Brakes failed.' })).status, 201);
  assert.equal((await profile(seller)).reviews.total, 1);
});

test('a profile counts people and shows their lines, and says nothing before the first', async () => {
  assert.deepEqual((await profile(seller)).reviews, { good: 0, total: 0, items: [] });
  await mark('sold', buyer);
  await review(buyer, chat, { text: 'Exactly as described.' });

  // The same two people trade again. That's still one person.
  const lamp = await site.listing(seller, { title: 'Lamp' });
  const again = await ask(buyer, lamp);
  await mark('sold', buyer, lamp);
  await review(buyer, again, { text: 'Good again.' });
  const fan = await site.listing(seller, { title: 'Fan' });
  const other = await ask(rival, fan);
  await mark('sold', rival, fan);
  await review(rival, other, { good: false });

  const { reviews } = await profile(seller);
  assert.deepEqual([reviews.good, reviews.total], [1, 2]);
  assert.deepEqual(
    reviews.items.map((item) => [item.from.name, item.good, item.text]),
    [
      ['Kabir', false, ''],
      ['Priya', true, 'Good again.'],
      ['Priya', true, 'Exactly as described.'],
    ],
  );
  const text = JSON.stringify(reviews);
  for (const secret of [buyer.email, 'Hero Sprint', listing.id]) {
    assert.equal(text.includes(secret), false, secret);
  }
});

test('a review can be reported, and an admin can remove it', async () => {
  await mark('sold', buyer);
  await review(buyer, chat, { good: false, text: 'Total liar.' });
  const [{ id }] = (await profile(seller)).reviews.items;
  assert.equal((await buyer.post(`/api/reviews/${id}/report`, { reason: 'rude' })).status, 400);
  assert.equal((await seller.post(`/api/reviews/${id}/report`, { reason: 'rude' })).status, 201);

  const report = async () =>
    (await admin.get('/api/admin/reports')).body.items.find((item) => item.targetId === id);
  const entry = await report();
  assert.deepEqual(
    [entry.kind, entry.title, entry.about.name, entry.gone],
    ['review', 'Total liar.', 'Priya', false],
  );
  assert.equal((await seller.del(`/api/admin/reviews/${id}`)).status, 404);
  assert.equal((await admin.del(`/api/admin/reviews/${id}`)).status, 200);
  assert.equal((await report()).gone, true);
  assert.equal((await profile(seller)).reviews.total, 0);
  // Removed doesn't mean it can be written again.
  assert.equal((await review(buyer, chat, { text: 'Total liar.' })).status, 409);
});

test('a bad review without a word can be seen, reported and removed too', async () => {
  await mark('sold', buyer);
  await review(seller, chat, { good: false });
  await review(buyer, chat);
  assert.deepEqual((await profile(seller)).reviews.items, []);
  const [{ id, text, from }] = (await profile(buyer)).reviews.items;
  assert.deepEqual([text, from.name], ['', 'Rohan']);
  assert.equal((await buyer.post(`/api/reviews/${id}/report`, { reason: 'other' })).status, 201);
  const [entry] = (await admin.get('/api/admin/reports')).body.items.slice(-1);
  assert.deepEqual([entry.targetId, entry.title], [id, 'Said it didn’t go well']);
  await admin.del(`/api/admin/reviews/${id}`);
  assert.equal((await profile(buyer)).reviews.total, 0);
});

test('when someone deletes their account, reviews of them go and theirs lose the name', async () => {
  await mark('sold', buyer);
  await review(buyer, chat, { text: 'Kept as it was.' });
  await review(seller, chat, { text: 'Paid on time.' });
  await User.updateOne({ _id: buyer.id }, { passwordHash: await bcrypt.hash('open sesame', 4) });
  await buyer.del('/api/me', { password: 'open sesame' });

  assert.equal(await Review.countDocuments({ about: buyer.id }), 0);
  const { reviews } = await profile(seller);
  assert.equal(reviews.total, 1);
  assert.deepEqual(
    [reviews.items[0].text, reviews.items[0].from.name, reviews.items[0].from.id],
    ['Kept as it was.', 'Deleted account', null],
  );
});
