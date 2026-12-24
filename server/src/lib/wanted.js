import { price } from '../../../shared/format.js';
import { LIMITS } from '../../../shared/limits.js';
import { Listing } from '../models/Listing.js';
import { User } from '../models/User.js';
import { Wanted } from '../models/Wanted.js';
import { mayAlert } from './budget.js';
import { chatAbout, refuseIfClosed, sendMessage } from './chats.js';
import { refuseIfGone } from './cleanup.js';
import { notFound, Problem } from './errors.js';
import { cards, onSale, visible } from './market.js';
import { after, cut } from './pages.js';
import { matching } from './search.js';
import { wantedView } from './views.js';

const DAY = 24 * 60 * 60 * 1000;
const PAGE = 30;
const newest = { createdAt: -1, _id: -1 };

export async function board(reader, place) {
  const [found, total] = await Promise.all([
    Wanted.find({ ...visible, ...after(place) })
      .sort(newest)
      .limit(PAGE + 1)
      .populate('person'),
    Wanted.countDocuments(visible),
  ]);
  const { page, next } = cut(found, PAGE);
  const items = page.filter((post) => post.person).map((post) => wantedView(post, reader));
  return { items, total, next };
}

export async function findPost(id, reader) {
  const post = await Wanted.findById(id).populate('person');
  const mine = Boolean(post?.person && reader && post.person._id.equals(reader._id));
  if (!post?.person || (!mine && (post.hidden || post.paused))) throw notFound('post');
  return post;
}

export async function ownPosts(site, person) {
  const posts = await Wanted.find({ person: person._id }).sort(newest).populate('person');
  const matches = await Promise.all(posts.map((post) => matchesFor(post, person)));
  return Promise.all(
    posts.map(async (post, i) => ({
      ...wantedView(post, person),
      matches: await cards(site, matches[i], person),
    })),
  );
}

export async function addPost(person, details) {
  let post;
  try {
    post = await Wanted.create({ ...details, person: person._id });
  } catch (error) {
    // The same form again, after a double tap or a lost connection. What it says now counts.
    if (error.code !== 11000) throw error;
    const same = { person: person._id, postKey: details.postKey };
    return Wanted.findOneAndUpdate(same, details, { returnDocument: 'after' });
  }
  await refuseIfGone(person, () => post.deleteOne());
  // Counted afterwards, so several at the same moment can't slip past the limit.
  if ((await Wanted.countDocuments({ person: person._id })) > LIMITS.wanted) {
    await Wanted.deleteOne({ _id: post._id });
    throw new Problem(409, 'Five is the most you can have up. Take one down first.');
  }
  return post;
}

// Looked up each time, so things that are sold or hidden drop out by themselves.
async function matchesFor(post, person) {
  const words = matching(post.title);
  if (!words.length) return [];
  const blockers = await User.find({ blocked: person._id }).distinct('_id');
  return Listing.find({
    ...onSale(),
    status: 'available',
    seller: { $nin: [person._id, ...person.blocked, ...blockers] },
    $and: words,
    ...(post.category && { category: post.category }),
    ...(post.max !== null && { price: { $lte: post.max } }),
  })
    .sort(newest)
    .limit(5);
}

const fits = (post, listing) => {
  const words = matching(post.title);
  return words.length > 0 && words.every(({ search }) => search.test(listing.search));
};

// Something new went up. `answering` is the post it was made for: that person gets a chat instead.
export async function tellSeekers(site, listing, seller, answering) {
  const posts = await Wanted.find({
    ...visible,
    sample: false,
    _id: { $ne: answering },
    person: { $nin: [seller._id, ...seller.blocked] },
    category: { $in: ['', listing.category] },
    $or: [{ max: null }, { max: { $gte: listing.price } }],
  });
  const byPerson = new Map();
  for (const post of posts) {
    if (fits(post, listing) && !byPerson.has(String(post.person))) {
      byPerson.set(String(post.person), post);
    }
  }
  for (const post of byPerson.values()) {
    const person = await claimEmail(post.person, seller);
    if (!person) continue;
    let sent = false;
    try {
      if (await mayAlert()) {
        await site.mail.wantedMatch(person.email, { post, listing });
        sent = true;
      }
    } catch (error) {
      // The others still hear about it.
      console.error(error);
    }
    if (!sent) await User.updateOne({ _id: person._id }, { wantedMailAt: person.wantedMailAt });
  }
}

// Claims today's email for this person, or gives back nothing if they've had it or don't want it.
const claimEmail = (person, seller) =>
  User.findOneAndUpdate(
    {
      _id: person,
      emailAlerts: true,
      sample: false,
      blocked: { $ne: seller._id },
      $or: [{ wantedMailAt: null }, { wantedMailAt: { $lt: new Date(Date.now() - DAY) } }],
    },
    { wantedMailAt: new Date() },
  );

// "I have one": opens the usual chat about the listing, with whoever asked as the buyer.
export async function answerPost(site, postId, seller, listing) {
  const post = await findPost(postId, seller);
  if (post.person._id.equals(seller._id)) throw new Problem(400, 'This is your own post.');
  if (!listing.seller._id.equals(seller._id)) {
    throw new Problem(403, 'Pick something you’re selling yourself.');
  }
  if (listing.status !== 'available' || listing.hidden) {
    throw new Problem(409, 'Pick something that is still for sale.');
  }
  await refuseIfClosed(seller, post.person._id);
  const chat = await chatAbout(listing, post.person);
  await sendMessage(site, chat, seller, {
    kind: 'note',
    text: `answered the wanted post “${post.title}”`,
    // Always the same, so answering twice says it once.
    clientId: `wanted-${post._id}`,
    says: `${seller.name} has something for your wanted post “${post.title}”: ${listing.title}, ${price(listing.price)}.`,
  });
  return String(chat._id);
}

// For the sell form. The post may be gone by the time it's sent, and the listing still stands.
export async function tryAnswer(site, postId, seller, listing) {
  try {
    return await answerPost(site, postId, seller, listing);
  } catch (error) {
    if (error instanceof Problem) return undefined;
    throw error;
  }
}
