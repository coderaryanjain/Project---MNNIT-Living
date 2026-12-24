import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { post } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { say } from '../lib/toast.js';
import './StillThere.css';

// Asked after 30 days. After 45 without an answer it has left the market, and this brings it back.
export function StillThere({ item, elsewhere = false }) {
  const { id, stillThere } = item;
  const keep = useMutation({
    mutationFn: () => post(`/listings/${id}/fresh`),
    onSuccess: (answer) => {
      cache.setQueryData(['listing', id], answer);
      refreshLists();
      say('Good. It’s up for another 45 days.');
    },
    onError: (error) => say(error.message),
  });
  if (!stillThere || stillThere === 'fine') return null;
  const gone = stillThere === 'gone';
  return (
    <div className="still">
      <p>
        {gone
          ? 'It’s been 45 days, so this has left the market. Still have it?'
          : 'It’s been a month. Still have it?'}
      </p>
      <button
        type="button"
        className="button line"
        disabled={keep.isPending}
        onClick={() => keep.mutate()}
      >
        {gone ? 'Yes, put it back' : 'Yes, keep it up'}
      </button>
      {elsewhere && (
        <Link to={`/item/${id}`} className="plain">
          It’s gone
        </Link>
      )}
    </div>
  );
}
