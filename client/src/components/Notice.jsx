import { Link } from 'react-router';
import { ago } from '../lib/time.js';
import { inWords } from '../lib/wanted.js';
import { ReportButton } from './ReportButton.jsx';
import { Tag } from './Tag.jsx';
import './Notice.css';

// One thing somebody needs, set large like a note on a board. `children` is what you can do about it.
export function Notice({ post, children }) {
  const { id, note, spot, person, at, sample, mine } = post;
  return (
    <article className="notice">
      <div className="notice-words">
        <h3>{inWords(post)}</h3>
        {note && <p className="notice-note">{note}</p>}
        <div className="notice-facts">
          <Tag spot={spot} seed={id} />
          <p className="muted">
            {mine ? 'You' : <Link to={`/people/${person.id}`}>{person.name}</Link>},{' '}
            <span className="notice-when">
              {ago(at)}
              {sample && ', sample'}
            </span>
          </p>
          {!mine && (
            <ReportButton path={`/wanted/${id}`} what="this post" className="plain report-quiet" />
          )}
        </div>
      </div>
      <div className="notice-end">{children}</div>
    </article>
  );
}
