import { useSyncExternalStore } from 'react';

// A value that lives outside React and that components can follow.
export function createStore(value) {
  const listeners = new Set();
  const store = {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    follow(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

export const useStore = (store) => useSyncExternalStore(store.follow, store.get);
