import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import sharp from 'sharp';
import { io } from 'socket.io-client';
import { squeeze } from '../../scripts/squeeze.js';
import { createSite } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { createMail } from '../src/lib/mail.js';
import { newToken, hash } from '../src/lib/tokens.js';
import { Listing } from '../src/models/Listing.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';

export const DAY = 24 * 60 * 60 * 1000;
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check, what = 'something') {
  for (let i = 0; i < 100; i += 1) {
    const result = await check();
    if (result) return result;
    await pause(20);
  }
  throw new Error(`Gave up waiting for ${what}`);
}

// A slow computer may need this long for each step, with many of them starting at once.
const PATIENCE = 60_000;

// A whole site on its own port with its own empty database. Emails land in `outbox`.
export async function startSite(overrides) {
  const mongo = await MongoMemoryServer.create({ instance: { launchTimeout: PATIENCE } });
  try {
    return await siteWith(mongo, overrides);
  } catch (error) {
    // Left running, it would keep the tests from ever ending, and from saying what went wrong.
    await disconnect();
    await mongo.stop();
    throw error;
  }
}

async function siteWith(mongo, overrides) {
  await connect(mongo.getUri('test'), PATIENCE);
  const folder = await mkdtemp(join(tmpdir(), 'mnnit-living-'));
  const photoDir = join(folder, 'photos');
  const clientDir = join(folder, 'client');
  const uploadDir = join(folder, 'uploads');
  await buildTinyClient(clientDir);
  const config = {
    ...readConfig({}),
    port: 0,
    hashRounds: 4,
    photoDir,
    clientDir,
    uploadDir,
    ...overrides,
  };
  const outbox = [];
  // Addresses the mail service refuses, for tests about that.
  const unreachable = new Set();
  const site = createSite(config, {
    mail: createMail(config, async (message) => {
      if (unreachable.has(message.to)) throw new Error('Refused, as the test asked');
      outbox.push(message);
    }),
  });
  const url = await site.listen();
  const tabs = [];
  let count = 0;

  return {
    ...site,
    url,
    outbox,
    unreachable,
    photoDir,
    uploadDir,
    visitor: () => visitor(url),
    mailTo: (address) => outbox.filter((message) => message.to === address),
    codeFor: (address) =>
      outbox.findLast((message) => message.to === address)?.text.match(/\b\d{6}\b/)?.[0],

    // Someone who already has an account and is signed in.
    async person(details = {}) {
      count += 1;
      const user = await User.create({
        name: `Person ${count}`,
        email: `person${count}@example.com`,
        ...details,
      });
      const token = newToken();
      await Session.create({
        user: user._id,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + 30 * DAY),
      });
      const browser = visitor(url);
      browser.jar.set('sid', token);
      return Object.assign(browser, { id: String(user._id), name: user.name, email: user.email });
    },

    // One open tab: remembers every live event it hears.
    async tab(person, headers = {}) {
      const socket = io(url, {
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
        extraHeaders: { cookie: `sid=${person?.jar.get('sid') ?? ''}`, ...headers },
      });
      const heard = [];
      socket.onAny((event, data) => heard.push({ event, ...data }));
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      tabs.push(socket);
      const hears = (event) =>
        until(() => heard.find((item) => item.event === event), `the "${event}" event`);
      return { socket, heard, hears };
    },

    // Straight into the database, for tests that aren't about posting.
    listing: (seller, details = {}) =>
      Listing.create({
        seller: seller.id,
        title: 'Steel bucket',
        price: 150,
        category: 'room',
        condition: 'good',
        description: '',
        spot: 'tilak',
        photos: [{ key: newToken().slice(0, 12), width: 1200, height: 1600, color: '#8899aa' }],
        ...details,
      }),

    async stop() {
      for (const socket of tabs) socket.disconnect();
      await site.close();
      await disconnect();
      await mongo.stop();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

// Stands in for the built client, with the same markers the real page has.
async function buildTinyClient(folder) {
  await mkdir(join(folder, 'assets'), { recursive: true });
  await writeFile(join(folder, 'assets/app-1.js'), 'export {};');
  squeeze(folder);
  await writeFile(
    join(folder, 'index.html'),
    `<!doctype html><html lang="en"><head><script>document.documentElement.dataset.theme = 'light';</script>
<!--page--><title>MNNIT Living</title><!--/page--></head>
<body><div id="root"></div><!--first--><script type="module" src="/assets/app-1.js"></script></body></html>`,
  );
}

// Behaves like one browser: keeps its cookies and sends an Origin with every write.
export function visitor(url) {
  const jar = new Map();

  async function call(method, path, body, headers = {}, signal) {
    const isForm = body instanceof FormData;
    const response = await fetch(url + path, {
      method,
      signal,
      redirect: 'manual',
      headers: {
        ...(jar.size && { cookie: [...jar].map((pair) => pair.join('=')).join('; ') }),
        ...(method !== 'GET' && { origin: url }),
        ...(body && !isForm && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body && !isForm ? JSON.stringify(body) : body,
    });
    for (const line of response.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    const text = await response.text();
    const isJson = response.headers.get('content-type')?.includes('json');
    return {
      status: response.status,
      headers: response.headers,
      body: isJson ? JSON.parse(text) : text,
    };
  }

  return {
    jar,
    get: (path, headers) => call('GET', path, undefined, headers),
    post: (path, body, headers, signal) => call('POST', path, body, headers, signal),
    patch: (path, body, headers) => call('PATCH', path, body, headers),
    put: (path, body, headers) => call('PUT', path, body, headers),
    del: (path, body, headers) => call('DELETE', path, body, headers),
  };
}

export const photo = (width = 600, height = 800, background = '#cc5533') =>
  sharp({ create: { width, height, channels: 3, background } })
    .jpeg()
    .toBuffer();

export function listingForm(details = {}, photos = []) {
  const form = new FormData();
  const fields = {
    title: 'Hero Sprint cycle',
    price: 2800,
    category: 'cycles',
    condition: 'good',
    description: 'New brake wires last month.',
    spot: 'tilak',
    postKey: newToken(),
    ...details,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  photos.forEach((bytes, i) => form.append('photos', new Blob([bytes]), `photo-${i}.jpg`));
  return form;
}
