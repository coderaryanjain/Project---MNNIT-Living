import { Router } from 'express';
import { notFound } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { fileReport } from '../lib/reports.js';
import { signedIn } from '../lib/sessions.js';
import { Review } from '../models/Review.js';

export function reviewRoutes(site) {
  const router = Router();
  router.param('id', checkId('review'));
  router.post('/:id/report', signedIn, site.limits.reports, async (req, res) => {
    const review = await Review.findOne({ _id: req.params.id, removed: false });
    if (!review) throw notFound('review');
    const { _id, from, good, text } = review;
    const title = text || `Said it ${good ? 'went' : 'didn’t go'} well`;
    await fileReport(site, req, { kind: 'review', target: _id, about: from, title });
    res.status(201).json({ ok: true });
  });
  return router;
}
