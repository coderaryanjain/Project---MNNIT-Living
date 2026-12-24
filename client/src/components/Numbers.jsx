import { useQuery } from '@tanstack/react-query';
import { price } from '../../../shared/format.js';
import { api } from '../lib/api.js';
import { Trouble } from './Trouble.jsx';
import './Numbers.css';

const names = {
  people: 'People who joined',
  verified: 'Verified students',
  up: 'Things up now',
  posted: 'Things posted',
  sold: 'Things sold',
  chats: 'Chats started',
  offers: 'Offers accepted',
  wanted: 'Wanted posts up now',
};
const count = new Intl.NumberFormat('en-IN');

// How the site is doing. Only admins get this.
export function Numbers() {
  const { data, error, refetch } = useQuery({
    queryKey: ['numbers'],
    queryFn: () => api('/admin/numbers'),
  });
  if (error) return <Trouble error={error} retry={refetch} />;
  if (!data) return null;
  return (
    <>
      <section aria-labelledby="numbers">
        <h2 id="numbers" className="subtitle">
          Numbers
        </h2>
        <table className="numbers">
          <thead>
            <tr>
              <td />
              <th scope="col">In all</th>
              <th scope="col">Last 7 days</th>
            </tr>
          </thead>
          <tbody>
            {data.numbers.map(({ key, all, week, rupees }) => (
              <tr key={key}>
                <th scope="row">{names[key]}</th>
                <Cell number={all} rupees={rupees?.all} />
                <Cell number={week} rupees={rupees?.week} />
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section aria-labelledby="missed">
        <h2 id="missed" className="subtitle">
          Looked for, not found
        </h2>
        <p className="muted">
          {data.missed.length
            ? 'What people searched for in the last 30 days when nobody had one.'
            : 'When a search finds nothing, what it was for shows up here.'}
        </p>
        <ol className="missed">
          {data.missed.map(({ words, times }) => (
            <li key={words}>
              <span>{words}</span>
              <span className="muted">{times === 1 ? 'once' : `${count.format(times)} times`}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

const Cell = ({ number, rupees }) => (
  <td>
    <span className="numbers-count">{count.format(number)}</span>
    {rupees > 0 && <span className="muted small"> for {price(rupees)}</span>}
  </td>
);
