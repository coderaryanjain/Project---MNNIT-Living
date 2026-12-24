import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useRecent } from './recent.js';

// What to offer under the search box: the last searches while it's empty, and then what's for sale
// that starts with the letters in it.
export function useSuggestions(text, open) {
  const typed = text.trim().toLowerCase();
  const { searches } = useRecent();
  const q = useRested(typed, 150);
  const { data } = useQuery({
    queryKey: ['suggest', q],
    queryFn: () => api(`/listings/suggest?${new URLSearchParams({ q })}`),
    enabled: open && q.length > 1,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    // The search works without them.
    retry: false,
    // Until the next answer is there, the last one still fits if there are only more letters.
    placeholderData: (last, query) => (query && q.startsWith(query.queryKey[1]) ? last : undefined),
  });

  if (!typed) return searches.map((search) => ({ key: search, search }));
  if (typed.length < 2) return [];
  return (data?.items ?? [])
    .filter(({ title }) => title?.toLowerCase() !== typed)
    .map((item) => ({ key: item.category ?? `“${item.title}”`, ...item }));
}

// The value once it has stopped changing for a moment.
function useRested(value, wait) {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setRested(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return rested;
}
