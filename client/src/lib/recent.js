import { useSyncExternalStore } from 'react';
import { quietly, writer } from './draft.js';
import { useMe } from './queries.js';

// What this browser remembers: the last searches, and what someone looked at. On a shared computer
// the next person doesn't get to see it.
const KEY = 'recent';
const MOST_SEARCHES = 6;
const MOST_LOOKED = 10;

const listeners = new Set();
function follow(listener) {
  listeners.add(listener);
  // Another tab may change it too.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

const stored = () => quietly(() => localStorage.getItem(KEY), null);
function store(text) {
  quietly(() => (text ? localStorage.setItem(KEY, text) : localStorage.removeItem(KEY)));
  for (const listener of listeners) listener();
}

function read(text, person) {
  const { by, searches = [], looked = [] } = quietly(() => JSON.parse(text), null) ?? {};
  return !by || by === person ? { searches, looked } : { searches: [], looked: [] };
}
const keep = (change) => {
  const now = read(stored(), writer());
  store(JSON.stringify({ by: writer(), ...now, ...change(now) }));
};

export function useRecent() {
  const { user } = useMe();
  return read(useSyncExternalStore(follow, stored), user?.id ?? '');
}

export function keepSearch(q) {
  const isPartOf = (other) => q.toLowerCase().startsWith(other.toLowerCase());
  keep(({ searches }) => ({
    searches: [q, ...searches.filter((other) => !isPartOf(other))].slice(0, MOST_SEARCHES),
  }));
}

export const keepLooked = (id) =>
  keep(({ looked }) => ({
    looked: [id, ...looked.filter((other) => other !== id)].slice(0, MOST_LOOKED),
  }));

export const dropLooked = (gone) =>
  keep(({ looked }) => ({ looked: looked.filter((id) => !gone.includes(id)) }));

export const forgetRecent = () => store('');

// What someone did before signing in is theirs. Anyone else's goes.
export function claimRecent(person) {
  if (stored()) store(JSON.stringify({ by: person, ...read(stored(), person) }));
}
