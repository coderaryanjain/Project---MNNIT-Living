import { Link } from 'react-router';
import { CATEGORIES } from '../../../shared/categories.js';
import { writeFilters } from '../lib/filters.js';
import { useChosenTab } from '../lib/tabs.js';
import './CategoryTabs.css';

export function CategoryTabs({ counts = {}, filters }) {
  const row = useChosenTab(filters.category);
  const tabs = [
    { key: '', name: 'Everything', count: counts.all },
    ...CATEGORIES.map((item) => ({ ...item, count: counts[item.key] })),
    { key: 'free', name: 'Free', count: counts.free },
  ].filter((tab) => tab.count || tab.key === '' || tab.key === filters.category);

  return (
    <nav ref={row} className="tabs" aria-label="Categories">
      {tabs.map(({ key, name, count = 0 }) => (
        <Link
          key={key}
          to={{ pathname: '/', search: writeFilters({ ...filters, category: key }).toString() }}
          className="tab"
          aria-current={key === filters.category ? 'true' : undefined}
          preventScrollReset
        >
          {name} <span className="tab-count">{count}</span>
        </Link>
      ))}
    </nav>
  );
}
