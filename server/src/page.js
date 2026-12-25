import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isObjectIdOrHexString } from 'mongoose';
import { conditionLine } from '../../shared/categories.js';
import { plainDay, price } from '../../shared/format.js';
import { GALLERY, headlineSize, sources } from '../../shared/photo.js';
import { spotName } from '../../shared/spots.js';
import { notFound, Problem } from './lib/errors.js';
import { escapeHtml } from './lib/html.js';
import { browse, picks } from './lib/market.js';
import { board } from './lib/wanted.js';
import { showListing } from './routes/listings.js';
import { showMe } from './routes/me.js';
import { showPerson } from './routes/people.js';

const NAME = 'MNNIT Living';
const pitch =
  'Cycles, books, kettles and everything else people at MNNIT are passing on. Message the seller, meet at a hostel and see it before you pay.';
// Other sites hold on to the picture they once found at an address, so a new one needs a new number.
const PICTURE = '/share.png?v=2';

export function readTemplate(config) {
  const file = join(config.clientDir, 'index.html');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

// The theme script runs before anything is drawn, so it has to be inline.
export const inlineScripts = (template) =>
  [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  );

// Sends the app with its title, link preview and first data already filled in.
export function sendPage(site, template) {
  return async (req, res) => {
    if (!template) throw new Problem(404, 'The site is not built yet. Run: npm run build');
    const [about, me] = await Promise.all([describe(site, req), showMe(site, req.user)]);
    const { status = 200, first, ...tags } = about;
    const html = template
      .replace(/<!--page-->[\s\S]*<!--\/page-->/, () => head(site.config, req.path, tags))
      .replace('<!--first-->', () => firstData({ me, ...first }));
    // It says who is signed in, and with anything milder than this browsers show it again when
    // someone goes Back, without asking whether that's still so.
    res.status(status).set('Cache-Control', 'no-store').type('html').send(html);
  };
}

// If even the first data can't be had, the app starts without it and says so itself.
export function sendBrokenPage(site, template) {
  return (error, req, res, next) => {
    if (error instanceof Problem || res.headersSent || !template) return next(error);
    console.error(error);
    const html = template.replace(/<!--page-->[\s\S]*<!--\/page-->/, () =>
      head(site.config, req.path, { title: NAME, noindex: true }),
    );
    return res.status(500).set('Cache-Control', 'no-store').type('html').send(html);
  };
}

async function describe(site, req) {
  const [, area, id, more] = req.path.split('/');
  try {
    if (!area) return await home(site, req);
    if (req.path === '/wanted') return await wanted(req);
    if (area === 'item' && id && !more) return await listing(site, id, req.user);
    if (area === 'people' && id && !more) return await person(site, id, req.user);
  } catch (error) {
    if (error.status !== 404) throw error;
    return { status: 404, title: `Not here | ${NAME}`, noindex: true };
  }
  const title = titleOf(req.path);
  if (!title) return { status: 404, title: `Not here | ${NAME}`, noindex: true };
  return { title: `${title} | ${NAME}`, noindex: !open.has(req.path) };
}

const open = new Set(['/about', '/feedback', '/join', '/privacy']);
const titles = [
  [/^\/wanted\/new$/, 'Post what you need'],
  [/^\/wanted\/[^/]+\/edit$/, 'Edit your post'],
  [/^\/sell$/, 'Sell something'],
  [/^\/item\/[^/]+\/edit$/, 'Edit your listing'],
  [/^\/(item|people)\/[^/]+\/notice$/, 'A notice for the wall'],
  [/^\/inbox(\/[^/]+)?$/, 'Inbox'],
  [/^\/me(\/[a-z]+)?$/, 'My things'],
  [/^\/join$/, 'Join'],
  [/^\/code$/, 'Enter your code'],
  [/^\/signin$/, 'Sign in'],
  [/^\/forgot$/, 'Forgotten password'],
  [/^\/welcome$/, 'Join'],
  [/^\/about$/, 'About'],
  [/^\/privacy$/, 'Privacy'],
  [/^\/feedback$/, 'Feedback'],
  [/^\/admin$/, 'Reports'],
];
const titleOf = (path) => titles.find(([pattern]) => pattern.test(path))?.[1];

async function home(site, req) {
  const [page, headline] = await Promise.all([
    browse(site, req.query, req.user),
    picks(site, req.user),
  ]);
  const search = new URL(req.originalUrl, site.config.url).search.slice(1);
  const [pick] = headline.items;
  return {
    title: `${NAME}: buy and sell on campus`,
    description: pitch,
    // The headline shows the first pick, unless this is a search.
    main: !search && pick && [pick.photo, headlineSize(pick.photo)],
    first: { market: { search, page }, picks: headline },
  };
}

const wanted = async (req) => ({
  title: `Wanted | ${NAME}`,
  description: 'What people at MNNIT are looking for. If you have one, they will come and get it.',
  first: { wanted: await board(req.user) },
});

async function listing(site, id, reader) {
  if (!isObjectIdOrHexString(id)) throw notFound('listing');
  const found = await showListing(site, id, reader);
  const { title, price: amount, spot, status, condition, description, photo, goBy } = found.listing;
  const cost = amount ? price(amount) : 'free';
  const offer = spot ? `${cost} at ${spotName(spot)}` : cost;
  const tail = status === 'available' ? offer : status;
  return {
    title: `${title}, ${tail}`,
    description: shorten(
      `${goBy ? `Must go by ${plainDay(goBy)}. ` : ''}${conditionLine(condition)}. ${description}`,
    ),
    image: photo.medium,
    type: 'product',
    main: [photo, GALLERY],
    first: { listing: found },
  };
}

async function person(site, id, reader) {
  if (!isObjectIdOrHexString(id)) throw notFound('person');
  const found = await showPerson(site, id, reader);
  const { name, leavingOn } = found.person;
  const count = found.selling.length;
  const things = `${count} ${count === 1 ? 'thing' : 'things'}`;
  return {
    title: leavingOn
      ? `${name.split(' ')[0]} is leaving on ${plainDay(leavingOn)}`
      : `${name} | ${NAME}`,
    description: !count
      ? 'Nothing for sale right now.'
      : leavingOn
        ? `${things} to go.`
        : `${things} for sale at MNNIT.`,
    image: found.selling[0]?.photo.medium,
    first: { person: found },
  };
}

function shorten(text) {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 180 ? `${line.slice(0, 177).trimEnd()}...` : line;
}

function head(config, path, about) {
  const { title, description = pitch, image, type = 'website', noindex, main } = about;
  const url = config.url + path;
  const picture = new URL(image ?? PICTURE, config.url).href;
  const meta = [
    ['name', 'description', description],
    noindex && ['name', 'robots', 'noindex'],
    ['property', 'og:site_name', NAME],
    ['property', 'og:type', type],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', picture],
    ['name', 'twitter:card', 'summary_large_image'],
  ].filter(Boolean);
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    // Fetched along with the script instead of after it.
    main &&
      `<link rel="preload" as="image" fetchpriority="high" imagesrcset="${escapeHtml(sources(main[0]))}" imagesizes="${escapeHtml(main[1])}">`,
    ...meta.map(
      ([kind, name, content]) => `<meta ${kind}="${name}" content="${escapeHtml(content)}">`,
    ),
  ]
    .filter(Boolean)
    .join('\n    ');
}

const firstData = (data) =>
  `<script type="application/json" id="first">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
