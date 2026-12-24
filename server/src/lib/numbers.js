import { dayInIndia } from '../../../shared/format.js';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { Miss } from '../models/Miss.js';
import { Tally } from '../models/Tally.js';
import { User } from '../models/User.js';
import { Wanted } from '../models/Wanted.js';
import { onSale, visible } from './market.js';
import { matching } from './search.js';

const DAY = 24 * 60 * 60 * 1000;
const dayBefore = (days) => dayInIndia(new Date(Date.now() - days * DAY));

const real = { sample: { $ne: true } };
const orElse = (field, other = 'createdAt') => ({ $ifNull: [`$${field}`, `$${other}`] });

// How the site is doing, for whoever runs it. What people deleted still counts as having happened.
export async function numbers() {
  // Seven days, today included, by the calendar in India.
  const firstDay = dayBefore(6);
  const since = new Date(`${firstDay}T00:00:00+05:30`);

  const add = (inWeek, one, rupees) => ({
    all: { $sum: one },
    week: { $sum: { $cond: [inWeek, one, 0] } },
    rupees: { $sum: rupees },
    weekRupees: { $sum: { $cond: [inWeek, rupees, 0] } },
  });
  const count = async (Model, match, when = '$createdAt', rupees = 0) => {
    const group = { _id: null, ...add({ $gte: [when, since] }, 1, rupees) };
    return (await Model.aggregate([{ $match: match }, { $group: group }]))[0];
  };

  const deleted = await Tally.aggregate([
    { $group: { _id: '$name', ...add({ $gte: ['$day', firstDay] }, '$count', '$rupees') } },
  ]);
  const madeUp = await User.find({ sample: true }).distinct('_id');
  const withMadeUp = await Conversation.find({
    $or: [{ buyer: { $in: madeUp } }, { seller: { $in: madeUp } }],
  }).distinct('_id');

  // Things from before a date was kept go by the nearest one there is.
  const parts = {
    people: [User, real],
    verified: [User, { ...real, collegeEmail: { $type: 'string' } }, orElse('verifiedAt')],
    up: [Listing, { ...onSale(), ...real }],
    posted: [Listing, real],
    sold: [
      Listing,
      { ...real, status: 'sold' },
      orElse('soldAt', 'updatedAt'),
      orElse('soldFor', 'price'),
    ],
    chats: [Conversation, { _id: { $nin: withMadeUp }, 'last.at': { $ne: null } }],
    offers: [
      Message,
      { kind: 'offer', 'offer.status': 'accepted', conversation: { $nin: withMadeUp } },
      orElse('offer.answeredAt'),
    ],
    wanted: [Wanted, { ...visible, ...real }],
  };
  return Promise.all(
    Object.entries(parts).map(async ([key, part]) => {
      const both = [await count(...part), deleted.find((tally) => tally._id === key)];
      const sum = (what) => both.reduce((total, found) => total + (found?.[what] ?? 0), 0);
      return {
        key,
        all: sum('all'),
        week: sum('week'),
        ...(key === 'sold' && { rupees: { all: sum('rupees'), week: sum('weekRupees') } }),
      };
    }),
  );
}

// What someone looked for, unless there was one. A number that long, or an address, is about a
// person and not about a thing.
export async function countMiss(typed) {
  const words = typed.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  // Hindi has digits of its own.
  const digits = words.replace(/\P{Nd}/gu, '').length;
  if (words.length < 2 || words.includes('@') || /\p{Nd}{5}/u.test(words) || digits > 6) return;
  const tests = matching(words);
  if (!tests.length || (await Listing.exists({ ...onSale(), ...real, $and: tests }))) return;
  const today = { day: dayInIndia(), words };
  const again = await Miss.updateOne(today, { $inc: { count: 1 } });
  // There's an end to it, or someone could fill the database with nonsense.
  if (again.matchedCount || (await Miss.countDocuments({ day: today.day })) >= 500) return;
  await Miss.updateOne(today, { $inc: { count: 1 } }, { upsert: true });
}

export async function misses() {
  const found = await Miss.aggregate([
    { $match: { day: { $gt: dayBefore(30) } } },
    { $group: { _id: '$words', times: { $sum: '$count' }, last: { $max: '$day' } } },
    { $sort: { times: -1, last: -1, _id: 1 } },
    { $limit: 30 },
  ]);
  return found.map(({ _id, times }) => ({ words: _id, times }));
}
