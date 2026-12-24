import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';
import { startGoogle } from '../server/test/google.js';
import { listingForm, photo, startSite } from '../server/test/helpers.js';

export { expect };
export const password = 'kettle and books';

// Google sends people back to the site's own address, so that has to be known beforehand.
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

export const test = base.extend({
  // Each worker gets the built site with its own database. `npm run test:web` builds it first.
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const google = await startGoogle();
      const port = await freePort();
      const site = await startSite({
        clientDir: fileURLToPath(new URL('../client/dist', import.meta.url)),
        admins: ['admin@example.com'],
        feedbackEmail: 'owner-inbox@example.org',
        google: google.settings,
        url: `http://127.0.0.1:${port}`,
        port,
      });
      await use(Object.assign(site, { google }));
      await site.stop();
      await google.stop();
    },
    { scope: 'worker' },
  ],

  // Opens a page in a browser of its own, signed in as `person`, or as nobody. Anything the
  // page logs as an error fails the test. `before` gets the page while it's still empty.
  visit: async ({ browser, site }, use) => {
    const contexts = [];
    const problems = [];
    await use(async (path, person, { before, ...options } = {}) => {
      const context = await browser.newContext({
        baseURL: site.url,
        viewport: { width: 1280, height: 800 },
        reducedMotion: 'reduce',
        ...options,
      });
      contexts.push(context);
      if (person) {
        const value = person.jar.get('sid');
        await context.addCookies([{ name: 'sid', value, url: site.url }]);
      }
      const page = await context.newPage();
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (line) => {
        // Refused requests are logged too, and so is a network that a test switched off itself.
        const meant = /^Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(line.text());
        if (line.type() === 'error' && !meant) problems.push(line.text());
      });
      await before?.(page);
      await page.goto(path);
      return page;
    });
    for (const context of contexts) await context.close();
    expect(problems).toEqual([]);
  },
});

export async function post(person, details = {}, photos = 1) {
  const files = await Promise.all(Array.from({ length: photos }, () => photo()));
  const { status, body } = await person.post('/api/listings', listingForm(details, files));
  expect(status, JSON.stringify(body)).toBe(201);
  return body.listing;
}

// Someone who joined the normal way, so they have a password too.
export async function member(site, email, name = 'Priya Verma') {
  const browser = site.visitor();
  await browser.post('/api/auth/signup', { name, email, password });
  const { body } = await browser.post('/api/auth/confirm', { code: site.codeFor(email) });
  return Object.assign(browser, { id: body.user.id, name, email });
}

// What would keep someone from using the page.
export async function problems(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => ['serious', 'critical'].includes(impact))
    .map(({ id, nodes }) => `${new URL(page.url()).pathname} ${id}: ${nodes[0].html}`);
}

// What opens inside a chat's log is read out as if it were a new message.
export const isInLog = (dialog) =>
  dialog.evaluate((element) => Boolean(element.closest('[role=log]')));

// Nothing has the cursor, so a keyboard would start again at the top of the page.
export const isLost = (page) =>
  page.evaluate(() => document.activeElement === document.body || !document.activeElement);

let admin;

// There is one admin per site, and each worker has one site.
export const theAdmin = (site) =>
  (admin ??= site.person({ name: 'Admin', email: 'admin@example.com' }));
