import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { cache, findCard, marketKey } from './cache.js';
import { writeFilters } from './filters.js';

let leaving = false;
export const expectToLeave = (on) => {
  leaving = on;
};

async function askWho() {
  const before = cache.getQueryData(['me'])?.user?.id;
  const answer = await api('/me');
  if (!before || before === answer.user?.id) return answer;
  // The session ended in another tab or on another device. A full page load leaves nothing of
  // theirs on the screen, unless this tab is about to do one anyway. From a half-filled form it
  // leads to signing in, because that brings back what they had written.
  if (!leaving) {
    const { pathname, search } = window.location;
    const writing = !answer.user && ['/sell', '/wanted/new'].includes(pathname);
    if (writing) window.location.assign(`/signin?next=${encodeURIComponent(pathname + search)}`);
    else window.location.reload();
  }
  return new Promise(() => {});
}

// `user` is undefined until we know, and null when nobody is signed in.
export function useMe() {
  const { data } = useQuery({ queryKey: ['me'], queryFn: askWho, staleTime: Infinity });
  return { user: data?.user, unread: data?.unread ?? 0, google: Boolean(data?.google) };
}

export function useMarket(filters) {
  const search = writeFilters(filters);
  return useInfiniteQuery({
    queryKey: marketKey(filters),
    queryFn: ({ pageParam }) =>
      api(`/listings?${new URLSearchParams([...search, ['after', pageParam]])}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export const useItems = (name, path, options) =>
  useQuery({ queryKey: ['items', name].flat(), queryFn: () => api(path), ...options });

export const useListing = (id) =>
  useQuery({
    queryKey: ['listing', id],
    queryFn: () => api(`/listings/${id}`),
    // The tile that was tapped already has the photo, price and title.
    placeholderData: () => {
      const card = findCard(id);
      return card && { listing: { ...card, photos: [card.photo] } };
    },
  });

export const usePerson = (id) =>
  useQuery({ queryKey: ['person', id], queryFn: () => api(`/people/${id}`) });
