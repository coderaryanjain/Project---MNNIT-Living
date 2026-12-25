const LONGEST = 500;

// Where someone was going before they had to sign in. Only ever a page of this site.
export const safeNext = (next) =>
  typeof next === 'string' && next.length <= LONGEST && /^\/(?![/\\])[^\s\\]*$/.test(next)
    ? next
    : '/';
