import { findSpot } from '../../../shared/spots.js';
import './Tag.css';

// A painted hostel name. `seed` is usually the listing id, so the same thing keeps the same edge.
export function Tag({ spot, seed = spot, wet = false, className = '' }) {
  const place = findSpot(spot);
  if (!place) return null;
  const edge = (seed.charCodeAt(seed.length - 1) % 3) + 1;
  const classes = ['tag', `tag-${edge}`, !place.hostel && 'tag-ink', wet && 'tag-wet', className];
  return (
    <span className={classes.filter(Boolean).join(' ')} title={place.name}>
      <span style={{ '--paint': place.paint, '--lettering': place.ink }}>{place.tag}</span>
    </span>
  );
}
