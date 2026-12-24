import { createStore } from './store.js';

export const toast = createStore(null);
let timer;

// A short line at the bottom of the screen, for things that worked and need no answer.
export function say(text) {
  clearTimeout(timer);
  toast.set({ text, id: Math.random() });
  timer = setTimeout(() => toast.set(null), 4000);
}
