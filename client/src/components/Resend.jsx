import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { post } from '../lib/api.js';
import { say } from '../lib/toast.js';
import './Resend.css';

// `at` is when another code may be sent. `done` hears about the new one.
export function Resend({ at, done }) {
  const left = useSecondsUntil(at);
  const again = useMutation({
    mutationFn: () => post('/auth/resend'),
    onSuccess: (answer) => {
      done(answer);
      say('Sent another one.');
    },
    onError: (error) => say(error.message),
  });
  return (
    <button
      type="button"
      className="plain resend"
      disabled={left > 0 || again.isPending}
      onClick={() => again.mutate()}
    >
      {left > 0 ? `Send another in ${left}s` : 'Send another code'}
    </button>
  );
}

function useSecondsUntil(time) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((time - now) / 1000));
}
