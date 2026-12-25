import { createStore } from './store.js';

export const toast = createStore(null);
let timer;

// A line at the bottom of the screen, for things that need no answer.
export function say(text) {
  clearTimeout(timer);
  toast.set({ text, id: Math.random() });
  // Long enough to notice it and read it slowly.
  timer = setTimeout(() => toast.set(null), Math.max(4000, 1500 + text.length * 70));
}
