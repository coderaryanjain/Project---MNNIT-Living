import sharp from 'sharp';
import { expect, post, test } from './site.js';

const nasty = '"><script>alert(1)</script>';

const tag = (html, name) =>
  html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

test('a shared link carries the title, price, spot and photo', async ({ site }) => {
  const listing = await post(await site.person(), { title: 'Drafter', price: 1200, spot: 'svbh' });
  const { status, body } = await site.visitor().get(`/item/${listing.id}`);
  expect(status).toBe(200);
  expect(tag(body, 'og:title')).toBe('Drafter, ₹1,200 at SVBH');
  expect(tag(body, 'og:description')).toContain('New brake wires last month.');
  const image = new URL(tag(body, 'og:image'));
  const picture = await fetch(site.url + image.pathname);
  expect(picture.status).toBe(200);
  expect(picture.headers.get('content-type')).toBe('image/jpeg');
});

test('pages without a photo of their own are shared with the site’s picture', async ({ site }) => {
  for (const path of ['/', '/about', '/wanted']) {
    const { body } = await site.visitor().get(path);
    const { pathname, search } = new URL(tag(body, 'og:image'));
    const picture = await fetch(site.url + pathname + search);
    expect(picture.status, path).toBe(200);
    const { width, height } = await sharp(await picture.arrayBuffer()).metadata();
    expect([width, height], path).toEqual([1200, 630]);
  }
});

test('nothing written in a listing can run or break the page', async ({ site, visit }) => {
  const listing = await post(await site.person({ name: nasty }), {
    title: nasty,
    description: `</script>${nasty}<img src=x onerror=alert(2)>`,
  });
  const page = await visit(`/item/${listing.id}`);
  page.on('dialog', () => {
    throw new Error('something ran');
  });
  await expect(page.locator('.listing-title')).toHaveText(nasty);
  await expect(page.locator('.listing-description')).toContainText('<img src=x');
  await expect(page.locator('main script, main img[src="x"]')).toHaveCount(0);
  expect(await page.title()).toBe(`${nasty} | MNNIT Living`);
});

test('the first view needs no request for its data', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Ready at once' });
  const page = await visit('/about');
  const asked = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/')) asked.push(new URL(request.url()).pathname);
  });
  await page.goto(`/item/${listing.id}`);
  await expect(page.locator('.listing-title')).toHaveText('Ready at once');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([`/api/listings/${listing.id}/more`]);
});
