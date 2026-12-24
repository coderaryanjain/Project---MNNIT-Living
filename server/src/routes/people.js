import { Router } from 'express';
import { notFound } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { cards, onSale, visible } from '../lib/market.js';
import { fileReport } from '../lib/reports.js';
import { reviewsOf } from '../lib/sales.js';
import { signedIn } from '../lib/sessions.js';
import { personView } from '../lib/views.js';
import { Listing } from '../models/Listing.js';
import { User } from '../models/User.js';

export async function showPerson(site, id, reader) {
  const person = await User.findOne({ _id: id, suspended: false });
  if (!person) throw notFound('person');
  const newest = { createdAt: -1 };
  const [selling, sold] = await Promise.all([
    Listing.find({ seller: id, ...onSale() })
      .sort(newest)
      .limit(100),
    Listing.find({ seller: id, ...visible, status: 'sold' })
      .sort(newest)
      .limit(24),
  ]);
  return {
    person: personView(person),
    selling: await cards(site, selling, reader),
    sold: await cards(site, sold, reader),
    reviews: await reviewsOf(id),
  };
}

export function peopleRoutes(site) {
  const router = Router();
  router.param('id', checkId('person'));
  router.get('/:id', async (req, res) => {
    res.json(await showPerson(site, req.params.id, req.user));
  });
  router.post('/:id/report', signedIn, site.limits.reports, async (req, res) => {
    const person = await User.findById(req.params.id);
    if (!person) throw notFound('person');
    const { _id, name } = person;
    await fileReport(site, req, { kind: 'person', target: _id, about: _id, title: name });
    res.status(201).json({ ok: true });
  });
  return router;
}
