// What each reader is allowed to see. Nothing leaves the server except through these.
export const meView = (user, config) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  collegeEmail: user.collegeEmail ?? '',
  verified: Boolean(user.collegeEmail),
  course: user.course,
  year: user.year,
  spot: user.spot,
  emailAlerts: user.emailAlerts,
  admin: config.admins.includes(user.email),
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
        sample: user.sample,
      }
    : { id: null, name: 'Deleted account', gone: true };

export const cardView = (site, listing) => ({
  id: String(listing._id),
  title: listing.title,
  price: listing.price,
  spot: listing.spot,
  category: listing.category,
  condition: listing.condition,
  status: listing.status,
  photo: site.photos.view(listing.photos[0]),
  createdAt: listing.createdAt,
  sample: listing.sample,
});

export const listingView = (site, listing, { reader, saved = false } = {}) => {
  const mine = Boolean(reader && listing.seller._id.equals(reader._id));
  return {
    ...cardView(site, listing),
    description: listing.description,
    photos: listing.photos.map(site.photos.view),
    seller: personView(listing.seller),
    mine,
    saved,
    ...(mine && { hidden: listing.hidden }),
  };
};
