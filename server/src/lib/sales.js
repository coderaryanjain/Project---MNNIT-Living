import { isObjectIdOrHexString } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { other, roleOf, tellChats } from './chats.js';
import { freshUntil } from './dates.js';
import { Problem } from './errors.js';
import { tryNote } from './notes.js';
import { personView, reviewView } from './views.js';

const started = { 'last.at': { $ne: null } };

// Everyone who has written about a listing. Whoever it's reserved for comes first.
export async function buyersOf(listing) {
  const chats = await Conversation.find({ listing: listing._id, ...started })
    .sort({ 'last.at': -1 })
    .populate('buyer');
  const people = chats
    .filter((chat) => chat.buyer)
    .map(({ buyer }) => ({
      ...personView(buyer),
      deal: Boolean(listing.deal?.buyer.equals(buyer._id)),
    }));
  return people.sort((a, b) => b.deal - a.deal);
}

// `buyerId` only counts for a sale. It's empty when the buyer isn't on the site.
export async function changeStatus(site, listing, seller, status, buyerId) {
  if (await Review.exists({ listing: listing._id })) {
    throw new Problem(409, 'Someone has already said how it went, so this stays sold.');
  }
  const chat = status === 'sold' && buyerId ? await chatWith(listing, buyerId) : null;
  const before = await Conversation.findOne({ listing: listing._id, soldAt: { $ne: null } });
  const promisedTo = listing.deal?.buyer ?? before?.buyer;

  listing.status = status;
  if (status === 'available') listing.deal = undefined;
  if (status !== 'sold') listing.freshUntil = freshUntil(listing);
  await listing.save();
  await Conversation.updateMany(
    { listing: listing._id, _id: { $ne: chat?._id }, soldAt: { $ne: null } },
    { soldAt: null },
  );

  if (chat && !chat.soldAt) {
    await Conversation.updateOne({ _id: chat._id }, { soldAt: new Date() });
    await tryNote(site, chat, seller, {
      text: 'marked it as sold',
      says: `${seller.name} marked ${chat.title} as sold to you. You can say how it went in the chat.`,
    });
  }
  if (status === 'available' && promisedTo) {
    const theirs = await Conversation.findOne({ listing: listing._id, buyer: promisedTo });
    if (theirs) {
      await tryNote(site, theirs, seller, {
        text: 'put it back up for sale',
        says: `${seller.name} put ${theirs.title} back up for sale.`,
      });
    }
  }
  await tellChats(site, listing._id);
}

async function chatWith(listing, buyer) {
  const chat =
    isObjectIdOrHexString(buyer) &&
    (await Conversation.findOne({ listing: listing._id, buyer, ...started }));
  if (!chat) throw new Problem(400, 'Pick someone who wrote to you about it.');
  return chat;
}

export async function addReview(site, chat, reader, { good, text }) {
  if (!chat.soldAt) throw new Problem(409, 'There’s no sale to talk about here.');
  const about = chat[other[roleOf(chat, reader)]];
  if (!(await User.exists({ _id: about }))) throw new Problem(409, 'That account was deleted.');
  const { listing, _id: conversation } = chat;
  try {
    await Review.create({ listing, conversation, from: reader._id, about, good, text });
  } catch (error) {
    if (error.code === 11000) throw new Problem(409, 'You’ve already said how it went.');
    throw error;
  }
  site.live.tell(reader._id, 'changed', { id: String(conversation) });
}

// Counted by person, so trading twice with a friend doesn't look like two people.
export async function reviewsOf(person) {
  const all = await Review.find({ about: person, removed: false })
    .sort({ createdAt: -1, _id: -1 })
    .populate('from');
  const latest = new Map();
  for (const { _id, from, good } of all) {
    const who = String(from?._id ?? _id);
    if (!latest.has(who)) latest.set(who, good);
  }
  return {
    good: [...latest.values()].filter(Boolean).length,
    total: latest.size,
    items: all
      .filter((review) => review.text)
      .slice(0, 50)
      .map(reviewView),
  };
}
