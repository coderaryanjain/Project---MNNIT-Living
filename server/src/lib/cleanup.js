import { Code } from '../models/Code.js';
import { Conversation } from '../models/Conversation.js';
import { Day } from '../models/Day.js';
import { Feedback } from '../models/Feedback.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { Report } from '../models/Report.js';
import { Review } from '../models/Review.js';
import { Save } from '../models/Save.js';
import { User } from '../models/User.js';
import { Wanted } from '../models/Wanted.js';
import { other, roleOf, tellChats } from './chats.js';
import { Problem } from './errors.js';
import { closeSessions } from './sessions.js';
import { countChats, countListing, countPerson } from './tally.js';

export async function removeListing(site, listing) {
  const { deletedCount } = await Listing.deleteOne({ _id: listing._id });
  if (deletedCount) await countListing(listing);
  await Save.deleteMany({ listing: listing._id });
  await site.photos.drop(listing.photos);
  await tellChats(site, listing._id);
}

// The person goes last, so that if this stops halfway it can simply be run again.
export async function removePerson(site, person) {
  const id = person._id;
  await closeSessions(site, id);
  await removeThings(site, id);
  // Whatever was promised to them goes back up.
  await Listing.updateMany({ 'deal.buyer': id, status: 'reserved' }, { status: 'available' });
  await Listing.updateMany({ 'deal.buyer': id }, { $unset: { deal: 1 } });
  await Promise.all([
    Save.deleteMany({ user: id }),
    Code.deleteMany({
      $or: [{ user: id }, { email: { $in: [person.email, person.collegeEmail].filter(Boolean) } }],
    }),
    Day.deleteMany({ by: String(id) }),
    Report.deleteMany({ about: id, kind: { $ne: 'review' } }),
    Report.updateMany({ about: id, kind: 'review' }, { about: null }),
    // Reviews of them go. The ones they wrote stay, without a name.
    Review.deleteMany({ about: id }),
    Review.updateMany({ from: id }, { from: null }),
    Report.updateMany({ reporter: id }, { reporter: null }),
    Feedback.updateMany({ user: id }, { $unset: { user: 1, email: 1 } }),
    User.updateMany({ blocked: id }, { $pull: { blocked: id } }),
  ]);

  // The other person keeps the chat, without the photos. When both have gone, so does the chat.
  const chats = await Conversation.find({ $or: [{ buyer: id }, { seller: id }] });
  const lost = await removeSentPhotos(site, chats, { from: id });
  const others = chats.map((chat) => chat[other[roleOf(chat, person)]]);
  const staying = new Set((await User.find({ _id: { $in: others } }).distinct('_id')).map(String));
  const empty = chats.filter((chat, i) => !staying.has(String(others[i])));
  const gone = { $in: empty.map((chat) => chat._id) };
  if (!person.sample) await countChats(empty);
  await Message.deleteMany({ conversation: gone });
  await Conversation.deleteMany({ _id: gone });

  const { deletedCount } = await User.deleteOne({ _id: id });
  if (deletedCount) await countPerson(person);
  // Once more, for whatever was still being sent when this began.
  await removeThings(site, id);
  chats.forEach((chat, i) => {
    const here = lost.filter(({ conversation }) => conversation.equals(chat._id));
    const gone = here.map((message) => String(message._id));
    site.live.tell(others[i], 'changed', { id: String(chat._id), gone });
  });
}

// Gives back the messages that had one.
export async function removeSentPhotos(site, chats, by) {
  const ids = chats.map((chat) => chat._id);
  const sent = { conversation: { $in: ids }, ...by, photo: { $exists: true } };
  const messages = await Message.find(sent);
  await site.photos.drop(
    messages.map(({ photo }) => photo),
    'chat',
  );
  await Message.updateMany(sent, { $unset: { photo: 1 } });
  return messages;
}

async function removeThings(site, person) {
  for (const listing of await Listing.find({ seller: person })) await removeListing(site, listing);
  await Wanted.deleteMany({ person });
}

// An account can close or be suspended while its photos are still on their way.
export async function refuseIfGone({ _id }, undo) {
  if (await User.exists({ _id, suspended: false })) return;
  await undo();
  throw new Problem(401, 'Sign in first.');
}
