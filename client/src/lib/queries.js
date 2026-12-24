import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { findCard, marketKey } from './cache.js';
import { writeFilters } from './filters.js';

// `user` is undefined until we know, and null when nobody is signed in.
export function useMe() {
  const { data } = useQuery({ queryKey: ['me'], queryFn: () => api('/me'), staleTime: Infinity });
  return { user: data?.user, unread: data?.unread ?? 0 };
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
