import { Link } from 'react-router';
import { monthOf } from '../lib/time.js';
import { Icon } from './Icon.jsx';
import './Person.css';

export function Badge() {
  return (
    <span className="badge">
      <Icon name="check" size={16} />
      Verified student
    </span>
  );
}

export function PersonLine({ person }) {
  const { id, name, verified, course, year, joined, gone, sample } = person;
  if (gone) return <p className="person-name">{name}</p>;
  return (
    <div className="person">
      <p className="person-top">
        <Link to={`/people/${id}`} className="person-name">
          {name}
        </Link>
        {verified && <Badge />}
      </p>
      <p className="muted small">
        {sample && 'Sample person. '}
        {[course, year, `joined ${monthOf(joined)}`].filter(Boolean).join(', ')}
      </p>
    </div>
  );
}
