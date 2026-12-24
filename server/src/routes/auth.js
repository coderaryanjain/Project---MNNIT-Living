import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { COLLEGE_DOMAIN, isCollegeEmail } from '../../../shared/limits.js';
import { addAccount, ALREADY, badge, tripsOf } from '../lib/accounts.js';
import { findCode, pendingCode, resendCode, spendCode, startCode } from '../lib/codes.js';
import { clearCookie } from '../lib/cookies.js';
import { Problem } from '../lib/errors.js';
import { code, email, name, password, read } from '../lib/inputs.js';
import { closeSession, closeSessions, openSession } from '../lib/sessions.js';
import { meView } from '../lib/views.js';
import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { googleRoutes } from './google.js';

const joinForm = z.object({ name, email, password });
const signInForm = z.object({
  email,
  password: z.string('Type your password.').min(1, 'Type your password.').max(200),
});

export function authRoutes(site) {
  const { config, limits } = site;
  const router = Router();

  router.post('/signout', async (req, res) => {
    await closeSession(site, req, res);
    // Nor does whoever comes next see who was about to join, or where a code was sent.
    await Trip.deleteMany(tripsOf(req));
    for (const name of ['trip', 'pending']) clearCookie(res, config, name);
    res.json({ ok: true });
  });

  router.use((req, res, next) => (req.method === 'GET' ? next() : limits.address(req, res, next)));

  if (site.google) router.use('/google', googleRoutes(site));

  // Compared against when there is no such account, so both cases take equally long.
  const nobody = bcrypt.hash('nobody has this password', config.hashRounds);

  router.post('/signup', limits.codes, async (req, res) => {
    const form = read(joinForm, req.body);
    if (config.studentsOnly && !isCollegeEmail(form.email)) {
      throw new Problem(400, 'Check what you filled in.', {
        email: `Use your @${COLLEGE_DOMAIN} address.`,
      });
    }
    const passwordHash = await bcrypt.hash(form.password, config.hashRounds);
    const details = { purpose: 'signup', name: form.name, email: form.email, passwordHash };
    res.json({ pending: await startCode(site, req, res, details) });
  });

  router.post('/signin', limits.guesses, async (req, res) => {
    const form = read(signInForm, req.body);
    const user = await User.findOne({ email: form.email });
    const matches = await bcrypt.compare(form.password, user?.passwordHash ?? (await nobody));
    if (!user?.passwordHash || !matches) {
      throw new Problem(401, 'That email and password don’t match.');
    }
    if (user.suspended) {
      throw new Problem(403, 'This account is suspended. Use the feedback page to ask about it.');
    }
    await openSession(site, res, user);
    res.json({ user: meView(user, config) });
  });

  router.post('/forgot', limits.codes, async (req, res) => {
    const form = read(z.object({ email }), req.body);
    const details = { purpose: 'reset', email: form.email };
    res.json({ pending: await startCode(site, req, res, details) });
  });

  router.get('/pending', async (req, res) => {
    res.json({ pending: await pendingCode(req) });
  });

  router.post('/resend', limits.codes, async (req, res) => {
    res.json({ pending: await resendCode(site, req) });
  });

  router.post('/confirm', async (req, res) => {
    const found = await findCode(req);
    const { purpose } = found.record;
    if (!finish[purpose]) throw new Problem(410, 'Start again to get a new code.');
    const form = read(
      purpose === 'reset' ? z.object({ code, password }) : z.object({ code }),
      req.body,
    );
    await spendCode(site, res, found, form.code);
    const user = await finish[purpose](site, found.record, form, req);
    if (!req.user?._id.equals(user._id)) await openSession(site, res, user);
    res.json({ purpose, user: meView(user, config) });
  });

  return router;
}

const finish = {
  signup: (site, { name, email, passwordHash }) =>
    refuseTaken('That address already has an account. Sign in instead.', () =>
      addAccount({ name, email, passwordHash }),
    ),

  async reset(site, { email }, { password }, { user: reader, session }) {
    const passwordHash = await bcrypt.hash(password, site.config.hashRounds);
    const user = await User.findOneAndUpdate(
      { email },
      { passwordHash, $unset: { googleEmail: 1 } },
      { returnDocument: 'after' },
    );
    if (!user || user.suspended) throw new Problem(403, 'That account can’t be used right now.');
    // Not this browser's own. Its page would think it had been signed out from elsewhere.
    await closeSessions(site, user._id, reader?._id.equals(user._id) ? session._id : undefined);
    return user;
  },

  async college(site, { user, email }) {
    const verified = await refuseTaken('That college address is on another account.', () =>
      User.findOneAndUpdate({ _id: user, collegeEmail: null }, badge(email), {
        returnDocument: 'after',
      }),
    );
    if (!verified) throw new Problem(409, ALREADY);
    return verified;
  },

  async email(site, { user, email }) {
    const before = await User.findById(user);
    const earned = isCollegeEmail(email) && !before.collegeEmail && badge(email);
    await refuseTaken('That address already has an account.', () =>
      User.updateOne({ _id: user }, { email, ...earned }),
    );
    site.afterwards(site.mail.emailChanged(before.email, email));
    return User.findById(user);
  },
};

async function refuseTaken(message, change) {
  try {
    return await change();
  } catch (error) {
    if (error.code === 11000) throw new Problem(409, message);
    throw error;
  }
}
