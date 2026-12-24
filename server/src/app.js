import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { createAfterwards } from './lib/afterwards.js';
import { notFound, sendProblem } from './lib/errors.js';
import { createGoogle } from './lib/google.js';
import { createLimits } from './lib/limits.js';
import { createMail } from './lib/mail.js';
import { refuseOtherSites } from './lib/origin.js';
import { createPhotos, createUploads } from './lib/photos.js';
import { whoIsThis } from './lib/sessions.js';
import { createTitles } from './lib/titles.js';
import { createLive } from './live.js';
import { inlineScripts, readTemplate, sendBrokenPage, sendPage } from './page.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { conversationRoutes } from './routes/conversations.js';
import { feedbackRoutes } from './routes/feedback.js';
import { listingRoutes } from './routes/listings.js';
import { meRoutes } from './routes/me.js';
import { peopleRoutes } from './routes/people.js';
import { reviewRoutes } from './routes/reviews.js';
import { wantedRoutes } from './routes/wanted.js';

const FOREVER = 'public, max-age=31536000, immutable';

export function createSite(config, { mail = createMail(config) } = {}) {
  const app = express();
  const server = createServer(app);
  // The proxy in front of a hosted site uses its connections again. If this end has just closed
  // one, someone gets an error page.
  server.keepAliveTimeout = 120_000;
  const site = {
    config,
    mail,
    google: createGoogle(config),
    limits: createLimits(config),
    photos: createPhotos(config),
    uploads: createUploads(config.uploadDir),
    titles: createTitles(),
    afterwards: createAfterwards(),
  };
  site.live = createLive(server, site);

  const template = readTemplate(config);

  app.set('trust proxy', 1);
  app.use(helmet(protections(config, template)));
  app.use(compression());
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  if (!config.cloudinary) {
    app.use('/photos', express.static(config.photoDir, { immutable: true, maxAge: '365d' }));
  }

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Comes with every few letters someone types, so it doesn't even look up who that is.
  api.get('/listings/suggest', async (req, res) => {
    res.json({ items: await site.titles.starting(String(req.query.q ?? '').slice(0, 80)) });
  });
  api.use(refuseOtherSites, express.json({ limit: '50kb' }), whoIsThis(site));
  api.use('/auth', authRoutes(site));
  api.use('/me', meRoutes(site));
  api.use('/listings', listingRoutes(site));
  api.use('/people', peopleRoutes(site));
  api.use('/conversations', conversationRoutes(site));
  api.use('/wanted', wantedRoutes(site));
  api.use('/reviews', reviewRoutes(site));
  api.use('/feedback', feedbackRoutes(site));
  api.use('/admin', adminRoutes(site));
  api.use(() => {
    throw notFound();
  });
  app.use('/api', api);

  app.use(alreadySqueezed(config.clientDir));
  app.use(
    express.static(config.clientDir, {
      index: false,
      setHeaders: (res, file) => {
        // Built files carry a hash in their name, so they never change.
        const forever = file.includes('/assets/') || file.includes('\\assets\\');
        res.set('Cache-Control', forever ? FOREVER : 'no-cache');
      },
    }),
  );
  app.get(/.*/, whoIsThis(site), sendPage(site, template), sendBrokenPage(site, template));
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
      // Whoever is in the middle of something gets a moment to finish.
      const idle = setInterval(() => server.closeIdleConnections(), 50);
      const enough = setTimeout(() => server.closeAllConnections(), 8000);
      await closed;
      clearInterval(idle);
      clearTimeout(enough);
      await site.afterwards.finished();
    },
  };
}

// The build leaves a .br file beside each script and stylesheet. Nearly every browser takes those.
function alreadySqueezed(folder) {
  const types = { js: 'text/javascript', css: 'text/css' };
  return (req, res, next) => {
    const [, name, type] = req.path.match(/^\/assets\/([\w-]+\.(js|css))$/) ?? [];
    const root = join(folder, 'assets');
    const takesBr = name && /\bbr\b/.test(req.headers['accept-encoding']);
    if (!takesBr || !existsSync(join(root, `${name}.br`))) return next();
    res.set({
      'Content-Type': `${types[type]}; charset=utf-8`,
      'Content-Encoding': 'br',
      'Cache-Control': FOREVER,
      Vary: 'Accept-Encoding',
    });
    return res.sendFile(`${name}.br`, { root, cacheControl: false });
  };
}

function protections(config, template) {
  const { host, protocol } = new URL(config.url);
  const secure = protocol === 'https:';
  const self = "'self'";
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: [self],
        scriptSrc: [self, ...inlineScripts(template)],
        styleSrc: [self],
        fontSrc: [self],
        imgSrc: [
          self,
          'data:',
          'blob:',
          ...(config.cloudinary ? ['https://res.cloudinary.com'] : []),
        ],
        connectSrc: [self, `${secure ? 'wss' : 'ws'}://${host}`],
        manifestSrc: [self],
        objectSrc: ["'none'"],
        baseUri: [self],
        formAction: [self],
        frameAncestors: ["'none'"],
        ...(secure && { upgradeInsecureRequests: [] }),
      },
    },
    strictTransportSecurity: secure,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  };
}
