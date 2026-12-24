import { Session } from '../models/Session.js';
import { clearCookie, readCookie, setCookie } from './cookies.js';
import { Problem } from './errors.js';
import { hash, newToken } from './tokens.js';

const DAY = 24 * 60 * 60 * 1000;
const LIFE = 30 * DAY;

export async function openSession(site, res, user) {
  const token = newToken();
  const session = await Session.create({
    user: user._id,
    tokenHash: hash(token),
    expiresAt: new Date(Date.now() + LIFE),
  });
  setCookie(res, site.config, 'sid', token, LIFE);
  return session;
}

export async function findSession(cookieHeader) {
  const token = readCookie(cookieHeader, 'sid');
  if (!token) return null;
  const session = await Session.findOne({
    tokenHash: hash(token),
    expiresAt: { $gt: new Date() },
  }).populate('user');
  if (!session?.user || session.user.suspended) return null;
  return { session, token };
}

export const whoIsThis = (site) => async (req, res, next) => {
  const found = await findSession(req.headers.cookie);
  if (found) {
    req.session = found.session;
    req.user = found.session.user;
    // Push the expiry back once a day, so people who keep coming stay signed in.
    if (found.session.expiresAt - Date.now() < LIFE - DAY) {
      const expiresAt = new Date(Date.now() + LIFE);
      await Session.updateOne({ _id: found.session._id }, { expiresAt });
      setCookie(res, site.config, 'sid', found.token, LIFE);
    }
  }
  next();
};

export function signedIn(req, res, next) {
  if (!req.user) throw new Problem(401, 'Sign in first.');
  next();
}

export async function closeSession(site, req, res) {
  if (req.session) {
    await Session.deleteOne({ _id: req.session._id });
    site.live.signOut([req.session._id]);
  }
  clearCookie(res, site.config, 'sid');
}

export async function closeSessions(site, user, except) {
  const sessions = await Session.find({ user, _id: { $ne: except } }).distinct('_id');
  await Session.deleteMany({ _id: { $in: sessions } });
  site.live.signOut(sessions);
}
