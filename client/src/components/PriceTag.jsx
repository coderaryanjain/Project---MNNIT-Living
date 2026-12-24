import { price } from '../../../shared/format.js';
import './PriceTag.css';

// An amount painted the way the hostel names are. Crossed out once it no longer counts.
export function PriceTag({ amount, seed, over = false }) {
  const edge = (seed.charCodeAt(seed.length - 1) % 3) + 1;
  return (
    <span className={`tag tag-${edge} price-tag ${over ? 'price-tag-over' : 'tag-ink'}`}>
      <span>{price(amount)}</span>
    </span>
  );
}
