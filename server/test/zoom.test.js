import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepInside, MOST, WHOLE, zoomAt } from '../../client/src/lib/zoom.js';

const room = { width: 400, height: 800 };
const photo = { width: 400, height: 500 };
// Where a point of the photo is on the screen, both measured from the middle.
const onScreen = ({ scale, x, y }, point) => ({ x: x + point.x * scale, y: y + point.y * scale });
const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.001, JSON.stringify([a, b]));

test('whatever is under the finger stays there while zooming', () => {
  const finger = { x: -120, y: 90 };
  const closer = zoomAt(WHOLE, finger, 2.5);
  assert.equal(closer.scale, 2.5);
  near(onScreen(closer, finger), finger);

  // Then somewhere else, further in and back out.
  const other = { x: 60, y: -200 };
  const under = { x: (other.x - closer.x) / 2.5, y: (other.y - closer.y) / 2.5 };
  for (const scale of [3.4, 1.3]) near(onScreen(zoomAt(closer, other, scale), under), other);
});

test('it never gets smaller than the whole photo, nor endlessly large', () => {
  assert.equal(zoomAt(WHOLE, { x: 10, y: 10 }, 0.2).scale, 1);
  assert.equal(zoomAt(WHOLE, { x: 10, y: 10 }, 50).scale, MOST);
});

test('a photo can be moved to its edges and no further', () => {
  const far = { scale: 2, x: 900, y: -900 };
  // Twice as large it's 800 by 1000, so 200 are hidden on either side and 100 above and below.
  assert.deepEqual(keepInside(far, photo, room), { scale: 2, x: 200, y: -100 });
  const within = { scale: 2, x: -150, y: 60 };
  assert.deepEqual(keepInside(within, photo, room), within);
});

test('where all of it fits it stays in the middle', () => {
  // At 1.5 it's 750 high, which is less than the screen.
  assert.deepEqual(keepInside({ scale: 1.5, x: 30, y: 80 }, photo, room), {
    scale: 1.5,
    x: 30,
    y: 0,
  });
  assert.deepEqual(keepInside({ scale: 1, x: 30, y: 80 }, photo, room), WHOLE);
});
