import { createServer } from 'node:http';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { notFound, sendProblem } from './lib/errors.js';
import { createLimits } from './lib/limits.js';
import { createMail } from './lib/mail.js';
import { refuseOtherSites } from './lib/origin.js';
import { whoIsThis } from './lib/sessions.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';

export function createSite(config, { mail = createMail(config) } = {}) {
  const app = express();
  const server = createServer(app);
  const site = { config, mail, limits: createLimits(config) };

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(compression());
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  const api = express.Router();
  api.use(refuseOtherSites, express.json({ limit: '50kb' }), whoIsThis(site));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use('/auth', authRoutes(site));
  api.use('/me', meRoutes(site));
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
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
