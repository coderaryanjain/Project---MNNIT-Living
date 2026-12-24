import jsqr from 'jsqr';
import sharp from 'sharp';
import { expect, post, test } from './site.js';

// What Chrome would send to the printer: how many pages, and how big.
async function print(page) {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const [, width, height] = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  return {
    pages: pdf.match(/\/Type\s*\/Page\b/g).length,
    size: [Math.round(width), Math.round(height)],
  };
}

// Reads every code on the paper, once in colour and once as a grey printer would leave it.
async function scan(page) {
  await page.emulateMedia({ media: 'print' });
  const found = [];
  for (const code of await page.locator('.qr').all()) {
    const picture = await code.screenshot();
    found.push(await read(sharp(picture)));
    found.push(await read(sharp(picture).grayscale().linear(0.6, 60)));
  }
  return found;
}

async function read(image) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const at = i * channels;
    const [r, g, b] = channels < 3 ? [data[at], data[at], data[at]] : data.subarray(at, at + 3);
    pixels.set([r, g, b, 255], i * 4);
  }
  return jsqr(pixels, width, height)?.data;
}

const A4 = [595, 842];
const sharpScreen = { deviceScaleFactor: 2 };

for (const [what, details] of [
  ['an ordinary listing', { title: 'Hero Sprint cycle', price: 2800 }],
  ['a very long title', { title: 'W'.repeat(60), price: 500000, spot: 'malaviya' }],
  ['something free', { title: 'First year books', price: 0, spot: 'library' }],
]) {
  test(`the notice for ${what} is one A4 page and its codes lead back to it`, async ({
    site,
    visit,
  }) => {
    const seller = await site.person({ name: 'Rohan Mishra' });
    const listing = await post(seller, details);
    const page = await visit(`/item/${listing.id}`, seller, sharpScreen);
    await page.getByRole('link', { name: 'Print a notice' }).click();
    await expect(page.locator('.sheet-title')).toHaveText(details.title);
    await page.waitForLoadState('networkidle');
    expect(await print(page)).toEqual({ pages: 1, size: A4 });
    const codes = await scan(page);
    expect(codes).toHaveLength(18);
    expect(new Set(codes)).toEqual(new Set([`${site.url}/item/${listing.id}`]));
  });
}

for (const count of [1, 7, 14]) {
  test(`a notice for ${count} of someone’s things is one A4 page too`, async ({ site, visit }) => {
    const seller = await site.person({ name: 'Aishwarya Venkataraghavan' });
    for (let i = 0; i < count; i += 1) await post(seller, { title: `Thing number ${i}`, price: i });
    const page = await visit(`/people/${seller.id}`, seller, sharpScreen);
    await page.getByRole('link', { name: 'Print a notice' }).click();
    await expect(page.locator('.sheet-goods li')).toHaveCount(Math.min(count, 12));
    await page.waitForLoadState('networkidle');
    expect(await print(page)).toEqual({ pages: 1, size: A4 });
    const address = `${site.url}/people/${seller.id}`;
    expect(await scan(page)).toEqual([address, address]);
    if (count > 12) await expect(page.getByText('You’ll find 2 more there.')).toBeVisible();
  });
}

test('nothing on the paper spills out of its place', async ({ site, visit }) => {
  const seller = await site.person({ name: 'W'.repeat(40) });
  const listing = await post(seller, { title: 'W'.repeat(60), price: 500000 });
  for (const path of [`/item/${listing.id}/notice`, `/people/${seller.id}/notice`]) {
    for (const width of [360, 1280]) {
      const page = await visit(path, seller, { viewport: { width, height: 800 } });
      await page.waitForLoadState('networkidle');
      const spilt = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet').getBoundingClientRect();
        return [...document.querySelectorAll('.sheet p, .sheet h2, .sheet img, .sheet .qr')]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.right > sheet.right + 1 || box.bottom > sheet.bottom + 1;
          })
          .map((element) => element.className || element.tagName);
      });
      expect(spilt, `${path} at ${width}`).toEqual([]);
    }
  }
});

test('nothing is so close to the edge of the paper that a printer would miss it', async ({
  site,
  visit,
}) => {
  const seller = await site.person();
  const listing = await post(seller, { title: 'Hero Sprint cycle, 21 gears', price: 6500 });
  const page = await visit(`/item/${listing.id}/notice`, seller);
  await page.waitForLoadState('networkidle');
  const { edge, lean } = await page.evaluate(() => {
    const sheet = document.querySelector('.sheet').getBoundingClientRect();
    const mm = sheet.width / 210;
    const box = (element) => element.getBoundingClientRect();
    const all = [...document.querySelectorAll('.sheet .qr, .sheet p, .strip-words > *')].map(box);
    const middle = ({ left, right }) => (left + right) / 2;
    const strips = [...document.querySelectorAll('.sheet-strips li')];
    return {
      edge: Math.min(...all.flatMap((b) => [b.left - sheet.left, sheet.right - b.right])) / mm,
      lean: strips.map((li) => {
        const words = [...li.querySelectorAll('.strip-words > *')].map(box);
        const left = Math.min(...words.map((b) => b.left));
        const right = Math.max(...words.map((b) => b.right));
        return Math.abs(middle({ left, right }) - middle(box(li))) / mm;
      }),
    };
  });
  expect(edge).toBeGreaterThanOrEqual(4.9);
  expect(Math.max(...lean)).toBeLessThan(1);
});

test('only the owner gets to print one', async ({ site, visit }) => {
  const seller = await site.person();
  const listing = await post(seller, { title: 'Not your notice' });
  const page = await visit(`/item/${listing.id}/notice`, await site.person());
  await expect(page.getByRole('heading', { name: 'Only the seller can print this' })).toBeVisible();
  await page.goto(`/people/${seller.id}/notice`);
  await expect(
    page.getByRole('heading', { name: /only print a notice for your own/ }),
  ).toBeVisible();
});
