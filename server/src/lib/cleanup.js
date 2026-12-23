import { Listing } from '../models/Listing.js';
import { Save } from '../models/Save.js';

export async function removeListing(site, listing) {
  await Listing.deleteOne({ _id: listing._id });
  await Save.deleteMany({ listing: listing._id });
  await site.photos.drop(listing.photos);
}
