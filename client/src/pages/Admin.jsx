import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { reasonName } from '../../../shared/reasons.js';
import { NotHere } from '../components/NotHere.jsx';
import { Numbers } from '../components/Numbers.jsx';
import { Name } from '../components/Person.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { api, del, post, put } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { ago } from '../lib/time.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import './Admin.css';

export default function Admin() {
  useTitle('Reports and numbers');
  const { data, error, refetch } = useQuery({
    queryKey: ['reports'],
    queryFn: () => api('/admin/reports'),
  });
  if (error?.status === 404) return <NotHere />;
  return (
    <div className="wrap admin">
      <div className="reports">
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
        {data?.off.length > 0 && (
          <section aria-labelledby="off">
            <h2 id="off" className="subtitle">
              Hidden or suspended
            </h2>
            <ul>
              {data.off.map((item) => (
                <li key={item.id}>
                  <Off item={item} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {data && (
        <div className="admin-numbers">
          <Numbers />
        </div>
      )}
    </div>
  );
}

const names = {
  listing: 'listing',
  person: 'person',
  wanted: 'wanted post',
  review: 'review',
  photo: 'photo',
};
const places = {
  listing: (id) => `/item/${id}`,
  person: (id) => `/people/${id}`,
  wanted: () => '/wanted',
};

const hiding = (kind, id) => `/admin/${kind === 'wanted' ? 'wanted' : 'listings'}/${id}/hidden`;
const suspending = (id) => `/admin/people/${id}/suspended`;

function useAct() {
  const act = useMutation({
    mutationFn: ([call, path]) => call(path),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['reports'] }),
    onError: (error) => say(error.message),
  });
  return (text, call, path) => (
    <button
      type="button"
      className="plain"
      disabled={act.isPending}
      onClick={() => act.mutate([call, path])}
    >
      {text}
    </button>
  );
}

// Things stay on this list until they're undone, even when nobody has a report about them open.
function Off({ item: { kind, id, title, verified } }) {
  const button = useAct();
  return (
    <div className="off">
      <p>
        <strong>
          <Name of={{ name: title, verified }} />
        </strong>{' '}
        <span className="muted">{names[kind]}</span>
      </p>
      {kind === 'person'
        ? button(`Let ${title} back in`, del, suspending(id))
        : button('Show it again', del, hiding(kind, id))}
    </div>
  );
}

function Report({ report }) {
  const { id, kind, title, reason, details, at, reporter, about, targetId, gone, hidden } = report;
  const { photo } = report;
  const button = useAct();
  const target = hiding(kind, targetId);
  const person = suspending(about.id);
  const what = <Name of={{ name: title, verified: kind === 'person' && about.verified }} />;

  return (
    <article className="report">
      <h2 className="report-title">
        {gone || !places[kind] ? what : <Link to={places[kind](targetId)}>{what}</Link>}
        {gone && ' (deleted)'}
        {hidden && ' (hidden)'}
        {about.suspended && ' (suspended)'}
      </h2>
      <p>
        {reasonName(reason)}.{' '}
        <span className="muted">
          <Name of={reporter} /> reported this {names[kind]}, {ago(at)}.
        </span>
      </p>
      {details && <p className="report-details">{details}</p>}
      {photo && (
        <img
          className="report-photo"
          src={photo.medium}
          width={photo.width}
          height={photo.height}
          alt={`The photo ${about.name} sent`}
        />
      )}
      <div className="report-actions">
        {['review', 'photo'].includes(kind) &&
          !gone &&
          button('Remove it', del, `/admin/${kind}s/${targetId}`)}
        {['listing', 'wanted'].includes(kind) &&
          !gone &&
          (hidden ? button('Show it again', del, target) : button('Hide it', put, target))}
        {about.id &&
          (about.suspended
            ? button(`Let ${about.name} back in`, del, person)
            : button(`Suspend ${about.name}`, put, person))}
        {button('Close the report', post, `/admin/reports/${id}/close`)}
      </div>
    </article>
  );
}
