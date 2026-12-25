import { Icon } from './Icon.jsx';
import './Suggestions.css';

// The list under the search box. `at` is the one the arrow keys have got to.
export function Suggestions({ id, options, at, onPick, onClear }) {
  const last = options[0].search !== undefined;
  return (
    // Pressing something in here leaves the cursor in the box.
    <div className="suggest" onMouseDown={(event) => event.preventDefault()}>
      {last && (
        <div className="suggest-top">
          <p className="small muted">You searched for</p>
          <button type="button" className="plain" onClick={onClear}>
            Clear
          </button>
        </div>
      )}
      <ul id={id} role="listbox" aria-label={last ? 'Your last searches' : 'Suggestions'}>
        {options.map((option, i) => (
          <li
            key={option.key}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            onClick={() => onPick(option)}
          >
            <Icon name={option.category ? 'shop' : 'search'} size={20} />
            <span>
              {option.category ? `Everything in ${option.name}` : (option.title ?? option.search)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
