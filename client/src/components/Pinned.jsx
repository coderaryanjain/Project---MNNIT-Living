import { Link } from 'react-router';
import { price } from '../../../shared/format.js';
import { firstName } from '../lib/names.js';
import { useMark } from '../lib/sales.js';
import { Sale } from './Sale.jsx';
import { Tag } from './Tag.jsx';

// What the chat is about, always in view above it.
export function Pinned({ chat }) {
  const { listing, deal, sale } = chat;
  if (listing.gone) {
    return (
      <div className="pinned">
        <p className="pinned-title">{listing.title}</p>
        <p className="muted">No longer listed</p>
        {sale && <Sale chat={chat} />}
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
            {status !== 'available' && !deal && !sale && `, ${status}`}
          </span>
        </span>
        <Tag spot={spot} seed={id} />
      </Link>
      {deal && <Deal chat={chat} />}
      {sale && <Sale chat={chat} />}
    </div>
  );
}

function Deal({ chat }) {
  const { listing, deal, role, other } = chat;
  const mark = useMark(listing.id);
  const button = (text, change) => (
    <button
      type="button"
      className="plain"
      disabled={mark.isPending}
      onClick={() => mark.mutate(change)}
    >
      {text}
    </button>
  );
  return (
    <div className="pinned-deal">
      <p>
        Reserved for {role === 'buyer' ? 'you' : firstName(other)} at{' '}
        <strong>{price(deal.price)}</strong>
      </p>
      {role === 'seller' && (
        <div className="pinned-choices">
          {!other.gone && button('Mark as sold', { status: 'sold', buyer: other.id })}
          {button('Put it back up', { status: 'available' })}
        </div>
      )}
    </div>
  );
}
