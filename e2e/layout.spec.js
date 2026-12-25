import { expect, post, test } from './site.js';
import { tour } from './tour.js';

const groups = [
  ['signed out', 'open'],
  ['signed in', 'signedIn'],
];

for (const [who, group] of groups) {
  test(`nothing scrolls sideways or breaks a short word, ${who}`, async ({ site, visit }) => {
    const pages = await tour(site);
    const page = await visit('/', group === 'signedIn' ? pages.admin : null);
    const tight = [];
    for (const path of pages[group]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      for (const width of [320, 360, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        const found = [...(await page.evaluate(findWide)), ...(await page.evaluate(findBroken))];
        tight.push(...found.map((what) => `${path} at ${width}: ${what}`));
      }
    }
    expect(tight).toEqual([]);
  });

  test(`everything you can tap is big enough, ${who}`, async ({ site, visit }) => {
    const pages = await tour(site);
    const page = await visit('/', group === 'signedIn' ? pages.admin : null, {
      viewport: { width: 360, height: 800 },
      isMobile: true,
      hasTouch: true,
    });
    const small = [];
    for (const path of pages[group]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      small.push(...(await page.evaluate(findSmall)).map((what) => `${path}: ${what}`));
    }
    expect(small).toEqual([]);
  });
}

// The page itself, and whatever scrolls inside it, apart from the rows that are there to be swiped.
function findWide() {
  const swiped = '.tabs, .gallery-strip, .tray, .composer-replies, .looked-row';
  return [...document.querySelectorAll('html, body *')].flatMap((element) => {
    const over = element.scrollWidth - element.clientWidth;
    if (over <= 0 || element.matches(swiped)) return [];
    const { overflowX } = getComputedStyle(element);
    if (!element.matches('html') && !/auto|scroll/.test(overflowX)) return [];
    return [`${element.className || element.tagName} by ${over}px`];
  });
}

// People’s own words can be as long as they like, but one like “Report” always fits on a line.
function findBroken() {
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const found = [];
  while (words.nextNode()) {
    const word = words.currentNode;
    if (!/^\p{L}{2,12}$/u.test(word.data.trim())) continue;
    range.selectNodeContents(word);
    const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
    if (lines.size > 1) found.push(`“${word.data.trim()}” is broken`);
  }
  return found;
}

// Links inside a sentence are as tall as their line, apart from people’s names. Hidden inputs have a
// label to tap.
function findSmall() {
  const all = document.querySelectorAll('a, button, input, select, textarea');
  return [...all].flatMap((element) => {
    const target = element.closest('label') ?? element;
    const { width, height } = target.getBoundingClientRect();
    const { display } = getComputedStyle(target);
    const hidden = !target.checkVisibility({ visibilityProperty: true }) || !width;
    const inText = display === 'inline' && !target.matches('.name-link');
    if (hidden || inText || target.matches('.skip')) return [];
    if (width >= 43.5 && height >= 43.5) return [];
    const name = (target.ariaLabel || target.textContent || target.tagName).trim().slice(0, 40);
    return [`${name} is ${Math.round(width)}x${Math.round(height)}`];
  });
}

test('someone can find, ask about and discuss a thing by keyboard alone', async ({
  site,
  visit,
}) => {
  const listing = await post(await site.person({ name: 'Rohan' }), { title: 'Keyboard kettle' });
  const page = await visit('/?q=keyboard+kettle', await site.person());
  await expect(page.locator('.tile')).toHaveCount(1);

  // Every stop on the way has to be visible.
  const unseen = [];
  const tabTo = async (target) => {
    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press('Tab');
      const problem = await page.evaluate(() => {
        const at = document.activeElement;
        const shown = getComputedStyle(at).outlineStyle !== 'none' || at.closest('.search');
        return shown || at === document.body ? '' : at.outerHTML.slice(0, 80);
      });
      if (problem) unseen.push(problem);
      if (await target.evaluate((element) => element === document.activeElement)) return;
    }
    throw new Error(`Never reached ${target}`);
  };

  await tabTo(page.getByRole('link', { name: 'Skip to the page' }));
  await page.keyboard.press('Enter');
  await tabTo(page.locator('.tile-link'));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/item/${listing.id}`);
  // A new page starts at its top. Until then a Tab could still count on the old one.
  await expect(page.locator('main')).toBeFocused();
  await tabTo(page.getByRole('button', { name: 'Is this still available?' }));
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Message Rohan')).toBeFocused();
  await tabTo(page.getByRole('button', { name: 'Send', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sent.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the chat' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.message-text')).toHaveText('Is this still available?');
  await expect(page.locator('.composer textarea')).toBeFocused();
  await page.keyboard.type('I can come at five.');
  await page.keyboard.press('Enter');
  await expect(page.locator('.message-text').last()).toHaveText('I can come at five.');
  expect(unseen).toEqual([]);
});

test('menus and dialogs open, close and give the focus back by keyboard', async ({
  site,
  visit,
}) => {
  const listing = await post(await site.person(), { title: 'Escape hatch' });
  const page = await visit('/?q=escape', await site.person());
  const condition = page.getByRole('button', { name: 'Condition' });
  await condition.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Worn')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Worn')).toHaveCount(0);
  await expect(condition).toBeFocused();

  await page.goto(`/item/${listing.id}`);
  const report = page.getByRole('button', { name: 'Report' });
  await report.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(report).toBeFocused();
});

test('the tag wipes in when the headline changes, unless motion is off', async ({
  site,
  visit,
}) => {
  const seller = await site.person();
  for (const title of ['Moving one', 'Moving two']) await post(seller, { title });
  for (const [reducedMotion, runs] of [
    ['no-preference', true],
    ['reduce', false],
  ]) {
    const page = await visit('/', null, { reducedMotion });
    // Slowed down, so it's still going when we look.
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Animation.enable');
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 0.05 });
    await page.getByRole('button', { name: 'Show me another' }).click();
    const moving = () => page.evaluate(() => document.getAnimations().map((a) => a.animationName));
    if (runs) await expect.poll(moving).toContain('paint-on');
    else expect(await moving()).toEqual([]);
  }
});

test('the tag travels with the photo into the listing, unless motion is off', async ({
  site,
  visit,
}) => {
  await post(await site.person(), { title: 'Travelling thing' });
  const open = async (reducedMotion) => {
    const page = await visit('/?q=travelling', null, { reducedMotion });
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Animation.enable');
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 0.05 });
    // Writes down everything that ever moves, because without motion it's over at once.
    await page.evaluate(() => {
      window.moved = new Set();
      const look = () => {
        for (const { effect } of document.getAnimations()) {
          window.moved.add(effect.pseudoElement ?? '');
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.locator('.tile-link').click();
    await expect(page.locator('.listing-title')).toHaveText('Travelling thing');
    return () => page.evaluate(() => [...window.moved].join());
  };
  const moved = await open('no-preference');
  await expect.poll(moved).toMatch(/group\(tag-/);
  expect(await moved()).toMatch(/group\(photo-/);

  const still = await open('reduce');
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(await still()).not.toMatch(/tag-|photo-|stamp-/);
});

test('the theme follows the system until someone chooses', async ({ visit }) => {
  const page = await visit('/', null, { colorScheme: 'dark' });
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(theme).toBe('light');
  await page.getByRole('button', { name: 'Switch to dark' }).click();
  expect(await theme()).toBe('dark');
  await page.reload({ waitUntil: 'commit' });
  await expect.poll(theme).toBe('dark');
  await expect(page.getByRole('button', { name: 'Switch to light' })).toBeVisible();
});
