import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

const none = {};

// A small form: its values, what the server said about each field, and a way to send it.
// `done` runs whenever it worked, `go` only if the person is still on the page.
export function useForm(start, { send, done, go }) {
  const [values, setValues] = useState(start);
  const sending = useMutation({ mutationFn: send, onSuccess: done });
  const fields = sending.error?.fields ?? none;
  return {
    values,
    fields,
    busy: sending.isPending,
    // Only what isn't already shown next to a field.
    error: Object.keys(fields).length ? null : sending.error,
    change: (part) => setValues((now) => ({ ...now, ...part })),
    reset: () => setValues(start),
    submit: (event) => {
      event?.preventDefault();
      if (!sending.isPending) sending.mutate(values, { onSuccess: (answer) => go?.(answer) });
    },
  };
}
