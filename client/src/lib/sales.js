import { useMutation } from '@tanstack/react-query';
import { post } from './api.js';
import { cache, refreshLists } from './cache.js';
import { say } from './toast.js';

// Changes what happened to a listing. `onDone` hears the new status.
export function useMark(id, onDone) {
  return useMutation({
    mutationFn: (change) => post(`/listings/${id}/status`, change),
    onSuccess: (answer, { status }) => {
      onDone?.(status);
      cache.setQueryData(['listing', id], answer);
      for (const key of ['chat', 'chats']) cache.invalidateQueries({ queryKey: [key] });
      refreshLists();
    },
    onError: (error) => say(error.message),
  });
}
