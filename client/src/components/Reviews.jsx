import { ago } from '../lib/time.js';
import { NameLink } from './Person.jsx';
import { ReportButton } from './ReportButton.jsx';
import './Reviews.css';

function inWords({ good, total }) {
  if (total === 1) return good ? '1 person says it went well' : '1 person says it didn’t go well';
  return `${good} of ${total} people say it went well`;
}

export function Reviews({ reviews, me }) {
  if (!reviews.total) return null;
  return (
    <section aria-labelledby="reviews">
      <h2 id="reviews" className="subtitle">
        {inWords(reviews)}
      </h2>
      <ul className="reviews">
        {reviews.items.map(({ id, text, from, at }) => (
          <li key={id}>
            <p className="review-text">{text || 'It didn’t go well.'}</p>
            <p className="review-from muted">
              <span>
                <NameLink person={from} />, <span className="review-when">{ago(at)}</span>
              </span>
              {from.id !== me && (
                <ReportButton
                  path={`/reviews/${id}`}
                  what="this review"
                  className="plain report-quiet"
                />
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
