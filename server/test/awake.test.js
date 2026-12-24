import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../src/config.js';
import { isDaytime, stayAwake } from '../src/lib/awake.js';

const MINUTE = 60_000;
const inIndia = (time) => new Date(`${time}:00+05:30`);

test('the day runs from half past six until two at night, wherever the server is', (t) => {
  const before = process.env.TZ;
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
  for (const zone of ['UTC', 'Asia/Kolkata', 'America/Los_Angeles']) {
    process.env.TZ = zone;
    for (const [time, day] of [
      ['06:29', false],
      ['06:30', true],
      ['12:00', true],
      ['23:59', true],
      ['00:00', true],
      ['01:59', true],
      ['02:00', false],
      ['04:00', false],
    ]) {
      assert.equal(isDaytime(inIndia(`2026-12-24T${time}`)), day, `${time}, server in ${zone}`);
    }
  }
});

// Runs a whole day in no time, and gives back what was asked for and when.
async function aDay(t, env, answer = async () => new Response('{}')) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: inIndia('2026-12-24T00:00') });
  const asked = [];
  const stop = stayAwake(readConfig(env), async (url) => {
    asked.push({ url, at: Date.now() });
    return answer();
  });
  for (let minute = 0; minute < 24 * 60; minute += 10) {
    t.mock.timers.tick(10 * MINUTE);
    await Promise.resolve();
  }
  stop();
  t.mock.timers.tick(60 * MINUTE);
  return asked;
}
const live = { KEEP_AWAKE: 'true', APP_URL: 'https://living.example' };

test('it calls its own address every ten minutes of the day and lets the night be', async (t) => {
  const asked = await aDay(t, live);
  assert.deepEqual([...new Set(asked.map(({ url }) => url))], ['https://living.example/healthz']);
  // From 0:10 to 1:50, and from 6:30 to midnight.
  assert.equal(asked.length, 11 + 106);
  const gaps = asked.slice(1).map(({ at }, i) => (at - asked[i].at) / MINUTE);
  assert.deepEqual(
    gaps.filter((gap) => gap !== 10),
    [280],
  );
});

test('a call that fails changes nothing', async (t) => {
  t.mock.method(console, 'error', () => {});
  const asked = await aDay(t, live, () =>
    Promise.reject(new Error('No network, as the test asked')),
  );
  assert.equal(asked.length, 117);
});

test('unless it is switched on, it calls nobody', async (t) => {
  for (const env of [{}, { ...live, KEEP_AWAKE: '' }, { ...live, KEEP_AWAKE: 'false' }]) {
    assert.deepEqual(await aDay(t, env), []);
    t.mock.timers.reset();
  }
});
