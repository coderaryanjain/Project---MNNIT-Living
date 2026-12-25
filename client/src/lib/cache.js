import { QueryClient } from '@tanstack/react-query';
import { readFilters, writeFilters } from './filters.js';

const serverIsFine = (error) => error.status >= 400 && error.status < 500;

export const cache = new QueryClient({
  defaultOptions: {
    // Without a connection, try and say so. The library would rather wait without a word.
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      refetchOnReconnect: true,
      staleTime: 30_000,
      // Long enough that Back finds the list, and the place in it, as it was left.
      gcTime: 30 * 60_000,
      retry: (count, error) => count < 2 && !serverIsFine(error),
    },
  },
});

export const marketKey = (filters) => ['market', writeFilters(filters).toString()];

// The server puts what this page needs into the HTML, so the first view asks for nothing.
export function takeFirstData() {
  const element = document.getElementById('first');
  if (!element) return;
  const { me, market, picks, listing, person, wanted } = JSON.parse(element.textContent);
  element.remove();
  const now = { updatedAt: Date.now() };
  if (me) cache.setQueryData(['me'], me, now);
  if (picks) cache.setQueryData(['items', 'picks'], picks, now);
  if (listing) cache.setQueryData(['listing', listing.listing.id], listing, now);
  if (person) cache.setQueryData(['person', person.person.id], person, now);
  if (wanted) {
    cache.setQueryData(['wanted', 'board'], { pages: [wanted], pageParams: [''] }, now);
  }
  if (market) {
    const filters = readFilters(new URLSearchParams(market.search));
    cache.setQueryData(marketKey(filters), { pages: [market.page], pageParams: [''] }, now);
  }
}

// Fetches something again because it has changed. A first load isn't started over by that, although
// it may have been put together before the change. So once it's there, it's fetched again.
export function askAgain(...queryKey) {
  const firstTime = ({ state }) => state.fetchStatus === 'fetching' && !state.data;
  const early = cache.getQueryCache().findAll({ queryKey, predicate: firstTime });
  cache.invalidateQueries({ queryKey });
  for (const query of early) {
    const same = { queryKey: query.queryKey, exact: true };
    query.promise
      .then(() => cache.invalidateQueries(same, { cancelRefetch: false }))
      .catch(() => {});
  }
}

// Changes one listing everywhere it is on show.
export function patchListing(id, change) {
  const fix = (item) => (item?.id === id ? { ...item, ...change } : item);
  const inItems = (data) => data && { ...data, items: data.items.map(fix) };
  cache.setQueriesData({ queryKey: ['items'] }, inItems);
  cache.setQueriesData(
    { queryKey: ['market'] },
    (data) => data && { ...data, pages: data.pages.map(inItems) },
  );
  cache.setQueriesData(
    { queryKey: ['person'] },
    (data) => data && { ...data, selling: data.selling.map(fix), sold: data.sold.map(fix) },
  );
  cache.setQueryData(
    ['wanted', 'mine'],
    (data) =>
      data && {
        ...data,
        items: data.items.map((post) => ({ ...post, matches: post.matches.map(fix) })),
      },
  );
  cache.setQueryData(['listing', id], (data) => data && { ...data, listing: fix(data.listing) });
}

export function findCard(id) {
  const lists = [
    ...cache.getQueriesData({ queryKey: ['market'] }).flatMap(([, data]) => data?.pages ?? []),
    ...cache.getQueriesData({ queryKey: ['items'] }).map(([, data]) => data ?? {}),
    ...cache
      .getQueriesData({ queryKey: ['person'] })
      .flatMap(([, data]) => (data ? [{ items: data.selling }, { items: data.sold }] : [])),
  ];
  for (const post of cache.getQueryData(['wanted', 'mine'])?.items ?? []) {
    lists.push({ items: post.matches });
  }
  for (const { items = [] } of lists) {
    const found = items.find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

// After selling, editing or deleting, every list may be different.
export const refreshLists = () =>
  Promise.all(
    ['market', 'items', 'person', 'wanted'].map((key) =>
      cache.invalidateQueries({ queryKey: [key] }),
    ),
  );
