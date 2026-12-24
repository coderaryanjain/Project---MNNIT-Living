import { fileURLToPath } from 'node:url';
import { removePerson, removeSentPhotos } from '../src/lib/cleanup.js';
import { Conversation } from '../src/models/Conversation.js';
import { Listing } from '../src/models/Listing.js';
import { Message } from '../src/models/Message.js';
import { Report } from '../src/models/Report.js';
import { Review } from '../src/models/Review.js';
import { User } from '../src/models/User.js';
import { Wanted } from '../src/models/Wanted.js';
import { listings, people, wanted } from './content.js';

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);
const findPhoto = (name) => ({
  path: fileURLToPath(new URL(`photos/${name}.jpg`, import.meta.url)),
});

// Only adds what isn't there yet, so running it again after a lost connection finishes the job.
export async function addSamples(photos) {
  const added = { listings: 0, wanted: 0 };
  const ids = {};
  for (const [key, person] of Object.entries(people)) {
    // Nobody can own an .invalid address, and without a password nobody can sign in.
    const email = `${key}@samples.invalid`;
    const { _id } =
      (await User.findOne({ email })) ??
      (await User.create({ ...person, email, sample: true, createdAt: ago(60) }));
    ids[key] = _id;
  }

  for (const { seller, days, photos: names, ...details } of listings) {
    const mark = { seller: ids[seller], postKey: `sample: ${details.title}` };
    if (await Listing.exists(mark)) continue;
    const stored = await photos.add(names.map(findPhoto));
    await Listing.create({
      ...details,
      ...mark,
      photos: stored,
      sample: true,
      createdAt: ago(days),
    });
    added.listings += 1;
  }

  for (const { person, days, ...details } of wanted) {
    const mark = { person: ids[person], title: details.title };
    if (await Wanted.exists(mark)) continue;
    await Wanted.create({ ...details, ...mark, sample: true, createdAt: ago(days) });
    added.wanted += 1;
  }
  return added;
}

// Takes the samples and everything people did with them: chats, saves, reports and blocks.
export async function removeSamples(photos) {
  const sample = { sample: true };
  const [persons, things, posts] = await Promise.all([
    User.find(sample),
    Listing.find(sample).distinct('_id'),
    Wanted.find(sample).distinct('_id'),
  ]);
  const ids = persons.map((person) => person._id);

  const found = await Conversation.find({
    $or: [{ buyer: { $in: ids } }, { seller: { $in: ids } }, { listing: { $in: things } }],
  });
  const chats = found.map((chat) => chat._id);
  await removeSentPhotos({ photos }, found, {});
  await Message.deleteMany({ conversation: { $in: chats } });
  await Review.deleteMany({ conversation: { $in: chats } });
  await Conversation.deleteMany({ _id: { $in: chats } });
  await Report.deleteMany({
    $or: [{ about: { $in: ids } }, { target: { $in: [...ids, ...things, ...posts] } }],
  });

  // Nobody is connected to this process, so there's nobody to tell.
  const live = { tell() {}, signOut() {} };
  for (const person of persons) await removePerson({ photos, live }, person);
  return { listings: things.length, wanted: posts.length };
}
