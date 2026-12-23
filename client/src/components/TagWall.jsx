import { SPOTS } from '../../../shared/spots.js';
import { Tag } from './Tag.jsx';
import './TagWall.css';

// Every painted name together, the way they end up on a hostel wall.
export function TagWall() {
  return (
    <div className="wall paint" aria-hidden="true">
      {SPOTS.map((spot) => (
        <Tag key={spot.key} spot={spot.key} />
      ))}
    </div>
  );
}
