import { startTransition, useMemo, useOptimistic } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CATEGORIES } from '../../../shared/categories.js';
import { BoardSwitch } from '../components/BoardSwitch.jsx';
import { CategoryTabs } from '../components/CategoryTabs.jsx';
import { FilterRow } from '../components/FilterRow.jsx';
import { Headline } from '../components/Headline.jsx';
import { Looked } from '../components/Looked.jsx';
import { Grid } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { countFilters, readFilters, writeFilters } from '../lib/filters.js';
import { useMarket } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import './Browse.css';

export default function Browse() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const current = useMemo(() => readFilters(params), [params]);
  const market = useMarket(current);
  // A pick shows at once and counts for the next one, even before the address has changed.
  const [filters, show] = useOptimistic(current);
  const first = market.data?.pages[0];
  const items = market.data?.pages.flatMap((page) => page.items) ?? [];
  const narrowed = Boolean(filters.q || filters.category || countFilters(filters));
  const none = first?.counts.all === 0 && !countFilters(filters);

  const change = (part) => {
    const next = { ...filters, ...part };
    startTransition(async () => {
      show(next);
      const search = writeFilters(next).toString();
      await navigate({ pathname: '/', search }, { preventScrollReset: true });
    });
  };

  const name =
    filters.category === 'free'
      ? 'Free'
      : CATEGORIES.find((item) => item.key === filters.category)?.name;
  useTitle(filters.q ? `“${filters.q}”` : name);

  return (
    <>
      {narrowed ? <Results filters={filters} name={name} total={first?.total} /> : <Headline />}
      <div className="wrap market">
        {!none && (
          <>
            <CategoryTabs counts={first?.counts} filters={filters} />
            <FilterRow filters={filters} change={change} total={first?.total} />
          </>
        )}
        {market.isError && !market.isFetchNextPageError && (
          <Trouble error={market.error} retry={market.refetch} />
        )}
        {market.isPending && <Waiting />}
        {first && items.length === 0 && <Nothing filters={filters} change={change} />}
        {items.length > 0 && (
          <div className={market.isPlaceholderData ? 'market-stale' : undefined}>
            <h2 className="unseen">{name ?? 'Everything for sale'}</h2>
            <Grid items={items} eager={narrowed ? 6 : 0} rank={narrowed ? undefined : 'low'} />
          </div>
        )}
        {market.isFetchNextPageError && <Trouble error={market.error} />}
        {market.hasNextPage && (
          <p className="market-more">
            <button
              type="button"
              className="button line"
              disabled={market.isFetchingNextPage}
              onClick={() => market.fetchNextPage()}
            >
              Show more
            </button>
          </p>
        )}
      </div>
      {!narrowed && <Looked />}
    </>
  );
}

function Results({ filters, name, total }) {
  const where = filters.q && name ? ` in ${name}` : '';
  return (
    <div className="paint">
      <div className="wrap results">
        <BoardSwitch />
        <h1 className="title">{filters.q ? `“${filters.q}”${where}` : (name ?? 'Everything')}</h1>
        <p role="status">
          {total === 0 && <span className="unseen">Nothing found</span>}
          {total > 0 && (total === 1 ? '1 thing' : `${total} things`)}
        </p>
      </div>
    </div>
  );
}

function Nothing({ filters, change }) {
  const narrowed = countFilters(filters) > 0;
  if (!filters.q && !filters.category && !narrowed) return null;
  const advice = narrowed
    ? 'Try fewer filters, or say'
    : filters.q
      ? 'Try a shorter word, or say'
      : 'Say';
  return (
    <div className="nothing">
      <h2 className="subtitle">Nothing like that right now</h2>
      <p>{advice} what you need, so that whoever has one can find you.</p>
      <div className="nothing-next">
        <Link
          to={`/wanted/new?${new URLSearchParams({ what: filters.q, category: filters.category })}`}
          className="button"
        >
          Post it as wanted
        </Link>
        {narrowed && (
          <button
            type="button"
            className="button line"
            onClick={() => change({ condition: [], at: [], min: null, max: null, sort: 'new' })}
          >
            Clear the filters
          </button>
        )}
      </div>
    </div>
  );
}

function Waiting() {
  return (
    <ul className="grid" aria-label="Loading">
      {Array.from({ length: 10 }, (_, i) => (
        <li key={i} className="waiting" />
      ))}
    </ul>
  );
}
