import { categoryName } from '../../../shared/categories.js';
import { findSpot } from '../../../shared/spots.js';

// Words people use for the same thing.
const sameThing = [
  'cycle bicycle bike',
  'calculator calci calc',
  'laptop macbook',
  'phone mobile smartphone',
  'headphones earphones headset earbuds',
  'charger adapter adaptor',
  'mattress matress gadda',
  'bucket balti',
  'cupboard almirah wardrobe',
  'cooler ac',
  'books textbook',
  'trunk suitcase',
  'shoes sneakers',
  'boots studs',
  'racket racquet',
  'jacket hoodie',
  'bag backpack',
].map((group) => group.split(' '));

const filler = new Set('a an and at for from in my of on or the to with'.split(' '));

const split = (text) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

// "kettles" should find "kettle", and "batteries" should find "battery".
function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3);
  if (word.length > 4 && /(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && /[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}

const synonyms = new Map(sameThing.flatMap((group) => group.map((word) => [stem(word), group])));

// The words in a text and the other names for them, ready for `matching`.
export function wordsIn(text) {
  const words = split(text);
  const others = words.flatMap((word) => synonyms.get(stem(word)) ?? []);
  return ` ${[...new Set([...words, ...others])].join(' ')}`;
}

export function searchText({ title, description, category, spot }) {
  const place = findSpot(spot);
  return wordsIn([title, description, categoryName(category), place?.tag, place?.name].join(' '));
}

// Every word typed has to start a word in the listing, so "cyc" finds cycles.
export function matching(query) {
  const words = split(query);
  const useful = words.filter((word) => !filler.has(word));
  return (useful.length ? useful : words)
    .slice(0, 8)
    .map((word) => ({ search: new RegExp(` ${stem(word)}`) }));
}
