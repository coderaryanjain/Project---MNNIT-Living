import { isObjectIdOrHexString } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { other, roleOf, tellChats } from './chats.js';
import { freshUntil } from './dates.js';
import { Problem } from './errors.js';
import { tryNote } from './notes.js';
import { saleOf } from './tally.js';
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
  const chat = status === 'sold' && buyerId ? await chatWith(listing, buyerId) : null;
  // Normally one at most, but two requests at the same moment can name two buyers.
  const sold = { listing: listing._id, _id: { $ne: chat?._id }, soldAt: { $ne: null } };
  const before = await Conversation.find(sold);
  // A first review settles the same chat, so of an undo and a review only one gets through.
  if (!before.some((other) => other.settled)) {
    await Conversation.updateMany({ ...sold, settled: false }, { soldAt: null });
  }
  if (await Conversation.exists(sold)) {
    throw new Problem(409, 'Someone has already said how it went, so this stays sold.');
  }
  const promisedTo = listing.deal?.buyer;
  const kept = chat && promisedTo?.equals(chat.buyer);
  await Listing.updateOne(
    { _id: listing._id },
    {
      status,
      ...(status === 'sold'
        ? whichSale(listing, kept ? listing.deal.price : listing.price)
        : { freshUntil: freshUntil(listing) }),
      $unset: {
        ...(status !== 'reserved' && { deal: 1 }),
        ...(status !== 'sold' && { soldAt: 1, soldFor: 1 }),
      },
    },
  );

  const tell = async (buyer, text, says) => {
    const theirs = await Conversation.findOne({ listing: listing._id, buyer });
    if (theirs) await tryNote(site, theirs, seller, { text, says: `${seller.name} ${says}` });
  };
  if (chat && !chat.soldAt) {
    await Conversation.updateOne({ _id: chat._id }, { soldAt: new Date() });
    await tell(
      chat.buyer,
      'marked it as sold',
      `marked ${listing.title} as sold to you. You can say how it went in the chat.`,
    );
  }
  if (status === 'sold' && promisedTo && !promisedTo.equals(chat?.buyer)) {
    await tell(promisedTo, 'sold it to someone else', `sold ${listing.title} to someone else.`);
  }
  if (status === 'available') {
    const buyers = before.length ? before.map(({ buyer }) => buyer) : [promisedTo].filter(Boolean);
    for (const buyer of buyers) {
      await tell(buyer, 'put it back up for sale', `put ${listing.title} back up for sale.`);
    }
  }
  await tellChats(site, listing._id);
}

// Saying later who bought it doesn't change when that was, nor what was paid.
const whichSale = (listing, paid) =>
  listing.status === 'sold' ? saleOf(listing) : { soldAt: new Date(), soldFor: paid };

async function chatWith(listing, buyer) {
  const chat =
    isObjectIdOrHexString(buyer) &&
    (await Conversation.findOne({ listing: listing._id, buyer, ...started }));
  if (!chat) throw new Problem(400, 'Pick someone who wrote to you about it.');
  return chat;
}

export async function addReview(site, chat, reader, { good, text }) {
  const { listing, _id: conversation } = chat;
  const about = chat[other[roleOf(chat, reader)]];
  if (chat.soldAt && !(await User.exists({ _id: about }))) {
    throw new Problem(409, 'That account was deleted.');
  }
  const settled = await Conversation.updateOne(
    { _id: conversation, soldAt: { $ne: null } },
    { settled: true },
  );
  if (!settled.matchedCount) throw new Problem(409, 'There’s no sale to talk about here.');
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
      // One that says it went badly shows even without a word, so whoever it's about can report it.
      .filter((review) => review.text || !review.good)
      .slice(0, 50)
      .map(reviewView),
  };
}
