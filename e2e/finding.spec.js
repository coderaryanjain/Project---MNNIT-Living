import { Session } from '../server/src/models/Session.js';
import { expect, isLost, post, problems, test } from './site.js';

const box = (page) => page.getByRole('combobox', { name: 'Search everything for sale' });
const list = (page) => page.getByRole('listbox');
const options = (page) => page.getByRole('option');
const picked = (page) => page.locator('[role=option][aria-selected=true]');
const looked = (page) => page.getByRole('region', { name: 'You looked at these' });
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

// Titles nobody else on the same site uses.
let things;
test.beforeEach(async ({ site }) => {
  if (things) return;
  const seller = await site.person({ name: 'Rohan' });
  things = [];
  for (const title of ['Numbat lamp', 'Numbat kettle', 'Numbat cycle']) {
    things.push(await post(seller, { title }));
  }
});

test('by keyboard: through the suggestions and back, away, and on to one of them', async ({
  visit,
}) => {
  const page = await visit('/about');
  await box(page).pressSequentially('num');
  await expect(options(page)).toHaveText(['Numbat cycle', 'Numbat kettle', 'Numbat lamp']);
  await expect(box(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(picked(page)).toHaveCount(0);

  await page.keyboard.press('ArrowDown');
  await expect(picked(page)).toHaveText('Numbat cycle');
  expect(await picked(page).getAttribute('id')).toBe(
    await box(page).getAttribute('aria-activedescendant'),
  );
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('num');
  // Past the last one is the box itself.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowDown');
  await expect(picked(page)).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await expect(picked(page)).toHaveText('Numbat lamp');

  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(box(page)).toHaveValue('num');
  await expect(box(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL('/about');

  await page.keyboard.press('ArrowDown');
  await expect(picked(page)).toHaveText('Numbat cycle');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/?q=Numbat+kettle');
  await expect(page.locator('.tile-title')).toHaveText(['Numbat kettle']);
  await expect(box(page)).toHaveValue('Numbat kettle');
  await expect(list(page)).toBeHidden();
});

test('Enter looks for exactly what was typed, and nothing opens again after it', async ({
  visit,
}) => {
  const page = await visit('/about');
  await box(page).pressSequentially('numbat');
  await expect(options(page)).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/?q=numbat');
  await expect(page.locator('.tile-title')).toHaveCount(3);
  await page.waitForTimeout(400);
  await expect(list(page)).toBeHidden();
  // One search is one step back.
  await page.goBack();
  await expect(page).toHaveURL('/about');
});

test('a slow answer to earlier letters changes nothing', async ({ visit }) => {
  const page = await visit('/about');
  let answer;
  await page.route('**/api/listings/suggest?q=nu', async (route) => {
    await new Promise((resolve) => (answer = resolve));
    return route.continue();
  });
  await box(page).pressSequentially('nu');
  await expect.poll(() => typeof answer).toBe('function');
  await box(page).pressSequentially('mbat l');
  await expect(options(page)).toHaveText(['Numbat lamp']);
  const late = page.waitForResponse(/suggest\?q=nu$/);
  answer();
  await late;
  await page.waitForTimeout(100);
  await expect(options(page)).toHaveText(['Numbat lamp']);
});

test('a tap on one opens it, a category included', async ({ visit }) => {
  const page = await visit('/', null, phone);
  await box(page).tap();
  await box(page).pressSequentially('numbat k');
  await options(page).filter({ hasText: 'Numbat kettle' }).tap();
  await expect(page).toHaveURL('/?q=Numbat+kettle');
  await expect(list(page)).toBeHidden();
  await expect(box(page)).not.toBeFocused();

  await box(page).fill('bike');
  await options(page).filter({ hasText: 'Everything in Cycles' }).tap();
  await expect(page).toHaveURL('/?category=cycles');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cycles');
  await expect(box(page)).toHaveValue('');
});

test('one that is picked is found, whatever was being looked at before', async ({ visit }) => {
  const page = await visit('/?category=books&condition=unused');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Books and notes');
  await box(page).fill('numbat l');
  await options(page).filter({ hasText: 'Numbat lamp' }).click();
  await expect(page).toHaveURL('/?q=Numbat+lamp');
  await expect(page.locator('.tile-title')).toHaveText(['Numbat lamp']);

  await page.goto('/?category=books');
  await box(page).click();
  await options(page).filter({ hasText: 'Numbat lamp' }).click();
  await expect(page).toHaveURL('/?q=Numbat+lamp');
  // What's typed goes on from what is open, so that a search can be narrowed down.
  await page.goto('/?category=books');
  await box(page).fill('numbat');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/?q=numbat&category=books');
});

test('an empty box offers the last searches, until they are cleared', async ({ visit }) => {
  const page = await visit('/about');
  await box(page).click();
  await expect(list(page)).toBeHidden();
  await box(page).fill('numbat lamp');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tile-title')).toHaveText(['Numbat lamp']);
  // On the market the results follow the typing. A search that rests a while was meant.
  await box(page).fill('numbat cy');
  await expect(page).toHaveURL('/?q=numbat+cy');
  await page.waitForTimeout(3300);
  await box(page).fill('numbat cycle');
  await page.keyboard.press('Enter');

  await page.goto('/about');
  await box(page).click();
  await expect(page.getByRole('listbox', { name: 'Your last searches' })).toBeVisible();
  // What was only on the way to a longer one isn't listed as well.
  await expect(options(page)).toHaveText(['numbat cycle', 'numbat lamp']);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/?q=numbat+lamp');

  await page.goto('/about');
  await box(page).click();
  await expect(options(page)).toHaveText(['numbat lamp', 'numbat cycle']);
  await page.locator('.suggest').getByRole('button', { name: 'Clear' }).press('Enter');
  await expect(list(page)).toBeHidden();
  await expect(box(page)).toBeFocused();
  await page.reload();
  await box(page).click();
  await page.keyboard.press('ArrowDown');
  await expect(list(page)).toBeHidden();
});

test('things looked at make a row on the front page, as long as they can be bought', async ({
  site,
  visit,
}) => {
  const seller = await site.person({ name: 'Aditi' });
  const bat = await post(seller, { title: 'Wombat bat' });
  const ball = await post(seller, { title: 'Wombat ball' });
  const net = await post(seller, { title: 'Wombat net' });
  const me = await site.person({ name: 'Priya' });
  const own = await post(me, { title: 'Wombat of my own' });
  const page = await visit('/about', me);
  const open = async ({ id, title }) => {
    await page.goto(`/item/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  };
  const home = async () => {
    await page.goto('/');
    await expect(page.locator('.market .tile').first()).toBeVisible();
  };
  const titles = looked(page).locator('.tile-title');

  // One is no row yet, and what's one's own doesn't count.
  await open(bat);
  await open(own);
  await home();
  await page.waitForLoadState('networkidle');
  await expect(looked(page)).toHaveCount(0);

  for (const thing of [ball, net, ball]) await open(thing);
  await home();
  await expect(titles).toHaveText(['Wombat ball', 'Wombat net', 'Wombat bat']);
  // It isn't in the way of a search.
  await page.goto('/?q=wombat');
  await expect(page.locator('.market .tile').first()).toBeVisible();
  await expect(looked(page)).toHaveCount(0);

  await seller.post(`/api/listings/${net.id}/status`, { status: 'sold' });
  await home();
  await expect(titles).toHaveText(['Wombat ball', 'Wombat bat']);
  // It's gone for good, even if it can be bought again.
  await seller.post(`/api/listings/${net.id}/status`, { status: 'available' });
  await home();
  await expect(titles).toHaveText(['Wombat ball', 'Wombat bat']);

  // Back leads to the same place on the page, with the row there.
  await looked(page).scrollIntoViewIfNeeded();
  const down = () => page.evaluate(() => window.scrollY);
  const before = await down();
  await looked(page).locator('.tile-link').nth(1).click();
  await expect(page.getByLabel('Message Aditi')).toBeVisible();
  await page.goBack();
  await expect(titles).toHaveText(['Wombat bat', 'Wombat ball']);
  expect(Math.abs((await down()) - before)).toBeLessThan(4);

  expect(await problems(page)).toEqual([]);
  await looked(page).getByRole('button', { name: 'Clear' }).press('Enter');
  await expect(looked(page)).toHaveCount(0);
  expect(await isLost(page)).toBe(false);
  // What was cleared stays away, also while the next row is still on its way.
  await page.route('**/api/listings/again?*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    return route.continue();
  });
  for (const title of ['Wombat net', 'Wombat ball']) {
    await page.locator('.market .tile-link', { hasText: title }).click();
    await expect(page.getByLabel('Message Aditi')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.market .tile').first()).toBeVisible();
  }
  expect(await titles.allTextContents()).toEqual([]);
  await expect(titles).toHaveText(['Wombat ball', 'Wombat net']);
  await page.unroute('**/api/listings/again?*');
  await looked(page).getByRole('button', { name: 'Clear' }).click();
  await home();
  await page.waitForLoadState('networkidle');
  await expect(looked(page)).toHaveCount(0);
});

test('the next person on the same computer sees none of it', async ({ site, visit }) => {
  const first = await site.person({ name: 'Priya' });
  const page = await visit('/about', first);
  const lookAround = async () => {
    for (const { id, title } of things.slice(0, 2)) {
      await page.goto(`/item/${id}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    }
    await box(page).fill('numbat lamp');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/?q=numbat+lamp');
  };
  const nothingLeft = async () => {
    await page.goto('/');
    await expect(page.locator('.tile').first()).toBeVisible();
    await expect(looked(page)).toHaveCount(0);
    await box(page).click();
    await page.keyboard.press('ArrowDown');
    await expect(list(page)).toBeHidden();
  };
  const signIn = async (person) =>
    page.context().addCookies([{ name: 'sid', value: person.jar.get('sid'), url: site.url }]);

  await lookAround();
  await page.goto('/');
  await expect(looked(page).locator('.tile')).toHaveCount(2);
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Sign out' }).last().click();
  await expect(page.locator('.top-nav').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await nothingLeft();
  expect(await page.evaluate(() => localStorage.getItem('recent'))).toBeNull();

  // This time the session ends by itself, and somebody else signs in.
  const second = await site.person({ name: 'Rahul' });
  await signIn(second);
  await lookAround();
  await Session.deleteMany({ user: second.id });
  await nothingLeft();
  await signIn(await site.person({ name: 'Meera' }));
  await nothingLeft();
});

test('nothing in the way of anyone while the list is open', async ({ visit }) => {
  for (const colorScheme of ['light', 'dark']) {
    const page = await visit('/', null, { ...phone, colorScheme });
    await page.setViewportSize({ width: 320, height: 640 });
    await box(page).fill('cy');
    await expect(options(page).first()).toHaveText('Everything in Cycles');
    await page.keyboard.press('ArrowDown');
    // Results are paler until the next ones are there.
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.market-stale')).toHaveCount(0);
    expect(await problems(page)).toEqual([]);
    const { over, small } = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('[role=option]')].filter(
        (option) => option.getBoundingClientRect().height < 43.5,
      ).length,
    }));
    expect({ over, small }).toEqual({ over: 0, small: 0 });
  }
  // Without the server's help the search still works.
  const page = await visit('/about');
  await page.route('**/suggest?*', (route) => route.abort('connectionfailed'));
  await box(page).fill('numbat');
  await page.waitForTimeout(300);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tile-title')).toHaveCount(3);
});
