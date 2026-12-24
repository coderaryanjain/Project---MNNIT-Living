import { createServer } from 'node:net';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { addSamples } from '../server/samples/index.js';
import { readConfig } from '../server/src/config.js';
import { createPhotos } from '../server/src/lib/photos.js';
import { Listing } from '../server/src/models/Listing.js';
import { expect, test } from './site.js';

// Runs by itself after everything else, because other work on the machine spoils the timing.
test.describe.configure({ mode: 'serial' });

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function measure(url) {
  const port = await freePort();
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [`--remote-debugging-port=${port}`],
  });
  const { lhr } = await lighthouse(url, { port, logLevel: 'error' });
  await browser.close();
  const failed = Object.values(lhr.audits)
    .filter(
      ({ score, scoreDisplayMode }) =>
        score !== null && score < 0.9 && scoreDisplayMode !== 'informative',
    )
    .map(({ id, displayValue }) => `${id} ${displayValue ?? ''}`.trim());
  const scores = Object.values(lhr.categories).map(({ title, score }) => [
    title,
    Math.round(score * 100),
  ]);
  return { scores: Object.fromEntries(scores), failed };
}

let paths;
test.beforeAll(async ({ site }) => {
  await addSamples(createPhotos({ ...readConfig({}), photoDir: site.photoDir }));
  const cycle = await Listing.findOne({ category: 'cycles' }).sort({ createdAt: -1 });
  paths = { home: '/', listing: `/item/${cycle.id}` };
});

for (const name of ['home', 'listing']) {
  test(`Lighthouse gives the ${name} page 90 or more in everything`, async ({ site }) => {
    test.setTimeout(120_000);
    const { scores, failed } = await measure(site.url + paths[name]);
    for (const [category, score] of Object.entries(scores)) {
      expect(score, `${category}: ${failed.join('; ')}`).toBeGreaterThanOrEqual(90);
    }
  });
}
