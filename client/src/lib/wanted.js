import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { price } from '../../../shared/format.js';
import { api } from './api.js';

export const useBoard = () =>
  useInfiniteQuery({
    queryKey: ['wanted', 'board'],
    queryFn: ({ pageParam }) => api(`/wanted?page=${pageParam}`),
    initialPageParam: 1,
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

export const inWords = ({ title, max }) => (max ? `${title}, up to ${price(max)}` : title);
