import { dayInIndia } from '../../../shared/format.js';

const DAY = 24 * 60 * 60 * 1000;
const LASTS = 45 * DAY;
const ASK_AFTER = 30 * DAY;

// A leaving date counts up to and including the day itself. After that it's as if it was never set.
export const stillLeaving = (date) => (date && date >= dayInIndia() ? date : null);

// How long a listing stays in the market unless its seller says it's still there. Kept as a date
// and compared when someone looks, because the free server sleeps and would miss a timer.
export const freshUntil = ({ sample }) =>
  sample ? new Date('9999-12-31') : new Date(Date.now() + LASTS);

export function stillThere({ status, freshUntil: until }) {
  if (status === 'sold') return 'fine';
  const left = until - Date.now();
  if (left <= 0) return 'gone';
  return left < LASTS - ASK_AFTER ? 'asking' : 'fine';
}
