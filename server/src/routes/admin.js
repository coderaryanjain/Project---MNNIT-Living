import { Router } from 'express';
import { isAdmin } from '../lib/admins.js';
import { findPhoto, removePhoto } from '../lib/chatPhotos.js';
import { tellChats } from '../lib/chats.js';
import { notFound, Problem } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { misses, numbers } from '../lib/numbers.js';
import { closeSessions } from '../lib/sessions.js';
import { reportView } from '../lib/views.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { Report } from '../models/Report.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { Wanted } from '../models/Wanted.js';

export function adminRoutes(site) {
  const router = Router();
  router.param('id', checkId('page'));

  // To everyone else this part of the site doesn't exist.
  router.use((req, res, next) => {
    if (!isAdmin(site.config, req.user)) throw notFound();
    next();
  });

  router.get('/reports', async (req, res) => {
    const reports = await Report.find({ status: 'open' })
      .sort({ createdAt: 1 })
      .limit(200)
      .populate(['reporter', 'about']);
    const about = { _id: { $in: reports.map((report) => report.target) } };
    const targets = [
      ...(await Listing.find(about)),
      ...(await Wanted.find(about)),
      ...(await Review.find({ ...about, removed: false })),
      ...(await Message.find({ ...about, photo: { $exists: true } })),
    ];
    const byId = new Map(targets.map((target) => [String(target._id), target]));
    res.json({
      items: reports.map((report) => reportView(site, report, byId.get(String(report.target)))),
      off: await whatIsOff(),
    });
  });

  router.get('/numbers', async (req, res) => {
    res.json({ numbers: await numbers(), missed: await misses() });
  });

  router.post('/reports/:id/close', async (req, res) => {
    await Report.updateOne({ _id: req.params.id }, { status: 'closed' });
    res.json({ ok: true });
  });

  const setHidden = (hidden) => async (req, res) => {
    const { id } = req.params;
    if (!(await Listing.findByIdAndUpdate(id, { hidden }))) throw notFound('listing');
    await tellChats(site, id);
    res.json({ hidden });
  };
  router.delete('/reviews/:id', async (req, res) => {
    const review = await Review.findByIdAndUpdate(req.params.id, { removed: true });
    if (!review) throw notFound('review');
    res.json({ removed: true });
  });

  router.delete('/photos/:id', async (req, res) => {
    const { id } = req.params;
    // Only one that somebody has reported. The rest of what's in their chats is their business.
    if (!(await Report.exists({ kind: 'photo', target: id }))) throw notFound('photo');
    await removePhoto(site, await findPhoto({ _id: id }));
    res.json({ removed: true });
  });

  const setPostHidden = (hidden) => async (req, res) => {
    if (!(await Wanted.findByIdAndUpdate(req.params.id, { hidden }))) throw notFound('post');
    res.json({ hidden });
  };
  router.put('/wanted/:id/hidden', setPostHidden(true));
  router.delete('/wanted/:id/hidden', setPostHidden(false));
  router.put('/listings/:id/hidden', setHidden(true));
  router.delete('/listings/:id/hidden', setHidden(false));

  const setSuspended = (suspended) => async (req, res) => {
    const person = await User.findById(req.params.id);
    if (!person) throw notFound('person');
    if (isAdmin(site.config, person)) throw new Problem(400, 'Admins can’t be suspended here.');
    person.suspended = suspended;
    await person.save();
    await Listing.updateMany({ seller: person._id }, { paused: suspended });
    await Wanted.updateMany({ person: person._id }, { paused: suspended });
    if (suspended) await closeSessions(site, person._id);
    res.json({ suspended });
  };
  router.put('/people/:id/suspended', setSuspended(true));
  router.delete('/people/:id/suspended', setSuspended(false));

  return router;
}

// Everything hidden or suspended, so it can be undone long after its report was closed.
async function whatIsOff() {
  const latest = { updatedAt: -1 };
  const entry = (kind) => (item) => ({
    kind,
    id: String(item._id),
    title: item.title ?? item.name,
    verified: Boolean(item.collegeEmail),
  });
  const [listings, posts, people] = await Promise.all([
    Listing.find({ hidden: true }).sort(latest).limit(100),
    Wanted.find({ hidden: true }).sort(latest).limit(100),
    User.find({ suspended: true }).sort(latest).limit(100),
  ]);
  return [
    ...listings.map(entry('listing')),
    ...posts.map(entry('wanted')),
    ...people.map(entry('person')),
  ];
}
