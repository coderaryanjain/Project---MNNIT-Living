import { dayInIndia } from '../../../shared/format.js';
import { Message } from '../models/Message.js';
import { Tally } from '../models/Tally.js';

// When something is deleted for good, only this stays: that there was one, on which day, and for
// how much. Otherwise the numbers would shrink whenever somebody tidies up or graduates.
const count = (name, at, rupees = 0) =>
  Tally.updateOne({ day: dayInIndia(at), name }, { $inc: { count: 1, rupees } }, { upsert: true });

// Sales from before their day and price were kept go by the last change and by what was asked.
export const saleOf = ({ soldAt, soldFor, updatedAt, price }) => ({
  soldAt: soldAt ?? updatedAt,
  soldFor: soldFor ?? price,
});

export async function countListing(listing) {
  if (listing.sample) return;
  await count('posted', listing.createdAt);
  if (listing.status !== 'sold') return;
  const { soldAt, soldFor } = saleOf(listing);
  await count('sold', soldAt, soldFor);
}

export async function countPerson({ sample, collegeEmail, createdAt, verifiedAt }) {
  if (sample) return;
  await count('people', createdAt);
  if (collegeEmail) await count('verified', verifiedAt ?? createdAt);
}

// Before their messages go, because the offers are among them.
export async function countChats(chats) {
  for (const { last, createdAt } of chats) if (last?.at) await count('chats', createdAt);
  const accepted = await Message.find({
    conversation: { $in: chats.map((chat) => chat._id) },
    kind: 'offer',
    'offer.status': 'accepted',
  });
  for (const { offer, createdAt } of accepted) await count('offers', offer.answeredAt ?? createdAt);
}
