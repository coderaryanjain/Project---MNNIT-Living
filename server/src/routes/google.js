import { Router } from 'express';
import { z } from 'zod';
import { isCollegeEmail } from '../../../shared/limits.js';
import { safeNext } from '../../../shared/next.js';
import { addAccount, opensWith, ownerOf, tripsOf } from '../lib/accounts.js';
import { clearCookie, readCookie, setCookie } from '../lib/cookies.js';
import { Problem } from '../lib/errors.js';
import { name, read } from '../lib/inputs.js';
import { openSession } from '../lib/sessions.js';
import { hash, newToken } from '../lib/tokens.js';
import { meView } from '../lib/views.js';
import { Trip } from '../models/Trip.js';

const LIFE = 15 * 60 * 1000;

export function googleRoutes(site) {
  const { config, google, limits } = site;
  const router = Router();

  // These are pages people land on, so whatever goes wrong they get one of ours and not an error.
  const leadOn = (find) => async (req, res) => {
    const trip = {};
    let why;
    try {
      why = await find(req, res, trip);
    } catch (error) {
      console.error(error);
      why = 'failed';
    }
    if (res.headersSent) return;
    const next = trip.next && trip.next !== '/' && { next: trip.next };
    res.redirect(
      why
        ? `/signin?${new URLSearchParams({ google: why, ...next })}`
        : `/welcome?${new URLSearchParams({ next: trip.next })}`,
    );
  };

  router.get(
    '/',
    limits.trips,
    leadOn(async (req, res) => {
      // The same for every tab of this browser, so that two of them can be on their way at once.
      const browser = readCookie(req.headers.cookie, 'trip') || newToken();
      const [state, nonce] = [newToken(), newToken()];
      await Trip.create({
        browser: hash(browser),
        state: hash(state),
        nonce,
        next: safeNext(req.query.next),
        expiresAt: Date.now() + LIFE,
      });
      setCookie(res, config, 'trip', browser, LIFE);
      res.redirect(google.askFor({ state, nonce }));
    }),
  );

  // Says why it went wrong, or nothing if they're in or only have to say their name.
  router.get(
    '/callback',
    leadOn(async (req, res, trip) => {
      const { state, code, error } = req.query;
      if (typeof state !== 'string') return 'failed';
      const found = await Trip.findOneAndDelete({ ...tripsOf(req), state: hash(state) });
      if (!found) return 'failed';
      const { browser: before, nonce } = Object.assign(trip, found.toObject());
      if (error) return error === 'access_denied' ? 'cancelled' : 'failed';

      const { checked, ...person } = await google.whoIs(code, nonce);
      if (!checked) return 'unverified';
      const user = await ownerOf(person.email);
      if (user && !opensWith(user, person.email)) return 'badge';
      if (user?.suspended) return 'suspended';
      if (user) {
        await openSession(site, res, user);
        return '';
      }
      if (config.studentsOnly && !isCollegeEmail(person.email)) return 'students';
      // The cookie gets a new value now that it leads to a name and an address. On a shared computer
      // someone may have put in one they know, and be waiting for this. Other tabs move along.
      const browser = newToken();
      await Trip.updateMany({ browser: before }, { browser: hash(browser) });
      await Trip.create({ browser: hash(browser), ...person, expiresAt: Date.now() + LIFE });
      setCookie(res, config, 'trip', browser, LIFE);
      return '';
    }),
  );

  // The last one this browser came back from Google with.
  const newcomer = (req, email = { $ne: null }) =>
    Trip.findOne({ ...tripsOf(req), email }).sort({ _id: -1 });

  router.get('/new', async (req, res) => {
    const trip = await newcomer(req);
    res.json({ pending: trip && { name: trip.name, email: trip.email } });
  });

  router.post('/new', async (req, res) => {
    const form = read(z.object({ name, email: z.string().max(300).optional() }), req.body);
    // The address they were shown, because another tab may have come back with another one since.
    const trip = await newcomer(req, form.email);
    if (!trip) throw new Problem(410, 'That took too long. Start again with the Google button.');
    const user = await join({ name: form.name, email: trip.email });
    if (user.suspended) throw new Problem(403, 'That account can’t be used right now.');
    await openSession(site, res, user);
    await Trip.deleteMany({ browser: trip.browser });
    clearCookie(res, config, 'trip');
    res.json({ user: meView(user, config) });
  });

  return router;
}

// They may have joined some other way since, or pressed the button twice.
async function join(person) {
  let user = await ownerOf(person.email);
  try {
    user ??= await addAccount(person);
  } catch (error) {
    if (error.code !== 11000) throw error;
    user = await ownerOf(person.email);
  }
  if (user && opensWith(user, person.email)) return user;
  throw new Problem(409, 'That address has been added to another account in the meantime.');
}
