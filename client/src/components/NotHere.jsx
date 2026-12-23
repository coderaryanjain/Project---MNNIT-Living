import { Link } from 'react-router';
import './NotHere.css';

export function NotHere({ title = 'There’s nothing at this address', children }) {
  return (
    <div className="wrap not-here">
      <h1 className="title">{title}</h1>
      <p>{children ?? 'Check the link, or have a look at what’s for sale.'}</p>
      <Link to="/" className="button">
        See what’s for sale
      </Link>
    </div>
  );
}

export function Broken() {
  return (
    <div className="wrap not-here">
      <h1 className="title">This page broke</h1>
      <p>Reload it. If it keeps happening, tell us on the feedback page.</p>
      <button type="button" className="button" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}
