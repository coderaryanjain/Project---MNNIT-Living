import { isObjectIdOrHexString } from 'mongoose';
import { z } from 'zod';
import { CATEGORIES, CONDITIONS } from '../../../shared/categories.js';
import { dayInIndia } from '../../../shared/format.js';
import { SPOTS } from '../../../shared/spots.js';
import { Listing } from '../models/Listing.js';
import { Save } from '../models/Save.js';
import { User } from '../models/User.js';
import { after, cut } from './pages.js';
import { matching } from './search.js';
import { cardView } from './views.js';

const PAGE = 24;

const keys = (list) => new Set(list.map((item) => item.key));
const someOf = (allowed) =>
  z
    .string()
    .transform((value) => value.split(',').filter((key) => allowed.has(key)))
    .catch([]);
const amount = z
  .string()
  .regex(/^\d{1,7}$/)
  .transform(Number)
  .optional()
  .catch(undefined);

// The filters come from the address bar, where anyone can type anything. Nonsense is ignored.
const filters = z.object({
  q: z.string().catch(''),
  category: z
    .enum(['free', ...keys(CATEGORIES)])
    .optional()
    .catch(undefined),
  condition: someOf(keys(CONDITIONS)),
  at: someOf(keys(SPOTS)),
  min: amount,
  max: amount,
  sort: z.enum(['new', 'low', 'high']).catch('new'),
  after: z.string().optional().catch(undefined),
});

const orders = {
  new: { createdAt: -1, _id: -1 },
  low: { price: 1, createdAt: -1, _id: -1 },
  high: { price: -1, createdAt: -1, _id: -1 },
};

export const visible = { hidden: false, paused: false };
export const onSale = () => ({
  ...visible,
  status: { $in: ['available', 'reserved'] },
  freshUntil: { $gt: new Date() },
});

export async function browse(site, query, reader) {
  const { q, category, condition, at, min, max, sort, after: place } = filters.parse(query);
  const words = matching(q.slice(0, 80));
  const wanted = {
    ...onSale(),
    ...(words.length && { $and: words }),
    ...(condition.length && { condition: { $in: condition } }),
    ...(at.length && { spot: { $in: at } }),
    ...((min !== undefined || max !== undefined) && {
      price: { $gte: min ?? 0, $lte: max ?? Infinity },
    }),
  };
  const inTab = !category ? {} : category === 'free' ? { price: 0 } : { category };

  const [found, groups] = await Promise.all([
    Listing.find({ $and: [wanted, inTab, after(place, sort)] })
      .sort(orders[sort])
      .limit(PAGE + 1),
    Listing.aggregate([
      { $match: wanted },
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          free: { $sum: { $cond: [{ $eq: ['$price', 0] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const counts = { all: 0, free: 0 };
  for (const group of groups) {
    counts.all += group.count;
    counts.free += group.free;
    counts[group._id] = group.count;
  }
  const { page, next } = cut(found, PAGE);
  return {
    items: await cards(site, page, reader),
    total: counts[category ?? 'all'] ?? 0,
    counts,
    next,
  };
}

// Things for the headline on the front page, in a different order each time.
export async function picks(site, reader) {
  const recent = await Listing.find({ ...onSale(), status: 'available' })
    .sort(orders.new)
    .limit(40);
  const shuffled = recent
    .map((listing) => [Math.random(), listing])
    .sort(([a], [b]) => a - b)
    .map(([, listing]) => listing);
  return { items: await cards(site, shuffled.slice(0, 12), reader) };
}

export async function moreLike(site, listing, reader) {
  const found = await Listing.find({
    ...onSale(),
    _id: { $ne: listing._id },
    $or: [{ category: listing.category }, { spot: listing.spot }],
  })
    .sort(orders.new)
    .limit(30);
  const closeness = (other) =>
    (other.category === listing.category) * 2 + (other.spot === listing.spot);
  found.sort((a, b) => closeness(b) - closeness(a));
  return { items: await cards(site, found.slice(0, 5), reader) };
}

// What someone looked at before, as far as it can still be bought.
export async function again(site, query, reader) {
  const asked = String(query.ids ?? '').split(',');
  const ids = [...new Set(asked.filter(isObjectIdOrHexString))].slice(0, 10);
  if (!ids.length) return { items: [] };
  const found = await Listing.find({ ...onSale(), _id: { $in: ids } });
  const byId = new Map(found.map((listing) => [listing.id, listing]));
  const listings = ids.map((id) => byId.get(id)).filter(Boolean);
  return { items: await cards(site, listings, reader) };
}

export async function cards(site, listings, reader) {
  const saves =
    reader &&
    (await Save.find({ user: reader._id, listing: { $in: listings.map((item) => item._id) } }));
  const saved = new Set(saves?.map((save) => String(save.listing)));
  const leavers = await User.find({
    _id: { $in: listings.map((item) => item.seller) },
    leavingOn: { $gte: dayInIndia() },
  });
  const leavingOn = new Map(leavers.map((user) => [String(user._id), user.leavingOn]));
  return listings.map((listing) => ({
    ...cardView(site, listing, leavingOn.get(String(listing.seller))),
    saved: saved.has(String(listing._id)),
  }));
}
