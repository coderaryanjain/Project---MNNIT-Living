import { visible } from './market.js';

// Offers are for things that are up for sale, cost something and aren't promised to anyone.
export const takesOffers = (listing) => Boolean(listing) && !whyNoOffers(listing);

export function whyNoOffers(listing) {
  const shown = listing && Object.entries(visible).every(([key, value]) => listing[key] === value);
  if (!shown) return "It isn't listed any more.";
  if (listing.status === 'sold') return "It's been sold.";
  if (listing.status === 'reserved') return "It's reserved right now.";
  return listing.price ? '' : "It's free, so there's nothing to offer.";
}
