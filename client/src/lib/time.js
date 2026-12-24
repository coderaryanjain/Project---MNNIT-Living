const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const dayAndYear = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const monthAndYear = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const midnight = (date) => new Date(date).setHours(0, 0, 0, 0);

export function ago(date, now = Date.now()) {
  const then = new Date(date);
  const gap = now - then;
  if (gap < MINUTE) return 'just now';
  if (gap < HOUR) return relative.format(-Math.floor(gap / MINUTE), 'minute');
  const days = Math.round((midnight(now) - midnight(then)) / DAY);
  if (days === 0) return relative.format(-Math.floor(gap / HOUR), 'hour');
  if (days < 14) return relative.format(-days, 'day');
  if (days < 45) return relative.format(-Math.round(days / 7), 'week');
  return then.getFullYear() === new Date(now).getFullYear()
    ? day.format(then)
    : dayAndYear.format(then);
}

export const clockTime = (date) => clock.format(new Date(date));
// For lists, where there's only room for a word.
export function shortTime(date, now = Date.now()) {
  const days = Math.round((midnight(now) - midnight(date)) / DAY);
  if (days === 0) return clockTime(date);
  return days === 1 ? 'Yesterday' : day.format(new Date(date));
}

// The line under a name: what they study, if they said, and since when they've been here.
export function aboutPerson({ course, year, joined }) {
  const known = [course, year].filter(Boolean);
  const since = `joined ${monthAndYear.format(new Date(joined))}`;
  return known.length ? [...known, since].join(', ') : since.replace('j', 'J');
}

export function dayName(date, now = Date.now()) {
  const days = Math.round((midnight(now) - midnight(date)) / DAY);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return weekday.format(new Date(date));
}
