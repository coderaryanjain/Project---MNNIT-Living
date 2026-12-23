import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createSite } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { createMail } from '../src/lib/mail.js';
import { newToken, hash } from '../src/lib/tokens.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';

export const DAY = 24 * 60 * 60 * 1000;

// A whole site on its own port with its own empty database. Emails land in `outbox`.
export async function startSite(overrides = {}) {
  const mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri('test'));
  const photoDir = await mkdtemp(join(tmpdir(), 'mnnit-photos-'));
  const config = { ...readConfig({}), port: 0, hashRounds: 4, photoDir, ...overrides };
  const outbox = [];
  const site = createSite(config, {
    mail: createMail(config, async (message) => void outbox.push(message)),
  });
  const url = await site.listen();
  let count = 0;

  return {
    ...site,
    url,
    outbox,
    photoDir,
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

    async stop() {
      await site.close();
      await disconnect();
      await mongo.stop();
      await rm(photoDir, { recursive: true, force: true });
    },
  };
}

// Behaves like one browser: keeps its cookies and sends an Origin with every write.
export function visitor(url) {
  const jar = new Map();

  async function call(method, path, body, headers = {}) {
    const isForm = body instanceof FormData;
    const response = await fetch(url + path, {
      method,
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
    post: (path, body, headers) => call('POST', path, body, headers),
    patch: (path, body, headers) => call('PATCH', path, body, headers),
    put: (path, body, headers) => call('PUT', path, body, headers),
    del: (path, body, headers) => call('DELETE', path, body, headers),
  };
}
