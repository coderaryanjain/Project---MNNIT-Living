import { useEffect } from 'react';
import { cache } from '../lib/cache.js';
import { useItems } from '../lib/queries.js';
import { dropLooked, forgetRecent, useRecent } from '../lib/recent.js';
import { Tile } from './Tile.jsx';
import './Looked.css';

// The row as it was last time, so that Back finds the page as long as it was left.
const before = () =>
  cache.getQueriesData({ queryKey: ['items', 'looked'] }).findLast(([, data]) => data)?.[1];

// What someone looked at in this browser, the latest first, as far as it can still be bought.
export function Looked() {
  const { looked } = useRecent();
  const asked = looked.join(',');
  const { data, isPlaceholderData } = useItems(['looked', asked], `/listings/again?ids=${asked}`, {
    enabled: looked.length > 1,
    placeholderData: before,
  });
  const items = looked.map((id) => data?.items.find((item) => item.id === id)).filter(Boolean);

  const there = isPlaceholderData ? undefined : data?.items.map(({ id }) => id).join(',');
  useEffect(() => {
    if (there === undefined) return;
    const gone = asked.split(',').filter((id) => !there.includes(id));
    if (gone.length) dropLooked(gone);
  }, [asked, there]);

  if (items.length < 2) return null;
  return (
    <section className="wrap looked" aria-labelledby="looked">
      <div className="looked-top">
        <h2 id="looked" className="subtitle">
          You looked at these
        </h2>
        <button
          type="button"
          className="plain"
          onClick={() => {
            forgetRecent();
            // The button goes with the row.
            document.getElementById('content').focus({ preventScroll: true });
          }}
        >
          Clear
        </button>
      </div>
      <ul className="looked-row">
        {items.map((item) => (
          <li key={item.id}>
            <Tile item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
