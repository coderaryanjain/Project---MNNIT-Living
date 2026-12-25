import { cache } from './cache.js';

// Half-written things belong to whoever wrote them, so that on a shared computer the next person
// doesn't find them. What's written before signing in goes to whoever signs in.
export const writer = () => cache.getQueryData(['me'])?.user?.id ?? '';
export const isOurs = ({ by }) => !by || by === writer();

const PREFIX = 'draft:';
const ourKeys = () => Object.keys(sessionStorage).filter((key) => key.startsWith(PREFIX));

// Browsers can switch storage off. Then nothing is kept, and everything else still works.
export function quietly(work, otherwise) {
  try {
    return work();
  } catch {
    return otherwise;
  }
}

// Text, kept for this tab only.
export const readDraft = (key) =>
  quietly(() => {
    const kept = JSON.parse(sessionStorage.getItem(PREFIX + key));
    return kept && isOurs(kept) ? kept.text : '';
  }, '');

export const keepDraft = (key, text) =>
  quietly(() => {
    if (text) sessionStorage.setItem(PREFIX + key, JSON.stringify({ by: writer(), text }));
    else sessionStorage.removeItem(PREFIX + key);
  });

export const claimDrafts = (person) =>
  quietly(() => {
    for (const key of ourKeys()) {
      const { by, text } = JSON.parse(sessionStorage.getItem(key));
      if (by && by !== person) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ by: person, text }));
    }
  });

export const forgetDrafts = () =>
  quietly(() => ourKeys().forEach((key) => sessionStorage.removeItem(key)));
