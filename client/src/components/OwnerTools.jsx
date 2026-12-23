import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { del, post } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { say } from '../lib/toast.js';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';
import './OwnerTools.css';

export function OwnerTools({ listing, onSold }) {
  const { id, status, hidden } = listing;
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  const oops = (error) => say(error.message);

  const mark = useMutation({
    mutationFn: (next) => post(`/listings/${id}/status`, { status: next }),
    onSuccess: (answer, next) => {
      if (next === 'sold') onSold();
      cache.setQueryData(['listing', id], answer);
      refreshLists();
    },
    onError: oops,
  });
  const remove = useMutation({
    mutationFn: () => del(`/listings/${id}`),
    onSuccess: () => {
      navigate('/me/listings', { replace: true });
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
      <div className="owner-main">
        {status !== 'sold' && (
          <button
            type="button"
            className="button"
            disabled={mark.isPending}
            onClick={() => mark.mutate('sold')}
          >
            Mark as sold
          </button>
        )}
        {status === 'available' ? (
          <button
            type="button"
            className="button line"
            disabled={mark.isPending}
            onClick={() => mark.mutate('reserved')}
          >
            Mark as reserved
          </button>
        ) : (
          <button
            type="button"
            className="button line"
            disabled={mark.isPending}
            onClick={() => mark.mutate('available')}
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
        <button type="button" className="plain" onClick={() => setAsking(true)}>
          <Icon name="trash" size={20} />
          Delete
        </button>
      </div>
      <Dialog open={asking} onClose={() => setAsking(false)} title="Delete this listing?">
        <p>It disappears for everyone, photos included. Chats about it stay in your inbox.</p>
        <div className="dialog-end">
          <button
            type="button"
            className="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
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
