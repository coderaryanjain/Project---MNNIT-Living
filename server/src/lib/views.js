import { knownSpot } from '../../../shared/spots.js';
import { isAdmin } from './admins.js';
import { stillLeaving, stillThere } from './dates.js';
import { takesOffers } from './deals.js';

// What each reader is allowed to see. Nothing leaves the server except through these.
export const meView = (user, config) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  collegeEmail: user.collegeEmail ?? '',
  verified: Boolean(user.collegeEmail),
  hasPassword: Boolean(user.passwordHash),
  // Google opens it with the college address too.
  collegeOpens: Boolean(user.googleEmail),
  course: user.course,
  year: user.year,
  spot: knownSpot(user.spot),
  emailAlerts: user.emailAlerts,
  leavingOn: stillLeaving(user.leavingOn),
  admin: isAdmin(config, user),
});

export const personView = (user) =>
  user
    ? {
        id: String(user._id),
        name: user.name,
        verified: Boolean(user.collegeEmail),
        course: user.course,
        year: user.year,
        joined: user.createdAt,
        leavingOn: stillLeaving(user.leavingOn),
      }
    : { id: null, name: 'Deleted account', gone: true };

export const cardView = (site, listing, leavingOn) => ({
  id: String(listing._id),
  title: listing.title,
  price: listing.price,
  spot: knownSpot(listing.spot),
  category: listing.category,
  condition: listing.condition,
  status: listing.status,
  photo: site.photos.view(listing.photos[0]),
  createdAt: listing.createdAt,
  goBy: listing.status === 'sold' ? null : stillLeaving(leavingOn),
});

export const messageView = (site, message) => ({
  id: String(message._id),
  from: String(message.from),
  kind: message.kind,
  text: message.text,
  ...(message.kind === 'offer' && {
    offer: { amount: message.offer.amount, status: message.offer.status },
  }),
  ...(message.kind === 'photo' && {
    photo: message.photo ? site.photos.view(message.photo, 'chat') : null,
  }),
  at: message.createdAt,
  clientId: message.clientId,
});

export const chatView = (site, chat, { role, person, listing, closed, reviewed }) => ({
  id: String(chat._id),
  role,
  other: personView(person),
  listing: listing ? cardView(site, listing) : { title: chat.title, gone: true },
  last: chat.last?.at && {
    kind: chat.last.kind,
    text: chat.last.text,
    from: String(chat.last.from),
    at: chat.last.at,
  },
  unread: chat.unread[role],
  seenAt: chat.readAt[role === 'buyer' ? 'seller' : 'buyer'],
  closed,
  canOffer: !closed && takesOffers(listing),
  deal: dealFor(chat, listing),
  sale: chat.soldAt ? { reviewed } : null,
});

// Shown only in the chat of the person it's reserved for.
const dealFor = (chat, listing) =>
  listing?.status === 'reserved' && listing.deal?.buyer.equals(chat.buyer)
    ? { price: listing.deal.price }
    : null;

export const wantedView = (post, reader) => {
  const mine = Boolean(reader && post.person._id.equals(reader._id));
  return {
    id: String(post._id),
    title: post.title,
    max: post.max,
    note: post.note,
    category: post.category,
    spot: knownSpot(post.spot),
    at: post.createdAt,
    person: personView(post.person),
    mine,
    ...(mine && { hidden: post.hidden }),
  };
};

export const reviewView = (review) => ({
  id: String(review._id),
  good: review.good,
  text: review.text,
  at: review.createdAt,
  from: personView(review.from),
});

// `target` is the listing, post, review or message it's about, if that still exists.
export const reportView = (site, report, target) => ({
  id: String(report._id),
  kind: report.kind,
  title: report.title,
  reason: report.reason,
  details: report.details,
  at: report.createdAt,
  reporter: personView(report.reporter),
  about: { ...personView(report.about), suspended: report.about?.suspended },
  targetId: String(report.target),
  gone: report.kind !== 'person' && !target,
  // Only the picture. What else is in that chat stays between the two of them.
  ...(report.kind === 'photo' && {
    photo: target ? site.photos.view(target.photo, 'chat') : null,
  }),
  hidden: Boolean(target?.hidden),
});

export const listingView = (site, listing, { reader, saved = false, chat } = {}) => {
  const mine = Boolean(reader && listing.seller._id.equals(reader._id));
  return {
    ...cardView(site, listing, listing.seller.leavingOn),
    description: listing.description,
    photos: listing.photos.map((photo) => site.photos.view(photo)),
    seller: personView(listing.seller),
    mine,
    saved,
    conversation: chat ? String(chat._id) : null,
    ...(mine && { hidden: listing.hidden, stillThere: stillThere(listing) }),
  };
};
