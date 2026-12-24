import { isObjectIdOrHexString } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { sendAlert } from './budget.js';
import { notFound, Problem } from './errors.js';
import { visible } from './market.js';
import { chatView, messageView } from './views.js';

const PAGE = 40;

export const other = { buyer: 'seller', seller: 'buyer' };
export const roleOf = (chat, user) => (chat.buyer.equals(user._id) ? 'buyer' : 'seller');

const takesPart = (user) => ({ $or: [{ buyer: user._id }, { seller: user._id }] });
const started = { 'last.at': { $ne: null } };

const reasons = {
  deleted: 'This account was deleted, so nobody will read this.',
  suspended: 'This account is suspended, so messages are off.',
  'you-blocked': 'You’ve blocked this person. Unblock them to write again.',
  blocked: 'You can’t send messages in this chat.',
};

export function closedFor(reader, person) {
  if (!person) return 'deleted';
  if (person.suspended) return 'suspended';
  if (reader.blocked.includes(person._id)) return 'you-blocked';
  if (person.blocked.includes(reader._id)) return 'blocked';
  return '';
}

export async function findChat(id, reader) {
  const chat = await Conversation.findOne({ _id: id, ...takesPart(reader) });
  if (!chat) throw notFound('chat');
  return chat;
}

export async function showChats(site, chats, reader) {
  const sold = chats.filter((chat) => chat.soldAt).map((chat) => chat._id);
  const [people, listings, reviewed] = await Promise.all([
    User.find({ _id: { $in: chats.map((chat) => chat[other[roleOf(chat, reader)]]) } }),
    Listing.find({ _id: { $in: chats.map((chat) => chat.listing) }, ...visible }),
    sold.length
      ? Review.find({ conversation: { $in: sold }, from: reader._id }).distinct('conversation')
      : [],
  ]);
  const done = new Set(reviewed.map(String));
  const byId = new Map([...people, ...listings].map((item) => [String(item._id), item]));
  return chats.map((chat) => {
    const role = roleOf(chat, reader);
    const person = byId.get(String(chat[other[role]]));
    const listing = byId.get(String(chat.listing));
    return chatView(site, chat, {
      role,
      person,
      listing,
      closed: closedFor(reader, person),
      reviewed: done.has(String(chat._id)),
    });
  });
}

export async function inbox(site, reader) {
  const chats = await Conversation.find({ ...takesPart(reader), ...started })
    .sort({ 'last.at': -1 })
    .limit(300);
  return { items: await showChats(site, chats, reader), unread: await unreadFor(reader._id) };
}

// How many chats have something new in them.
export const unreadFor = (user) =>
  Conversation.countDocuments({
    $or: [
      { buyer: user, 'unread.buyer': { $gt: 0 } },
      { seller: user, 'unread.seller': { $gt: 0 } },
    ],
  });

export async function history(site, chat, before) {
  if (before && !isObjectIdOrHexString(before)) throw notFound('message');
  const found = await Message.find({
    conversation: chat._id,
    ...(before && { _id: { $lt: before } }),
  })
    .sort({ _id: -1 })
    .limit(PAGE + 1);
  const page = found.slice(0, PAGE).reverse();
  const messages = page.map((message) => messageView(site, message));
  return { messages, earlier: found.length > PAGE };
}

export async function chatAbout(listing, buyer) {
  const pair = { listing: listing._id, buyer: buyer._id };
  const start = { seller: listing.seller._id, title: listing.title };
  try {
    return await Conversation.findOneAndUpdate(
      pair,
      { $setOnInsert: start },
      { upsert: true, returnDocument: 'after' },
    );
  } catch (error) {
    // Two first messages at once: the other one made it.
    if (error.code === 11000) return Conversation.findOne(pair);
    throw error;
  }
}

export async function refuseIfClosed(reader, personId) {
  const person = await User.findById(personId);
  const closed = closedFor(reader, person);
  if (closed) throw new Problem(403, reasons[closed]);
  return person;
}

// What the list of chats says about a message.
const inShort = ({ kind, text }) =>
  kind === 'photo' ? `Sent a photo${text && `: ${text}`}` : text;

// `says` is the line for the email when it isn't simply something they wrote.
export async function sendMessage(site, chat, sender, { says, ...content }) {
  const from = roleOf(chat, sender);
  const to = other[from];
  const person = await refuseIfClosed(sender, chat[to]);

  const same = { conversation: chat._id, from: sender._id, clientId: content.clientId };
  let message;
  let again = false;
  try {
    message = await Message.create({ ...content, ...same });
  } catch (error) {
    if (error.code !== 11000) throw error;
    message = await Message.findOne(same);
    again = true;
  }

  // Sent again after a lost connection, it finds itself counted already. Unless the server
  // stopped right after storing it: then this is what gets it into the inbox.
  const { _id, kind, text, createdAt: at } = message;
  const before = await Conversation.findOneAndUpdate(
    {
      _id: chat._id,
      counted: { $ne: _id },
      // Only the last few are remembered there. Anything older than the newest line is long in.
      ...(again && { $or: [{ 'last.at': null }, { 'last.at': { $lt: at } }] }),
    },
    {
      ...(kind === 'offer' && { openOffer: _id }),
      last: { kind, text: inShort(message), from: sender._id, at },
      // Whoever writes has read what came before. A note can come from another page.
      ...(kind !== 'note' && {
        [`unread.${from}`]: 0,
        [`readAt.${from}`]: at,
        [`alerted.${from}`]: false,
      }),
      $inc: { [`unread.${to}`]: 1 },
      $push: { counted: { $each: [_id], $slice: -20 } },
    },
  );
  if (!before) return message;
  if (kind === 'offer' && before.openOffer) {
    await Message.updateOne(
      { _id: before.openOffer, 'offer.status': 'open' },
      { 'offer.status': 'replaced' },
    );
  }
  for (const user of [sender._id, person._id]) {
    site.live.tell(user, 'message', {
      conversation: String(chat._id),
      message: messageView(site, message),
      unread: await unreadFor(user),
    });
  }
  site.afterwards(emailIfAway(site, chat, { sender, person, role: to, text, says }));
  return message;
}

// One email per chat until they come back and read it.
async function emailIfAway(site, chat, { sender, person, role, text, says }) {
  if (!person.emailAlerts || person.sample || site.live.isHere(person._id)) return;
  const alerted = `alerted.${role}`;
  const claim = await Conversation.updateOne(
    { _id: chat._id, [alerted]: false },
    { [alerted]: true },
  );
  if (!claim.modifiedCount) return;
  const about = { from: sender.name, title: chat.title, text, says, chat: chat._id };
  let sent = false;
  try {
    sent = await sendAlert(sender._id, () => site.mail.newMessage(person.email, about));
  } finally {
    // The next message tries again.
    if (!sent) await Conversation.updateOne({ _id: chat._id }, { [alerted]: false });
  }
}

export async function markRead(site, chat, reader) {
  const role = roleOf(chat, reader);
  const now = new Date();
  await Conversation.updateOne(
    { _id: chat._id },
    { [`unread.${role}`]: 0, [`readAt.${role}`]: now, [`alerted.${role}`]: false },
  );
  const id = String(chat._id);
  site.live.tell(chat[other[role]], 'read', { id, seenAt: now });
  const unread = await unreadFor(reader._id);
  site.live.tell(reader._id, 'cleared', { id, unread });
  return unread;
}

// Something about these chats changed, so whoever has one open should look again.
async function tell(site, where, more) {
  for (const chat of await Conversation.find(where)) {
    const change = { id: String(chat._id), ...more };
    for (const user of [chat.buyer, chat.seller]) site.live.tell(user, 'changed', change);
  }
}
export const tellChats = (site, listing) => tell(site, { listing });
export const tellBoth = (site, chat, more) => tell(site, { _id: chat }, more);

export async function passTyping(site, userId, id) {
  if (!isObjectIdOrHexString(id)) return;
  const typist = await User.findById(userId);
  const chat = typist && (await Conversation.findOne({ _id: id, ...takesPart(typist) }));
  if (!chat) return;
  const person = await User.findById(chat[other[roleOf(chat, typist)]]);
  if (!closedFor(typist, person)) site.live.tell(person._id, 'typing', { id: String(chat._id) });
}
