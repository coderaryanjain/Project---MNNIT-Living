import { test } from 'node:test';
import assert from 'node:assert/strict';
import jsqr from 'jsqr';
import { qr } from '../../shared/qr.js';

// Drawn the way a page draws it, then read by somebody else's reader.
function readBack(grid, { scale = 4, dark = 0, light = 255, damage = () => false } = {}) {
  const side = (grid.length + 8) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const [row, column] = [Math.floor(y / scale) - 4, Math.floor(x / scale) - 4];
      const on = Boolean(grid[row]?.[column]) !== damage(row, column);
      pixels.fill(on ? dark : light, (y * side + x) * 4, (y * side + x) * 4 + 3);
    }
  }
  return jsqr(pixels, side, side)?.data;
}

const id = '6b2c509095459216095c80cc';

test('addresses of every length read back exactly', () => {
  for (let length = 1; length <= 213; length += 1) {
    const text = `https://mnnit-living.example/item/${id}?${'a1/-'.repeat(60)}`.slice(0, length);
    assert.equal(readBack(qr(text)), text, `${length} characters`);
  }
});

test('other scripts and odd characters survive', () => {
  for (const text of ['https://example.in/साइकिल', 'Prix: 20 € 🚲', '%00%FF']) {
    assert.equal(readBack(qr(text)), text);
  }
});

test('a real address stays small enough for a tear-off strip', () => {
  const grid = qr(`https://mnnit-living.onrender.com/item/${id}`);
  assert.ok(grid.length <= 37, `${grid.length} squares wide`);
  for (const row of grid) {
    assert.equal(row.length, grid.length);
    assert.ok(row.every((on) => typeof on === 'boolean'));
  }
});

test('grey toner and a scratch across it are still readable', () => {
  const text = `https://mnnit-living.onrender.com/item/${id}`;
  const scratch = (row, column) => row === 20 && column > 12 && column < 24;
  assert.equal(readBack(qr(text), { dark: 90, light: 205 }), text);
  assert.equal(readBack(qr(text), { damage: scratch }), text);
});

test('something too long to fit says so', () => {
  assert.throws(() => qr('x'.repeat(214)), /too long/i);
});
