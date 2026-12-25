import { useState } from 'react';
import { Link } from 'react-router';
import { price } from '../../../shared/format.js';
import { headlineSize, isWide } from '../../../shared/photo.js';
import { useItems } from '../lib/queries.js';
import { BoardSwitch } from './BoardSwitch.jsx';
import { Icon } from './Icon.jsx';
import { Photo } from './Photo.jsx';
import { Tag } from './Tag.jsx';
import './Headline.css';

// The headline is something that's really for sale. It only changes when someone asks.
export function Headline() {
  const { data } = useItems('picks', '/listings/picks', { staleTime: Infinity });
  const [turn, setTurn] = useState(0);
  if (!data) return <div className="paint headline-empty" />;

  const { items } = data;
  if (!items.length) return <EmptyHeadline />;
  const item = items[turn % items.length];
  const next = items[(turn + 1) % items.length];

  return (
    <div className="paint">
      <div className={isWide(item.photo) ? 'wrap headline' : 'wrap headline headline-upright'}>
        <div className="headline-words">
          <BoardSwitch />
          <h1 className={item.title.length > 32 ? 'headline-long' : undefined} aria-live="polite">
            <Link to={`/item/${item.id}`}>
              {item.title}, going {item.price ? `for ${price(item.price)}` : 'free'}
              {item.spot && ' at '}
              <Tag key={`${item.id}${turn}`} spot={item.spot} seed={item.id} wet={turn > 0} />
            </Link>
          </h1>
          {items.length > 1 && (
            <button type="button" className="plain headline-next" onClick={() => setTurn(turn + 1)}>
              <Icon name="again" size={20} />
              Show me another
            </button>
          )}
        </div>
        <Link to={`/item/${item.id}`} className="headline-photo" tabIndex={-1} aria-hidden="true">
          <Photo
            key={item.id}
            photo={item.photo}
            size={headlineSize(item.photo)}
            eager
            rank="high"
          />
        </Link>
        {turn > 0 && next !== item && (
          <div hidden>
            <Photo photo={next.photo} size={headlineSize(next.photo)} eager />
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyHeadline() {
  return (
    <div className="paint">
      <div className="wrap headline">
        <div className="headline-words">
          <BoardSwitch />
          <h1>Nothing’s for sale yet. Be the first.</h1>
          <Link to="/sell" className="button">
            Sell something
          </Link>
        </div>
      </div>
    </div>
  );
}
