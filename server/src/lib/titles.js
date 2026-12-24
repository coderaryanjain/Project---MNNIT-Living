import { CATEGORIES } from '../../../shared/categories.js';
import { Listing, whenListingsChange } from '../models/Listing.js';
import { onSale } from './market.js';
import { matching, wordsIn } from './search.js';

const MOST = 6;
const MINUTE = 60_000;

const categories = CATEGORIES.map(({ key, name }) => ({ key, name, words: wordsIn(name) }));

// The titles of what's for sale, kept in memory. Someone who types asks for them every few letters,
// and the database shouldn't have to answer that.
export function createTitles() {
  let titles;
  let readAt = 0;
  const forget = () => {
    titles = undefined;
  };
  whenListingsChange(forget);

  async function read() {
    const found = await Listing.find(onSale(), 'title freshUntil')
      .sort({ createdAt: -1, _id: -1 })
      .limit(3000)
      .lean();
    return found.map((listing) => ({ ...listing, words: wordsIn(listing.title) }));
  }

  // Once a minute it's read anyway, because something else may have changed the database.
  function all() {
    if (!titles || Date.now() - readAt > MINUTE) {
      readAt = Date.now();
      titles = read();
      titles.catch(forget);
    }
    return titles;
  }

  return {
    async starting(typed) {
      if (typed.trim().length < 2) return [];
      const tests = matching(typed).map(({ search }) => search);
      if (!tests.length) return [];
      const fits = ({ words }) => tests.every((test) => test.test(words));
      const first = ({ words }) => words.search(tests[0]) === 0;

      const now = new Date();
      const found = (await all())
        .filter((listing) => listing.freshUntil > now && fits(listing))
        .sort((a, b) => first(b) - first(a));
      const once = new Map();
      for (const { title, words } of found) if (!once.has(words)) once.set(words, { title });
      return [
        ...categories.filter(fits).map(({ key, name }) => ({ category: key, name })),
        ...once.values(),
      ].slice(0, MOST);
    },
  };
}
