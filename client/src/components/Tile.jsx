import { ViewTransition } from 'react';
import { Link } from 'react-router';
import { price } from '../../../shared/format.js';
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
        <div className="tile-photo">
          <ViewTransition name={`photo-${item.id}`} share="grow" default="none">
            <div className="tile-frame">
              <Photo photo={item.photo} size={tileSize} crop={0.8} eager={eager} />
            </div>
          </ViewTransition>
          <Stamp status={item.status} />
          <Tag spot={item.spot} seed={item.id} className="tile-tag" />
        </div>
        <p className="tile-price">{price(item.price)}</p>
        <h3 className="tile-title">{item.title}</h3>
        <p className="tile-time">
          {item.sample && 'Sample, '}
          {ago(item.createdAt)}
        </p>
      </Link>
      {!own && <SaveButton item={item} />}
    </article>
  );
}

export function Grid({ items, eager = 0, own }) {
  return (
    <ul className="grid">
      {items.map((item, i) => (
        <li key={item.id}>
          <Tile item={item} eager={i < eager} own={own} />
        </li>
      ))}
    </ul>
  );
}
