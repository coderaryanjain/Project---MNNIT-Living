import { createStore, useStore } from './store.js';

const system = window.matchMedia('(prefers-color-scheme: dark)');
const theme = createStore(document.documentElement.dataset.theme);

function show(next) {
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name=theme-color]').content =
    next === 'dark' ? '#0b1513' : '#4fd1bd';
  theme.set(next);
}

export function chooseTheme(next) {
  try {
    localStorage.setItem('theme', next);
  } catch {
    // Private windows may refuse. The choice then lasts until the page is closed.
  }
  show(next);
}

// Until someone chooses, follow the system.
system.addEventListener('change', () => {
  let chosen = null;
  try {
    chosen = localStorage.getItem('theme');
  } catch {
    // Same as above.
  }
  if (!chosen) show(system.matches ? 'dark' : 'light');
});

export const useTheme = () => useStore(theme);
