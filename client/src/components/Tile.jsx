import { ViewTransition } from 'react';
import { Link } from 'react-router';
import { plainDay, price } from '../../../shared/format.js';
import { ago } from '../lib/time.js';
import { Photo } from './Photo.jsx';
import { SaveButton } from './SaveButton.jsx';
import { Stamp } from './Stamp.jsx';
import { Tag } from './Tag.jsx';
import './Tile.css';

const tileSize = '(min-width: 1200px) 18vw, (min-width: 760px) 30vw, 46vw';

export function Tile({ item, eager = false, own = false }) {
  return (
    <article className="tile">
      <Link to={`/item/${item.id}`} className="tile-link">
        <TileFace item={item}>
          <ViewTransition name={`photo-${item.id}`} share="grow" default="none">
            <div className="tile-frame">
              <Photo photo={item.photo} size={tileSize} crop={0.8} eager={eager} />
            </div>
          </ViewTransition>
        </TileFace>
      </Link>
      {!own && <SaveButton item={item} />}
    </article>
  );
}

// What people see of a listing in the market. The sell form shows it too, as it's being written.
export function TileFace({ item, children }) {
  return (
    <>
      <div className="tile-photo">
        {children}
        <Stamp status={item.status} />
        <Tag spot={item.spot} seed={item.id} className="tile-tag" />
      </div>
      <p className="tile-price">{item.price === null ? '₹' : price(item.price)}</p>
      <h3 className="tile-title">{item.title}</h3>
      {item.goBy ? (
        <p className="tile-time tile-go">
          {item.sample && 'Sample, '}
          {item.sample ? 'must' : 'Must'} go by {plainDay(item.goBy)}
        </p>
      ) : (
        <p className="tile-time">
          {item.sample && 'Sample, '}
          {item.createdAt ? ago(item.createdAt) : 'just now'}
        </p>
      )}
      {item.drop > 0 && (
        <p className="tile-time tile-go">{price(item.drop)} less than when you saved it</p>
      )}
    </>
  );
}

// `after` adds something under a tile, outside its link.
export function Grid({ items, eager = 0, own, after }) {
  return (
    <ul className="grid">
      {items.map((item, i) => (
        <li key={item.id}>
          <Tile item={item} eager={i < eager} own={own} />
          {after?.(item)}
        </li>
      ))}
    </ul>
  );
}
