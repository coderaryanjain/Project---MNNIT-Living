import { ViewTransition } from 'react';
import { Link } from 'react-router';
import { plainDay, price } from '../../../shared/format.js';
import { ago } from '../lib/time.js';
import { Photo } from './Photo.jsx';
import { SaveButton } from './SaveButton.jsx';
import { Stamp } from './Stamp.jsx';
import { Tag } from './Tag.jsx';
import './Tile.css';

export function Tile({ item, eager = false, rank, own = false }) {
  return (
    <article className="tile">
      <Link to={`/item/${item.id}`} className="tile-link">
        <TileFace item={item}>
          <ViewTransition name={`photo-${item.id}`} share="grow" default="none">
            <div className="tile-frame">
              <Photo photo={item.photo} tile eager={eager} rank={rank} />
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
        <ViewTransition name={`stamp-${item.id}`} share="ride" default="none">
          <Stamp status={item.status} />
        </ViewTransition>
        <ViewTransition name={`tag-${item.id}`} share="ride" default="none">
          <Tag spot={item.spot} seed={item.id} className="tile-tag" />
        </ViewTransition>
      </div>
      <p className="tile-price">{item.price === null ? 'Price' : price(item.price)}</p>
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
export function Grid({ items, eager = 0, rank, own, after }) {
  return (
    <ul className="grid">
      {items.map((item, i) => (
        <li key={item.id}>
          <Tile item={item} eager={i < eager} rank={rank} own={own} />
          {after?.(item)}
        </li>
      ))}
    </ul>
  );
}
