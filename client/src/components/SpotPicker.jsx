import { SPOTS } from '../../../shared/spots.js';
import { Icon } from './Icon.jsx';
import { Tag } from './Tag.jsx';
import './SpotPicker.css';

// All the painted names. One can be picked, or several with `several`.
export function SpotPicker({ name = 'spot', value, onChange, several = false, describedBy }) {
  const picked = several ? value : [value];
  const pick = (key, on) => {
    if (!several) onChange(key);
    else onChange(on ? [...value, key] : value.filter((item) => item !== key));
  };
  return (
    <div className="spots">
      {SPOTS.map((spot) => (
        <label key={spot.key} className="spot">
          <input
            type={several ? 'checkbox' : 'radio'}
            name={name}
            className="unseen"
            checked={picked.includes(spot.key)}
            aria-describedby={describedBy}
            onChange={(event) => pick(spot.key, event.target.checked)}
          />
          <Tag spot={spot.key} />
          <span className="spot-check">
            <Icon name="check" size={16} />
          </span>
        </label>
      ))}
    </div>
  );
}
