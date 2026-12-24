import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { price } from '../../../shared/format.js';
import { api } from './api.js';

export const useBoard = () =>
  useInfiniteQuery({
    queryKey: ['wanted', 'board'],
    queryFn: ({ pageParam }) => api(`/wanted?after=${pageParam}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });

export const useOwnPosts = (user) =>
  useQuery({
    queryKey: ['wanted', 'mine'],
    queryFn: () => api('/me/wanted'),
    enabled: Boolean(user),
  });

export const usePost = (id) =>
  useQuery({
    queryKey: ['wanted', 'post', id],
    queryFn: () => api(`/wanted/${id}`),
    enabled: Boolean(id),
  });

// Things that sound like what was asked for come first.
export function likeliest(items, { title, category }) {
  const words = title.toLowerCase().split(/\s+/);
  const fits = (item) =>
    2 * words.some((word) => word.length > 2 && item.title.toLowerCase().includes(word)) +
    (item.category === category);
  return items.toSorted((a, b) => fits(b) - fits(a));
}

export const inWords = ({ title, max }) => (max ? `${title}, up to ${price(max)}` : title);
