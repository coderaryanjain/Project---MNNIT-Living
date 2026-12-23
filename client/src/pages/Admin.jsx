import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { reasonName } from '../../../shared/reasons.js';
import { NotHere } from '../components/NotHere.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { api, del, post, put } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { ago } from '../lib/time.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import './Admin.css';

export default function Admin() {
  useTitle('Reports');
  const { data, error, refetch } = useQuery({
    queryKey: ['reports'],
    queryFn: () => api('/admin/reports'),
  });
  if (error?.status === 404) return <NotHere />;
  return (
    <div className="wrap reports">
      <h1 className="title">Reports</h1>
      {error && <Trouble error={error} retry={refetch} />}
      {data?.items.length === 0 && <p>Nothing open.</p>}
      <ul>
        {data?.items.map((report) => (
          <li key={report.id}>
            <Report report={report} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Report({ report }) {
  const { id, kind, title, reason, details, at, reporter, about, targetId, gone, hidden } = report;
  const act = useMutation({
    mutationFn: ([call, path]) => call(path),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['reports'] }),
    onError: (error) => say(error.message),
  });
  const button = (text, call, path) => (
    <button
      type="button"
      className="plain"
      disabled={act.isPending}
      onClick={() => act.mutate([call, path])}
    >
      {text}
    </button>
  );
  const listing = `/admin/listings/${targetId}/hidden`;
  const person = `/admin/people/${about.id}/suspended`;

  return (
    <article className="report">
      <h2 className="report-title">
        {gone ? (
          title
        ) : (
          <Link to={kind === 'listing' ? `/item/${targetId}` : `/people/${targetId}`}>{title}</Link>
        )}
        {gone && ' (deleted)'}
        {hidden && ' (hidden)'}
        {about.suspended && ' (suspended)'}
      </h2>
      <p>
        {reasonName(reason)}.{' '}
        <span className="muted">
          {reporter.name} reported this {kind}, {ago(at)}.
        </span>
      </p>
      {details && <p className="report-details">{details}</p>}
      <div className="report-actions">
        {kind === 'listing' &&
          !gone &&
          (hidden ? button('Show it again', del, listing) : button('Hide it', put, listing))}
        {about.id &&
          (about.suspended
            ? button(`Let ${about.name} back in`, del, person)
            : button(`Suspend ${about.name}`, put, person))}
        {button('Close the report', post, `/admin/reports/${id}/close`)}
      </div>
    </article>
  );
}
