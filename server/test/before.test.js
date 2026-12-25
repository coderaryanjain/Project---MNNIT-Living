import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { startGoogle } from './google.js';
import { DAY, photo, startSite } from './helpers.js';
import { hash } from '../src/lib/tokens.js';

// The live database was filled by the first version of the site. These are records the way that
// version stored them, and all of them have to go on working without anybody touching them.
const id = () => new mongoose.Types.ObjectId();
const ago = (days) => new Date(Date.now() - days * DAY);
const seller = id();
const buyer = id();
const [cycle, lamp] = [id(), id()];
const [chat, oldChat] = [id(), id()];
const password = 'kettle and books';

const person = (_id, name, email, more) => ({
  _id,
  name,
  email,
  passwordHash: bcrypt.hashSync(password, 4),
  course: '',
  year: null,
  spot: '',
  leavingOn: null,
  emailAlerts: true,
  wantedMailAt: null,
  blocked: [],
  suspended: false,
  sample: false,
  createdAt: ago(20),
  updatedAt: ago(20),
  __v: 0,
  ...more,
});
const listing = (_id, title, more) => ({
  _id,
  seller,
  title,
  price: 2800,
  category: 'cycles',
  condition: 'good',
  description: '',
  spot: 'tilak',
  photos: [{ key: '9048285cfda8bd86b9', width: 600, height: 800, color: '#c85838' }],
  status: 'available',
  hidden: false,
  paused: false,
  postKey: title,
  sample: false,
  freshUntil: ago(-30),
  search: ` ${title.toLowerCase()} cycles tilak b g hostel`,
  createdAt: ago(15),
  updatedAt: ago(15),
  __v: 0,
  ...more,
});
const conversation = (_id, about, title, more) => ({
  _id,
  listing: about,
  title,
  buyer,
  seller,
  last: { kind: 'text', text: 'Yes, still available.', from: seller, at: ago(9) },
  openOffer: null,
  soldAt: null,
  settled: false,
  counted: [],
  unread: { buyer: 1, seller: 0 },
  readAt: { buyer: ago(10), seller: ago(9) },
  alerted: { buyer: true, seller: false },
  createdAt: ago(10),
  updatedAt: ago(9),
  __v: 0,
  ...more,
});
const message = (conversation, from, text, at, more) => ({
  // Made from the time, because that's what puts the lines of a chat in order.
  _id: mongoose.Types.ObjectId.createFromTime(Math.floor(at / 1000)),
  conversation,
  from,
  kind: 'text',
  text,
  clientId: text,
  createdAt: at,
  __v: 0,
  ...more,
});

const offer = message(chat, buyer, 'Offered ₹2,500', ago(8), {
  kind: 'offer',
  offer: { amount: 2500, status: 'open' },
});
const stored = {
  users: [
    person(seller, 'Rohan Mishra', 'seller@example.com'),
    person(buyer, 'Priya Verma', 'made.up.buyer@mnnit.ac.in', {
      collegeEmail: 'made.up.buyer@mnnit.ac.in',
    }),
  ],
  sessions: [
    { _id: id(), user: buyer, tokenHash: hash('from-before'), expiresAt: ago(-25), __v: 0 },
  ],
  listings: [
    listing(cycle, 'Hero Sprint'),
    listing(lamp, 'Lamp', { status: 'sold', updatedAt: ago(3) }),
  ],
  conversations: [
    conversation(chat, cycle, 'Hero Sprint', { openOffer: offer._id }),
    conversation(oldChat, lamp, 'Lamp', { soldAt: ago(3), settled: true }),
  ],
  messages: [
    message(chat, buyer, 'Is this still available?', ago(10)),
    message(chat, seller, 'Yes, still available.', ago(9)),
    offer,
    message(oldChat, buyer, 'Is the lamp gone?', ago(5)),
    message(oldChat, seller, 'marked it as sold', ago(3), { kind: 'note' }),
  ],
};

let google;
let site;
let hers;
let his;
before(async () => {
  google = await startGoogle();
  site = await startSite({ google: google.settings, admins: ['admin@example.com'] });
  for (const [name, records] of Object.entries(stored)) {
    await mongoose.connection.db.collection(name).insertMany(records);
  }
  hers = site.visitor();
  hers.jar.set('sid', 'from-before');
  his = site.visitor();
});
after(async () => {
  await google.stop();
  await site.stop();
});

test('what happened before counts in the numbers, by the nearest date there is', async () => {
  const admin = await site.person({ email: 'admin@example.com', createdAt: ago(20) });
  const { body } = await admin.get('/api/admin/numbers');
  const line = ({ key, all, week, rupees }) => [key, all, week, ...Object.values(rupees ?? {})];
  assert.deepEqual(body.numbers.map(line), [
    ['people', 3, 0],
    ['verified', 1, 0],
    ['up', 1, 0],
    ['posted', 2, 0],
    ['sold', 1, 1, 2800, 2800],
    ['chats', 2, 0],
    ['offers', 0, 0],
    ['wanted', 0, 0],
  ]);
});

test('people are still signed in, and their passwords still work', async () => {
  const { user, unread } = (await hers.get('/api/me')).body;
  assert.deepEqual([user.name, user.verified, user.hasPassword], ['Priya Verma', true, true]);
  assert.equal(unread, 2);
  const answer = await his.post('/api/auth/signin', { email: 'seller@example.com', password });
  assert.equal(answer.status, 200);
});

test('an account from before is found by Google too', async () => {
  google.be({ email: 'seller@example.com' });
  const browser = site.visitor();
  const { headers } = await browser.get('/api/auth/google');
  const { pathname, search } = new URL(google.sayYes(headers.get('location')));
  await browser.get(pathname + search);
  assert.equal((await browser.get('/api/me')).body.user.id, String(seller));
});

test('chats open and go on, offers included', async () => {
  const { body } = await hers.get(`/api/conversations/${chat}`);
  assert.deepEqual(
    body.messages.map(({ kind, text }) => [kind, text]),
    [
      ['text', 'Is this still available?'],
      ['text', 'Yes, still available.'],
      ['offer', 'Offered ₹2,500'],
    ],
  );
  const path = `/api/conversations/${chat}`;
  const answer = await hers.post(`${path}/messages`, { text: 'Hello again', clientId: 'new' });
  assert.equal(answer.status, 201);
  // He has written in it, so she can send photos now.
  assert.equal(body.conversation.canSendPhotos, true);
  const form = new FormData();
  form.set('clientId', 'photo');
  form.append('photos', new Blob([await photo(120, 160)]), 'a.jpg');
  assert.equal((await hers.post(`${path}/photos`, form)).status, 201);
  assert.equal((await his.post(`${path}/offers/${offer._id}/accept`)).status, 200);
  assert.equal((await his.get(`/api/listings/${cycle}`)).body.listing.status, 'reserved');
  assert.equal((await hers.get(`/api/conversations/${oldChat}`)).body.messages.length, 2);
});

test('listings from before are in the market and can be edited', async () => {
  const { items } = (await site.visitor().get('/api/listings')).body;
  assert.deepEqual(
    items.map(({ title }) => title),
    ['Hero Sprint'],
  );
  const { status, body } = await his.post(`/api/listings/${cycle}/status`, {
    status: 'available',
  });
  assert.equal(status, 200, JSON.stringify(body));
});
