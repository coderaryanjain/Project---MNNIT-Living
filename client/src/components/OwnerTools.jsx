import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, del } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { useMark } from '../lib/sales.js';
import { say } from '../lib/toast.js';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';
import { StillThere } from './StillThere.jsx';
import { WhoBought } from './WhoBought.jsx';
import './OwnerTools.css';

export function OwnerTools({ listing, onSold }) {
  const { id, status, hidden } = listing;
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  const oops = (error) => say(error.message);

  const [people, setPeople] = useState(null);
  const mark = useMark(id, (next) => {
    setPeople(null);
    if (next === 'sold') onSold();
  });
  // Nobody has written about it, so there's nobody to ask about.
  const sell = useMutation({
    mutationFn: () => api(`/listings/${id}/buyers`),
    onSuccess: (answer) => {
      if (answer.people.length) setPeople(answer.people);
      else mark.mutate({ status: 'sold' });
    },
    onError: oops,
  });
  const busy = mark.isPending || sell.isPending;
  const remove = useMutation({
    mutationFn: () => del(`/listings/${id}`),
    onSuccess: () => {
      say('Deleted.');
      cache.invalidateQueries({ queryKey: ['listing', id], refetchType: 'none' });
      refreshLists();
    },
    onError: oops,
  });

  return (
    <div className="owner">
      {hidden && (
        <p className="owner-note">
          <Icon name="alert" size={20} />
          An admin has hidden this, so only you can see it. Ask about it on the feedback page.
        </p>
      )}
      <StillThere item={listing} />
      <div className="owner-main">
        {status !== 'sold' && (
          <button type="button" className="button" disabled={busy} onClick={() => sell.mutate()}>
            Mark as sold
          </button>
        )}
        {status === 'available' ? (
          <button
            type="button"
            className="button line"
            disabled={busy}
            onClick={() => mark.mutate({ status: 'reserved' })}
          >
            Mark as reserved
          </button>
        ) : (
          <button
            type="button"
            className="button line"
            disabled={busy}
            onClick={() => mark.mutate({ status: 'available' })}
          >
            Put it back up
          </button>
        )}
      </div>
      <div className="owner-more">
        <Link to={`/item/${id}/edit`} className="plain">
          <Icon name="pencil" size={20} />
          Edit
        </Link>
        {status !== 'sold' && (
          <Link to={`/item/${id}/notice`} className="plain">
            <Icon name="print" size={20} />
            Print a notice
          </Link>
        )}
        <button type="button" className="plain" onClick={() => setAsking(true)}>
          <Icon name="trash" size={20} />
          Delete
        </button>
      </div>
      <WhoBought
        people={people}
        busy={busy}
        onPick={(buyer) => mark.mutate({ status: 'sold', buyer })}
        onClose={() => setPeople(null)}
      />
      <Dialog open={asking} onClose={() => setAsking(false)} title="Delete this listing?">
        <p>It disappears for everyone, photos included. Chats about it stay in your inbox.</p>
        <div className="dialog-end">
          <button
            type="button"
            className="button"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => navigate('/me/listings', { replace: true }),
              })
            }
          >
            Delete it
          </button>
          <button type="button" className="button line" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </div>
      </Dialog>
    </div>
  );
}
