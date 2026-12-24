import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { dayInIndia } from '../../../shared/format.js';
import { COLLEGE_DOMAIN, isCollegeEmail, LIMITS } from '../../../shared/limits.js';
import { ALREADY } from '../lib/accounts.js';
import { unreadFor } from '../lib/chats.js';
import { removePerson } from '../lib/cleanup.js';
import { findCode, spendCode, startCode } from '../lib/codes.js';
import { clearCookie } from '../lib/cookies.js';
import { stillThere } from '../lib/dates.js';
import { notFound, Problem } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { code, email, line, name, password, read, spot } from '../lib/inputs.js';
import { cards, visible } from '../lib/market.js';
import { closeSessions, signedIn } from '../lib/sessions.js';
import { meView, personView } from '../lib/views.js';
import { ownPosts } from '../lib/wanted.js';
import { Listing } from '../models/Listing.js';
import { Save } from '../models/Save.js';
import { User } from '../models/User.js';

const thisYear = new Date().getFullYear();
const isRealDay = (day) => {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(day);
};
const inTwoYears = () => dayInIndia(new Date(Date.now() + 730 * 24 * 60 * 60 * 1000));
const leavingOn = z
  .string('Pick a day.')
  .regex(/^\d{4}-\d\d-\d\d$/, 'Pick a day.')
  .refine(isRealDay, 'Pick a day.')
  .refine((day) => day >= dayInIndia(), 'That day has already gone by.')
  .refine((day) => day <= inTwoYears(), 'Pick a day in the next two years.')
  .nullable();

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
    leavingOn,
  })
  .partial();

const secret = z.string('Type your password.').min(1, 'Type your password.').max(200);

export const showMe = async (site, user) => ({
  user: user ? meView(user, site.config) : null,
  unread: user ? await unreadFor(user._id) : 0,
  // Whether there's a button for it.
  google: Boolean(site.google),
});

export function meRoutes(site) {
  const { config, limits } = site;
  const router = Router();

  router.param('id', checkId('person'));

  router.get('/', async (req, res) => res.json(await showMe(site, req.user)));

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
    // Whoever else had a way in has none now.
    req.user.googleEmail = undefined;
    await req.user.save();
    await closeSessions(site, req.user._id, req.session._id);
    res.json({ user: meView(req.user, config) });
  });

  router.post('/college-email', limits.codes, async (req, res) => {
    const form = read(z.object({ email }), req.body);
    if (req.user.collegeEmail) throw new Problem(409, ALREADY);
    if (!isCollegeEmail(form.email)) refuseEmail(`Use your @${COLLEGE_DOMAIN} address.`);
    const taken = await User.exists({ collegeEmail: form.email, _id: { $ne: req.user._id } });
    if (taken) refuseEmail('That college address is on another account.');
    const details = { purpose: 'college', email: form.email, user: req.user._id };
    res.json({ pending: await startCode(site, req, res, details) });
  });

  router.post('/email', limits.secrets, limits.codes, async (req, res) => {
    const form = read(z.object({ email, password: secret }), req.body);
    await checkPassword(req.user, form.password, 'password');
    if (await User.exists({ email: form.email }))
      refuseEmail('That address already has an account.');
    const details = { purpose: 'email', email: form.email, user: req.user._id };
    res.json({ pending: await startCode(site, req, res, details) });
  });

  // That it's really them, and not someone at a computer they left open: by the password, or by a
  // code from their inbox if they joined with Google and have none.
  async function prove(req, res, purpose) {
    if (req.user.passwordHash) {
      const form = read(z.object({ password: secret }), req.body);
      return checkPassword(req.user, form.password, 'password');
    }
    const form = read(z.object({ code }), req.body);
    const found = await findCode(req);
    if (found.record.purpose !== purpose) throw new Problem(410, 'Ask for a code first.');
    return spendCode(site, res, found, form.code);
  }

  router.post('/code', limits.codes, async (req, res) => {
    if (req.user.passwordHash) throw new Problem(400, 'Your account has a password. Use that.');
    const { purpose } = read(z.object({ purpose: z.enum(['delete', 'google']) }), req.body);
    const details = { purpose, email: req.user.email, user: req.user._id };
    res.json({ pending: await startCode(site, req, res, details) });
  });

  // Whether Google opens the account with the college address too. The address they were asked about
  // comes along, because someone may have swapped it for theirs in the meantime.
  router.post('/google', limits.secrets, limits.switches, async (req, res) => {
    const { email: address } = read(z.object({ email: z.string().max(300) }), req.body);
    const theirs = { _id: req.user._id, collegeEmail: address };
    const other =
      'That isn’t the address on your account any more. Reload the page and look again.';
    if (!(await User.exists(theirs))) throw new Problem(409, other);
    await prove(req, res, 'google');
    const user = await User.findOneAndUpdate(
      theirs,
      { googleEmail: address },
      { returnDocument: 'after' },
    );
    if (!user) throw new Problem(409, other);
    site.afterwards(site.mail.googleOpens(user.email, address));
    res.json({ user: meView(user, config) });
  });

  // Whoever came in through Google that way is out again too.
  const shut = (fields) => async (req, res) => {
    const { _id, googleEmail } = req.user;
    const user = await User.findByIdAndUpdate(_id, { $unset: fields }, { returnDocument: 'after' });
    if (googleEmail) await closeSessions(site, _id, req.session._id);
    res.json({ user: meView(user, config) });
  };
  router.delete('/google', shut({ googleEmail: 1 }));
  router.delete('/college-email', shut({ collegeEmail: 1, verifiedAt: 1, googleEmail: 1 }));

  router.delete('/', limits.secrets, async (req, res) => {
    await prove(req, res, 'delete');
    await removePerson(site, req.user);
    clearCookie(res, config, 'sid');
    res.json({ ok: true });
  });

  router.get('/listings', async (req, res) => {
    const mine = await Listing.find({ seller: req.user._id }).sort({ createdAt: -1 });
    const views = await cards(site, mine, req.user);
    res.json({
      items: views.map((view, i) => ({
        ...view,
        hidden: mine[i].hidden,
        stillThere: stillThere(mine[i]),
      })),
    });
  });

  router.get('/saved', async (req, res) => {
    const saves = await Save.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate({ path: 'listing', match: visible });
    const there = saves.filter((save) => save.listing);
    const listings = there.map((save) => save.listing);
    const views = await cards(site, listings, req.user);
    res.json({
      items: views.map((view, i) => ({
        ...view,
        drop: Math.max(0, there[i].price - listings[i].price),
      })),
    });
  });

  router.get('/wanted', async (req, res) => {
    res.json({ items: await ownPosts(site, req.user) });
  });

  router.get('/blocked', async (req, res) => {
    const people = await User.find({ _id: { $in: req.user.blocked } });
    res.json({ people: people.map(personView) });
  });

  router.put('/blocked/:id', async (req, res) => {
    const { id } = req.params;
    if (req.user._id.equals(id)) throw new Problem(400, 'You can’t block yourself.');
    if (!(await User.exists({ _id: id }))) throw notFound('person');
    await User.updateOne({ _id: req.user._id }, { $addToSet: { blocked: id } });
    site.live.tell(req.user._id, 'changed', {});
    res.json({ blocked: true });
  });

  router.delete('/blocked/:id', async (req, res) => {
    const { id } = req.params;
    const lifted = await User.updateOne({ _id: req.user._id }, { $pull: { blocked: id } });
    site.live.tell(req.user._id, 'changed', {});
    // Nobody is told that they've been blocked, but afterwards they can write again.
    if (lifted.modifiedCount) site.live.tell(id, 'changed', {});
    res.json({ blocked: false });
  });

  return router;
}

async function checkPassword(user, given, field) {
  if (!(await bcrypt.compare(given, user.passwordHash ?? ''))) {
    throw new Problem(400, 'Check your password.', { [field]: 'That’s not your password.' });
  }
}

function refuseEmail(message) {
  throw new Problem(400, 'Check the address.', { email: message });
}
