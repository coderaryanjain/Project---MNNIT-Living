import { Router } from 'express';
import { z } from 'zod';
import { CATEGORIES, CONDITIONS } from '../../../shared/categories.js';
import { LIMITS } from '../../../shared/limits.js';
import { isAdmin } from '../lib/admins.js';
import { chatAbout, refuseIfClosed, sendMessage, tellChats } from '../lib/chats.js';
import { refuseIfGone, removeListing } from '../lib/cleanup.js';
import { freshUntil } from '../lib/dates.js';
import { notFound, Problem } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { line, messageForm, offerForm, read, spot, text } from '../lib/inputs.js';
import { again, browse, moreLike, picks } from '../lib/market.js';
import { makeOffer, refuseOffers } from '../lib/offers.js';
import { fileReport } from '../lib/reports.js';
import { buyersOf, changeStatus } from '../lib/sales.js';
import { signedIn } from '../lib/sessions.js';
import { listingView, messageView } from '../lib/views.js';
import { tellSeekers, tryAnswer } from '../lib/wanted.js';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Save } from '../models/Save.js';

const oneOf = (list, message) =>
  z.enum(
    list.map((item) => item.key),
    message,
  );
const dearest = `The most you can ask is ₹${LIMITS.price.toLocaleString('en-IN')}.`;

const form = {
  title: line(LIMITS.title, 'Say what it is.'),
  price: z
    .string('Set a price.')
    .trim()
    .regex(/^\d{1,9}$/, 'Set a price in whole rupees.')
    .transform(Number)
    .pipe(z.number().max(LIMITS.price, dearest)),
  category: oneOf(CATEGORIES, 'Pick a category.'),
  condition: oneOf(CONDITIONS, 'Say what shape it is in.'),
  description: text(LIMITS.description).default(''),
  spot,
};
const atLeastOne = z.number().min(1, 'Add at least one photo.');
const newListing = z.object({
  ...form,
  postKey: z.string().max(80).optional(),
  // The wanted post this was made for, when it came from "I have one".
  answering: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .optional()
    .catch(undefined),
  photos: atLeastOne,
});
const editedListing = z.object({ ...form, photos: atLeastOne });

const newStatus = z.object({
  status: z.enum(['available', 'reserved', 'sold'], 'Pick what happened to it.'),
  buyer: z.string('Pick someone who wrote to you about it.').nullable().optional(),
});

const order = z
  .string()
  .transform((value) => JSON.parse(value))
  .pipe(z.array(z.string()).max(LIMITS.photos));

const sellerFields = 'name collegeEmail course year leavingOn createdAt suspended';

export async function findListing(site, id, reader) {
  const listing = await Listing.findById(id).populate('seller', sellerFields);
  if (!listing?.seller) throw notFound('listing');
  const theirs = reader && (listing.seller._id.equals(reader._id) || isAdmin(site.config, reader));
  if ((listing.hidden || listing.paused) && !theirs) throw notFound('listing');
  return listing;
}

export async function showListing(site, id, reader) {
  const listing = await findListing(site, id, reader);
  if (!reader) return { listing: listingView(site, listing) };
  const [saved, chat] = await Promise.all([
    Save.exists({ user: reader._id, listing: id }),
    Conversation.exists({ listing: id, buyer: reader._id, 'last.at': { $ne: null } }),
  ]);
  return { listing: listingView(site, listing, { reader, saved: Boolean(saved), chat }) };
}

export function listingRoutes(site) {
  const { photos, limits } = site;
  const takePhotos = site.uploads(LIMITS.photos, 'Five photos is the most.');
  const router = Router();
  router.param('id', checkId('listing'));

  const own = async (req) => {
    const listing = await findListing(site, req.params.id, req.user);
    if (!listing.seller._id.equals(req.user._id)) {
      throw new Problem(403, 'Only the seller can do that.');
    }
    return listing;
  };
  const show = async (req, res, id) => res.json(await showListing(site, id, req.user));

  router.get('/', async (req, res) => res.json(await browse(site, req.query, req.user)));
  router.get('/picks', async (req, res) => res.json(await picks(site, req.user)));
  router.get('/again', async (req, res) => res.json(await again(site, req.query, req.user)));
  router.get('/:id', (req, res) => show(req, res, req.params.id));
  router.get('/:id/more', async (req, res) => {
    res.json(await moreLike(site, await findListing(site, req.params.id, req.user), req.user));
  });

  router.use(signedIn);

  router.post('/', limits.posts, takePhotos, async (req, res) => {
    const { answering, ...details } = read(newListing, { ...req.body, photos: req.files.length });
    const { postKey } = details;
    const seller = req.user._id;
    // `already` tells the form that an earlier try had arrived after all.
    const reply = async (listing, already = false) => {
      const conversation = answering && (await tryAnswer(site, answering, req.user, listing));
      const shown = await showListing(site, listing._id, req.user);
      res.status(201).json({ ...shown, conversation, already });
    };
    const before = postKey && (await Listing.findOne({ seller, postKey }));
    if (before) return reply(before, true);

    details.photos = await photos.add(req.files);
    let listing;
    try {
      listing = await Listing.create({ ...details, seller });
    } catch (error) {
      await photos.drop(details.photos);
      if (error.code !== 11000) throw error;
      return reply(await Listing.findOne({ seller, postKey }), true);
    }
    await refuseIfGone(req.user, () => removeListing(site, listing));
    await reply(listing);
    return site.afterwards(tellSeekers(site, listing, req.user, answering));
  });

  router.patch('/:id', limits.posts, takePhotos, async (req, res) => {
    const listing = await own(req);
    const places = readOrder(req, listing);
    const details = read(editedListing, { ...req.body, photos: places.length });

    const added = await photos.add(req.files);
    const before = listing.photos.toObject();
    const kept = new Map(before.map((photo) => [photo.key, photo]));
    const fresh = [...added];
    details.photos = places.map((key) => (key === 'new' ? fresh.shift() : kept.get(key)));

    // Someone who edits it clearly still has it.
    listing.set({ ...details, freshUntil: freshUntil(listing) });
    try {
      await listing.save();
    } catch (error) {
      await photos.drop(added);
      throw error;
    }
    await photos.drop(before.filter((photo) => !places.includes(photo.key)));
    await tellChats(site, listing._id);
    return show(req, res, listing._id);
  });

  router.get('/:id/buyers', async (req, res) => {
    res.json({ people: await buyersOf(await own(req)) });
  });

  router.post('/:id/status', limits.changes, async (req, res) => {
    const listing = await own(req);
    const { status, buyer } = read(newStatus, req.body);
    await changeStatus(site, listing, req.user, status, buyer);
    return show(req, res, listing._id);
  });

  router.post('/:id/fresh', limits.changes, async (req, res) => {
    const listing = await own(req);
    listing.freshUntil = freshUntil(listing);
    await listing.save();
    return show(req, res, listing._id);
  });

  router.delete('/:id', async (req, res) => {
    await removeListing(site, await own(req));
    res.json({ ok: true });
  });

  // What a buyer writes from the listing itself, before there is a chat.
  const firstWords = (form, check, send) => async (req, res) => {
    const words = read(form, req.body);
    const listing = await findListing(site, req.params.id, req.user);
    if (listing.seller._id.equals(req.user._id)) {
      throw new Problem(400, 'This is your own listing.');
    }
    await check(listing, req.user);
    await refuseIfClosed(req.user, listing.seller._id);
    const chat = await chatAbout(listing, req.user);
    const message = await send(site, chat, req.user, words);
    res.status(201).json({ conversation: String(chat._id), message: messageView(site, message) });
  };
  const refuseSold = async (listing, buyer) => {
    const known = await Conversation.exists({ listing: listing._id, buyer: buyer._id });
    if (listing.status === 'sold' && !known) throw new Problem(409, 'It’s been sold.');
  };
  router.post('/:id/messages', limits.messages, firstWords(messageForm, refuseSold, sendMessage));
  router.post('/:id/offers', limits.messages, firstWords(offerForm, refuseOffers, makeOffer));

  router.post('/:id/report', limits.reports, async (req, res) => {
    const { _id, title, seller } = await findListing(site, req.params.id, req.user);
    await fileReport(site, req, { kind: 'listing', target: _id, about: seller._id, title });
    res.status(201).json({ ok: true });
  });

  router.put('/:id/save', async (req, res) => {
    const listing = await findListing(site, req.params.id, req.user);
    const save = { user: req.user._id, listing: listing._id };
    const first = { $setOnInsert: { ...save, price: listing.price } };
    await Save.updateOne(save, first, { upsert: true });
    res.json({ saved: true });
  });

  router.delete('/:id/save', async (req, res) => {
    await Save.deleteOne({ user: req.user._id, listing: req.params.id });
    res.json({ saved: false });
  });

  return router;
}

// The form sends the order it wants: keys of photos to keep, and "new" where an upload goes.
function readOrder(req, listing) {
  const mixedUp = new Problem(400, 'Check the photos.', {
    photos: 'The photos changed while you were editing. Reload and try again.',
  });
  let places;
  try {
    places = order.parse(req.body.order);
  } catch {
    throw mixedUp;
  }
  const uploads = places.filter((key) => key === 'new').length;
  const keptKeys = places.filter((key) => key !== 'new');
  const known = new Set(listing.photos.map((photo) => photo.key));
  const allKnown = keptKeys.every((key) => known.has(key));
  const noRepeats = new Set(keptKeys).size === keptKeys.length;
  if (uploads !== req.files.length || !allKnown || !noRepeats) throw mixedUp;
  return places;
}
