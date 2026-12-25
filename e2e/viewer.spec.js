import { photo } from '../server/test/helpers.js';
import { expect, isInLog, post, problems, test } from './site.js';

const viewer = (page) => page.getByRole('dialog', { name: 'Hero Sprint' });
const count = (page) => page.locator('.viewer-count');
const large = (page, i) => page.locator('.viewer img').nth(i);
const tool = (page, name) => viewer(page).getByRole('button', { name });
const inGallery = (page, i) =>
  page.getByRole('button', { name: `Hero Sprint, photo ${i} of 3`, exact: true });

// What has to be the same again once it's closed.
const where = (page) =>
  page.evaluate(() => ({
    address: window.location.href,
    down: window.scrollY,
    across: document.querySelector('.gallery-strip').scrollLeft,
  }));

const scaleOf = (page, i) =>
  large(page, i).evaluate((img) => new DOMMatrix(getComputedStyle(img).transform).a);
const zoomedTo = (page, i, scale) =>
  expect.poll(async () => Math.round((await scaleOf(page, i)) * 10) / 10).toBe(scale);

// Opening by a double tap mustn't close it again, so taps right after opening aren't listened to.
const settled = async (page) => {
  await expect(viewer(page)).toBeVisible();
  await page.waitForTimeout(450);
};

test('by mouse: open, look closer, drag, step back, go on, and close beside the photo', async ({
  site,
  visit,
}) => {
  const listing = await post(await site.person(), { title: 'Hero Sprint' }, 3);
  const page = await visit('/about', null, { viewport: { width: 1200, height: 700 } });
  await page.goto(`/item/${listing.id}`);
  await inGallery(page, 1).waitFor();
  await page.evaluate(() => window.scrollTo(0, 60));
  await expect.poll(async () => (await where(page)).down).toBe(60);
  const before = await where(page);

  // On Windows and Linux the page's scrollbar keeps its room, so the viewer is narrower than the
  // window, and what shows beside it has to be dark as well. On a Mac it's made to be narrower.
  await page.locator('.viewer').evaluate((dialog) => (dialog.style.width = 'calc(100% - 15px)'));
  await inGallery(page, 1).click();
  await settled(page);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(11, 21, 19)');
  await expect(count(page)).toContainText('1 / 3');
  await expect(large(page, 0)).toHaveAttribute('src', /-l\.webp$/);
  await expect.poll(() => large(page, 0).evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  const whole = await large(page, 0).boundingBox();
  expect(whole.height).toBeGreaterThan(600);

  // What was clicked on stays under the pointer.
  const at = { x: 600, y: 450 };
  await page.mouse.click(at.x, at.y);
  await zoomedTo(page, 0, 2.5);
  const closer = await large(page, 0).boundingBox();
  const share = (box) => [(at.x - box.x) / box.width, (at.y - box.y) / box.height];
  expect(share(closer)[0]).toBeCloseTo(share(whole)[0], 2);
  expect(share(closer)[1]).toBeCloseTo(share(whole)[1], 2);

  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(600, 340, { steps: 4 });
  await page.mouse.up();
  const dragged = await large(page, 0).boundingBox();
  expect(dragged.y).toBeCloseTo(closer.y - 60, 0);
  await zoomedTo(page, 0, 2.5);
  // It can't be thrown out of the screen.
  await page.mouse.down();
  await page.mouse.move(600, -4000, { steps: 4 });
  await page.mouse.up();
  const end = await large(page, 0).boundingBox();
  expect(end.y + end.height).toBeCloseTo(700, 0);

  await page.mouse.click(600, 340);
  await zoomedTo(page, 0, 1);
  // A double click is one look closer, not a look closer and back.
  await page.mouse.dblclick(600, 340);
  await zoomedTo(page, 0, 2.5);
  await tool(page, 'Next photo').click();
  await expect(count(page)).toContainText('2 / 3');
  await zoomedTo(page, 0, 1);
  await tool(page, 'Previous photo').click();
  await expect(count(page)).toContainText('1 / 3');

  await page.mouse.click(30, 200);
  await expect(viewer(page)).toBeHidden();
  expect(await where(page)).toEqual(before);
  // Nothing of it is left in the history.
  await page.goBack();
  await expect(page).toHaveURL('/about');
});

test('by keyboard: open, go through them, look closer, and be back on the photo', async ({
  site,
  visit,
}) => {
  const listing = await post(await site.person(), { title: 'Hero Sprint' }, 3);
  for (const colorScheme of ['light', 'dark']) {
    const page = await visit(`/item/${listing.id}`, null, { colorScheme });
    await inGallery(page, 1).focus();
    await page.keyboard.press('ArrowRight');
    await expect(inGallery(page, 2)).toBeFocused();
    await expect
      .poll(async () => (await where(page)).across)
      .toBe(await page.locator('.gallery-strip').evaluate((strip) => strip.clientWidth));
    const before = await where(page);

    await page.keyboard.press('Enter');
    await expect(count(page)).toContainText('2 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(count(page)).toContainText('3 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(tool(page, 'Next photo')).toHaveAttribute('aria-disabled', 'true');
    await expect(count(page)).toContainText('3 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(count(page)).toContainText('2 / 3');

    await page.keyboard.press('+');
    await expect.poll(() => scaleOf(page, 1)).toBeGreaterThan(1);
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('+');
    const high = await large(page, 1).boundingBox();
    await page.keyboard.press('ArrowDown');
    expect((await large(page, 1).boundingBox()).y).toBeLessThan(high.y);
    await expect(count(page)).toContainText('2 / 3');
    await tool(page, 'Zoom out').focus();
    await page.keyboard.press('Enter');
    await zoomedTo(page, 1, 1);
    await expect(tool(page, 'Zoom in')).toBeFocused();
    expect(await problems(page)).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(viewer(page)).toBeHidden();
    await expect(inGallery(page, 2)).toBeFocused();
    expect(await where(page)).toEqual(before);
    // The way out isn't taken twice.
    await page.waitForTimeout(200);
    await expect(page).toHaveURL(`/item/${listing.id}`);
  }
});

test('by touch: swipe, double tap, pinch, turn the phone, and go Back', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Hero Sprint' }, 3);
  const page = await visit(`/item/${listing.id}`, null, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const hand = await page.context().newCDPSession(page);
  const touchAt = (at, type, ...points) =>
    hand.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      timestamp: at / 1000,
    });
  const touch = (...what) => touchAt(Date.now(), ...what);
  // On a real screen every touch comes with the moment it was made. That way two quick taps stay
  // two quick taps, however slow the computer is.
  const tap = (point, at = Date.now()) =>
    Promise.all([touchAt(at, 'touchStart', point), touchAt(at + 50, 'touchEnd')]);
  const tapTwice = async (one, two = one) => {
    const at = Date.now();
    await tap(one, at);
    await tap(two, at + 150);
  };
  await inGallery(page, 1).waitFor();
  await page.evaluate(() => window.scrollTo(0, 80));
  await expect.poll(async () => (await where(page)).down).toBe(80);
  const before = await where(page);

  // A double tap opens it too. Its second half would land beside the photo and mustn't close it.
  const opening = Date.now();
  await tap([200, 100], opening);
  await viewer(page).waitFor();
  await tap([200, 100], opening + 150);
  await settled(page);

  await touch('touchStart', [320, 420]);
  for (let x = 300; x >= 60; x -= 20) {
    await touch('touchMove', [x, 420]);
    await page.waitForTimeout(12);
  }
  await touch('touchEnd');
  await expect(count(page)).toContainText('2 / 3');

  // One tap does nothing. Two in the same place look closer, and two more step back.
  await tap([200, 430]);
  await page.waitForTimeout(450);
  await zoomedTo(page, 1, 1);
  await tapTwice([200, 430], [203, 433]);
  await zoomedTo(page, 1, 2.5);
  const closer = await large(page, 1).boundingBox();
  // Now a finger moves the photo instead of going to the next. The page has to claim that, or the
  // next tap can get lost. On a Mac it never does, so this looks at the claim as well.
  await page.evaluate(() =>
    window.addEventListener('touchmove', (event) => (window.claimed = event.defaultPrevented)),
  );
  let at = Date.now();
  await touchAt(at, 'touchStart', [250, 420]);
  for (const x of [240, 220, 200, 170]) await touchAt((at += 15), 'touchMove', [x, 420]);
  await touchAt(at + 15, 'touchEnd');
  expect((await large(page, 1).boundingBox()).x).toBeCloseTo(closer.x - 80, 0);
  await expect(count(page)).toContainText('2 / 3');
  expect(await page.evaluate(() => window.claimed)).toBe(true);
  await tapTwice([200, 430]);
  await zoomedTo(page, 1, 1);

  // Two fingers, 100 apart and then 300.
  await touch('touchStart', [150, 420], [250, 420]);
  for (const by of [20, 50, 80, 100]) await touch('touchMove', [150 - by, 420], [250 + by, 420]);
  await touch('touchEnd');
  await zoomedTo(page, 1, 3);
  await touch('touchStart', [50, 420], [350, 420]);
  for (const by of [50, 100, 140]) await touch('touchMove', [50 + by, 420], [350 - by, 420]);
  await touch('touchEnd');
  await zoomedTo(page, 1, 1);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(count(page)).toContainText('2 / 3');
  await expect(large(page, 1)).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(large(page, 1)).toBeInViewport({ ratio: 0.99 });
  await expect(count(page)).toContainText('2 / 3');
  for (const button of await viewer(page).getByRole('button').all()) {
    const { width, height } = await button.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(43.5);
  }

  await page.goBack();
  await expect(viewer(page)).toBeHidden();
  await expect.poll(() => where(page)).toEqual(before);

  // It's still open after a reload, and closing it then doesn't lead away either.
  await tap([200, 200]);
  await settled(page);
  await page.reload();
  await settled(page);
  await tool(page, 'Close').tap();
  await expect(viewer(page)).toBeHidden();
  await expect(page).toHaveURL(`/item/${listing.id}`);
});

test('someone who wants less motion gets none', async ({ site, visit }) => {
  const listing = await post(await site.person(), { title: 'Hero Sprint' }, 3);
  const moves = async (reducedMotion) => {
    const page = await visit(`/item/${listing.id}`, null, { reducedMotion });
    await inGallery(page, 1).click();
    await settled(page);
    return page.evaluate(() => {
      const styles = ['.viewer', '.viewer img'].map((which) =>
        getComputedStyle(document.querySelector(which)),
      );
      return styles.some(
        ({ animationName, transitionDuration }) =>
          animationName !== 'none' || parseFloat(transitionDuration) > 0,
      );
    });
  };
  expect(await moves('reduce')).toBe(false);
  expect(await moves('no-preference')).toBe(true);
});

test('photos in a chat open the same way, and the chat is as it was after', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Rohan Mishra' });
  const buyer = await site.person({ name: 'Priya Verma' });
  const listing = await post(seller, { title: 'Hero Sprint' });
  const { body } = await buyer.post(`/api/listings/${listing.id}/messages`, {
    text: 'Is this still available?',
    clientId: 'first',
  });
  const chat = `/api/conversations/${body.conversation}`;
  for (const [i, colour] of ['#aa0000', '#00aa00', '#0000aa'].entries()) {
    const form = new FormData();
    form.set('clientId', `photo-${i}`);
    form.append('photos', new Blob([await photo(900, 1200, colour)]), 'a.jpg');
    expect((await seller.post(`${chat}/photos`, form)).status).toBe(201);
  }
  const page = await visit(`/inbox/${body.conversation}`, buyer);
  const dialog = page.getByRole('dialog', { name: 'Photos with Rohan' });
  const inChat = page.getByRole('button', { name: 'Photo from Rohan' });
  await expect(inChat).toHaveCount(3);
  await page.locator('.composer textarea').fill('About the second one');
  await inChat.nth(1).scrollIntoViewIfNeeded();
  const down = () => page.locator('.chat-scroll').evaluate((scroller) => scroller.scrollTop);
  const before = await down();

  await inChat.nth(1).click();
  await expect(dialog).toBeVisible();
  expect(await isInLog(dialog)).toBe(false);
  await expect(count(page)).toContainText('2 / 3');
  await expect(large(page, 1)).toHaveAttribute('src', /-l\.webp$/);
  expect(await problems(page)).toEqual([]);
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(`/inbox/${body.conversation}`);
  await expect(page.locator('.composer textarea')).toHaveValue('About the second one');
  expect(await down()).toBe(before);

  // One that arrives meanwhile is simply the next.
  await inChat.nth(1).click();
  const form = new FormData();
  form.set('clientId', 'photo-4');
  form.append('photos', new Blob([await photo(900, 700, '#aaaa00')]), 'a.jpg');
  await seller.post(`${chat}/photos`, form);
  await expect(count(page)).toContainText('2 / 4');

  await page.goBack();
  await expect(dialog).toBeHidden();

  // One's own can be looked at while it's still on its way.
  await page.route('**/photos', (route) => new Promise(() => route));
  await page
    .locator('.composer input[type=file]')
    .setInputFiles([
      { name: 'mine.jpg', mimeType: 'image/jpeg', buffer: await photo(900, 1200, '#224466') },
    ]);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Your photo' }).click();
  await expect(count(page)).toContainText('5 / 5');
  await expect(large(page, 4)).toHaveAttribute('src', /^blob:/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
