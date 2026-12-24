import { Router } from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import { z } from 'zod';
import { CATEGORIES } from '../../../shared/categories.js';
import { LIMITS } from '../../../shared/limits.js';
import { notFound, Problem } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { line, read, spot, wholeRupees } from '../lib/inputs.js';
import { fileReport } from '../lib/reports.js';
import { signedIn } from '../lib/sessions.js';
import { wantedView } from '../lib/views.js';
import { addPost, answerPost, board, findPost } from '../lib/wanted.js';
import { Listing } from '../models/Listing.js';
import { Wanted } from '../models/Wanted.js';

const form = z.object({
  title: line(LIMITS.title, 'Say what you need.'),
  max: wholeRupees('Set a price in whole rupees.').nullable().default(null),
  note: line(LIMITS.note).default(''),
  category: z
    .enum(['', ...CATEGORIES.map((item) => item.key)], 'Pick a category from the list.')
    .default(''),
  spot: spot.or(z.literal('')).default(''),
});
const newPost = form.extend({ postKey: z.string().max(80).optional() });

export function wantedRoutes(site) {
  const { limits } = site;
  const router = Router();
  router.param('id', checkId('post'));

  router.get('/', async (req, res) => {
    res.json(await board(req.user, req.query.after));
  });
  router.get('/:id', async (req, res) => {
    res.json({ post: wantedView(await findPost(req.params.id, req.user), req.user) });
  });

  router.use(signedIn);

  const own = async (req) => {
    const post = await findPost(req.params.id, req.user);
    if (!post.person._id.equals(req.user._id)) {
      throw new Problem(403, 'Only the person who posted it can do that.');
    }
    return post;
  };

  router.post('/', limits.posts, async (req, res) => {
    const { _id } = await addPost(req.user, read(newPost, req.body));
    res.status(201).json({ post: wantedView(await findPost(_id, req.user), req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const post = await own(req);
    post.set(read(form, req.body));
    await post.save();
    res.json({ post: wantedView(post, req.user) });
  });

  router.delete('/:id', async (req, res) => {
    await Wanted.deleteOne({ _id: (await own(req))._id });
    res.json({ ok: true });
  });

  router.post('/:id/answer', limits.messages, async (req, res) => {
    const id = req.body?.listing;
    const listing = isObjectIdOrHexString(id) && (await Listing.findById(id));
    if (!listing) throw notFound('listing');
    res.json({ conversation: await answerPost(site, req.params.id, req.user, listing) });
  });

  router.post('/:id/report', limits.reports, async (req, res) => {
    const { _id, title, person } = await findPost(req.params.id, req.user);
    await fileReport(site, req, { kind: 'wanted', target: _id, about: person._id, title });
    res.status(201).json({ ok: true });
  });

  return router;
}
