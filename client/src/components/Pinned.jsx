import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { price } from '../../../shared/format.js';
import { post } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { firstName } from '../lib/names.js';
import { say } from '../lib/toast.js';
import { Tag } from './Tag.jsx';

// What the chat is about, always in view above it.
export function Pinned({ chat }) {
  const { listing, deal } = chat;
  if (listing.gone) {
    return (
      <div className="pinned">
        <p className="pinned-title">{listing.title}</p>
        <p className="muted">No longer listed</p>
      </div>
    );
  }
  const { id, photo, title, status, spot } = listing;
  return (
    <div className="pinned">
      <Link to={`/item/${id}`} className="pinned-link">
        <img src={photo.small} alt="" />
        <span className="pinned-words">
          <span className="pinned-title">{title}</span>
          <span>
            <strong>{price(listing.price)}</strong>
            {status !== 'available' && !deal && `, ${status}`}
          </span>
        </span>
        <Tag spot={spot} seed={id} />
      </Link>
      {deal && <Deal chat={chat} />}
    </div>
  );
}

function Deal({ chat }) {
  const { listing, deal, role, other } = chat;
  const putBack = useMutation({
    mutationFn: () => post(`/listings/${listing.id}/status`, { status: 'available' }),
    onSuccess: () => {
      for (const key of ['chat', 'listing']) cache.invalidateQueries({ queryKey: [key] });
      refreshLists();
    },
    onError: (error) => say(error.message),
  });
  return (
    <div className="pinned-deal">
      <p>
        Reserved for {role === 'buyer' ? 'you' : firstName(other)} at{' '}
        <strong>{price(deal.price)}</strong>
      </p>
      {role === 'seller' && (
        <button
          type="button"
          className="plain"
          disabled={putBack.isPending}
          onClick={() => putBack.mutate()}
        >
          Put it back up
        </button>
      )}
    </div>
  );
}
