import { Link } from 'react-router';
import { aboutPerson } from '../lib/time.js';
import './Person.css';

// Mint paint with ink on it, cut by hand like the edges of the hostel names.
const Mark = ({ children, ...rest }) => (
  <svg className="mark" viewBox="0 0 24 24" {...rest}>
    {children}
    <path
      className="mark-paint"
      d="M12.3.4 15.6 3.4 20.3 3.3 20.5 8.7 23.6 11.7 20.6 15.6 20.3 20.7 15.7 20.3 11.7 23.6 8.2 20.5 3.8 20.2 3.7 15.7 0 11.7 3.9 8.4 3.5 3.5 8.2 3.5Z"
    />
    <path className="mark-tick" d="M6.9 12.4 10.4 15.9 17.1 8.5" />
  </svg>
);

export const Badge = () => (
  <span className="badge">
    <Mark aria-hidden="true" />
    Verified student
  </span>
);

// The mark alone, for right behind a name where the words don't fit.
export const Verified = () => (
  <Mark role="img">
    <title>Verified student</title>
  </Mark>
);

// A name in a line of text, with the mark if they're verified.
export function Name({ of: { name, verified } }) {
  if (!verified) return name;
  return (
    <span className="marked">
      <span>{name}</span>
      <Verified />
    </span>
  );
}

// The same, leading to their page.
export const NameLink = ({ person }) =>
  person.gone ? (
    person.name
  ) : (
    <Link to={`/people/${person.id}`} className="name-link">
      <Name of={person} />
    </Link>
  );

export function PersonLine({ person }) {
  const { id, name, verified, gone } = person;
  if (gone) return <p className="person-name">{name}</p>;
  return (
    <div className="person">
      <p className="person-top">
        <Link to={`/people/${id}`} className="person-name">
          {name}
        </Link>
        {verified && <Badge />}
      </p>
      <p className="muted small">{aboutPerson(person)}</p>
    </div>
  );
}
