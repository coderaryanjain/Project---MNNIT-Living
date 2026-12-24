import { CATEGORIES, CONDITIONS } from '../../../shared/categories.js';
import { SPOTS } from '../../../shared/spots.js';

export const SORTS = [
  { key: 'new', name: 'Newest' },
  { key: 'low', name: 'Cheapest' },
  { key: 'high', name: 'Dearest' },
];

const has = (list, key) => list.some((item) => item.key === key);
const several = (list, value) => (value ?? '').split(',').filter((key) => has(list, key));
const amount = (value) => (/^\d{1,7}$/.test(value ?? '') ? Number(value) : null);

// The address bar is the only place filters are kept.
export function readFilters(params) {
  const category = params.get('category');
  const sort = params.get('sort');
  return {
    q: params.get('q')?.slice(0, 80) ?? '',
    category: category === 'free' || has(CATEGORIES, category) ? category : '',
    condition: several(CONDITIONS, params.get('condition')),
    at: several(SPOTS, params.get('at')),
    min: amount(params.get('min')),
    max: amount(params.get('max')),
    sort: has(SORTS, sort) ? sort : 'new',
  };
}

export function writeFilters({ q, category, condition, at, min, max, sort }) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category) params.set('category', category);
  if (condition.length) params.set('condition', condition.join(','));
  if (at.length) params.set('at', at.join(','));
  if (min !== null) params.set('min', min);
  if (max !== null) params.set('max', max);
  if (sort !== 'new') params.set('sort', sort);
  return params;
}

export const noFilters = readFilters(new URLSearchParams());

// Everything except the words and the category, which have their own places on the page.
export const countFilters = ({ condition, at, min, max, sort }) =>
  (condition.length > 0) + (at.length > 0) + (min !== null || max !== null) + (sort !== 'new');
