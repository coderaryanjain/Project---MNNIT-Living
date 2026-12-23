import { createServer } from 'node:http';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { notFound, sendProblem } from './lib/errors.js';
import { createLimits } from './lib/limits.js';
import { createMail } from './lib/mail.js';
import { refuseOtherSites } from './lib/origin.js';
import { createPhotos } from './lib/photos.js';
import { whoIsThis } from './lib/sessions.js';
import { createLive } from './live.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { conversationRoutes } from './routes/conversations.js';
import { feedbackRoutes } from './routes/feedback.js';
import { listingRoutes } from './routes/listings.js';
import { meRoutes } from './routes/me.js';
import { peopleRoutes } from './routes/people.js';

export function createSite(config, { mail = createMail(config) } = {}) {
  const app = express();
  const server = createServer(app);
  const site = { config, mail, limits: createLimits(config), photos: createPhotos(config) };
  site.live = createLive(server, site);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(compression());
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  if (!config.cloudinary) {
    app.use('/photos', express.static(config.photoDir, { immutable: true, maxAge: '365d' }));
  }

  const api = express.Router();
  api.use(refuseOtherSites, express.json({ limit: '50kb' }), whoIsThis(site));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use('/auth', authRoutes(site));
  api.use('/me', meRoutes(site));
  api.use('/listings', listingRoutes(site));
  api.use('/people', peopleRoutes(site));
  api.use('/conversations', conversationRoutes(site));
  api.use('/feedback', feedbackRoutes(site));
  api.use('/admin', adminRoutes(site));
  api.use(() => {
    throw notFound();
  });
  app.use('/api', api);
  app.use(sendProblem);

  return {
    app,
    server,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          resolve(`http://${config.host}:${server.address().port}`);
        });
      }),
    async close() {
      const closed = site.live.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
