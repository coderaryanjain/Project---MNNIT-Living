import { Problem } from './errors.js';

// Browsers send Origin with every write, so a mismatch means another site is behind it.
export function sameOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function refuseOtherSites(req, res, next) {
  if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) {
    throw new Problem(403, 'That request came from another site.');
  }
  next();
}
