import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { COLLEGE_DOMAIN, isCollegeEmail, LIMITS } from '../../../shared/limits.js';
import { startCode } from '../lib/codes.js';
import { Problem } from '../lib/errors.js';
import { email, line, name, password, read, spot } from '../lib/inputs.js';
import { cards, visible } from '../lib/market.js';
import { closeSessions, signedIn } from '../lib/sessions.js';
import { meView } from '../lib/views.js';
import { Listing } from '../models/Listing.js';
import { Save } from '../models/Save.js';
import { User } from '../models/User.js';

const thisYear = new Date().getFullYear();
const profileForm = z
  .object({
    name,
    course: line(LIMITS.course),
    year: z
      .number('Pick a year.')
      .int()
      .min(1965, 'Pick a year.')
      .max(thisYear + 8, 'Pick a year.')
      .nullable(),
    spot: spot.or(z.literal('')),
    emailAlerts: z.boolean(),
  })
  .partial();

const secret = z.string('Type your password.').min(1, 'Type your password.').max(200);

export function meRoutes(site) {
  const { config, limits } = site;
  const router = Router();

  router.get('/', (req, res) => {
    res.json({ user: req.user ? meView(req.user, config) : null });
  });

  router.use(signedIn);

  router.patch('/', async (req, res) => {
    Object.assign(req.user, read(profileForm, req.body));
    await req.user.save();
    res.json({ user: meView(req.user, config) });
  });

  router.post('/password', limits.secrets, async (req, res) => {
    const form = read(z.object({ current: secret, password }), req.body);
    await checkPassword(req.user, form.current, 'current');
    req.user.passwordHash = await bcrypt.hash(form.password, config.hashRounds);
    await req.user.save();
    await closeSessions(req.user._id, req.session._id);
    res.json({ user: meView(req.user, config) });
  });

  router.post('/college-email', async (req, res) => {
    const form = read(z.object({ email }), req.body);
    if (!isCollegeEmail(form.email)) refuseEmail(`Use your @${COLLEGE_DOMAIN} address.`);
    const taken = await User.exists({ collegeEmail: form.email, _id: { $ne: req.user._id } });
    if (taken) refuseEmail('That college address is on another account.');
    const details = { purpose: 'college', email: form.email, user: req.user._id };
    res.json({ pending: await startCode(site, res, details) });
  });

  router.post('/email', limits.secrets, async (req, res) => {
    const form = read(z.object({ email, password: secret }), req.body);
    await checkPassword(req.user, form.password, 'password');
    if (await User.exists({ email: form.email }))
      refuseEmail('That address already has an account.');
    const details = { purpose: 'email', email: form.email, user: req.user._id };
    res.json({ pending: await startCode(site, res, details) });
  });

  router.get('/listings', async (req, res) => {
    const mine = await Listing.find({ seller: req.user._id }).sort({ createdAt: -1 });
    const views = await cards(site, mine, req.user);
    res.json({ items: views.map((view, i) => ({ ...view, hidden: mine[i].hidden })) });
  });

  router.get('/saved', async (req, res) => {
    const saves = await Save.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate({ path: 'listing', match: visible });
    const listings = saves.map((save) => save.listing).filter(Boolean);
    res.json({ items: await cards(site, listings, req.user) });
  });

  return router;
}

export async function checkPassword(user, given, field) {
  if (!(await bcrypt.compare(given, user.passwordHash ?? ''))) {
    throw new Problem(400, 'Check your password.', { [field]: "That's not your password." });
  }
}

function refuseEmail(message) {
  throw new Problem(400, 'Check the address.', { email: message });
}
