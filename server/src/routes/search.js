import { Router } from 'express';
import { countMiss } from '../lib/numbers.js';

// What comes with the letters someone types into the search box. It's asked for a lot, and it's
// nobody's business who types them, so none of this looks up who that is.
export function searchRoutes(site) {
  const router = Router();

  router.get('/suggest', async (req, res) => {
    res.json({ items: await site.titles.starting(String(req.query.q ?? '').slice(0, 80)) });
  });

  router.post('/missed', site.limits.searches, async (req, res) => {
    if (typeof req.body?.q === 'string') await countMiss(req.body.q);
    res.json({ ok: true });
  });

  return router;
}
