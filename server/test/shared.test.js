import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, spotName } from '../../shared/spots.js';
import { CATEGORIES, CONDITIONS } from '../../shared/categories.js';
import { price, plainDay, dayInIndia } from '../../shared/format.js';

test('prices use Indian grouping and zero is free', () => {
  assert.equal(price(120000), '₹1,20,000');
  assert.equal(price(450), '₹450');
  assert.equal(price(0), 'Free');
});

test('plain days read naturally and follow Indian time', () => {
  assert.equal(plainDay('2027-05-12'), '12 May');
  assert.equal(dayInIndia(new Date('2027-05-11T19:00:00Z')), '2027-05-12');
  assert.equal(dayInIndia(new Date('2027-05-11T18:00:00Z')), '2027-05-11');
});

test('there are 13 hostels and three common spots, each readable', () => {
  assert.equal(SPOTS.filter((spot) => spot.hostel).length, 13);
  assert.equal(SPOTS.length, 16);
  assert.equal(new Set(SPOTS.map((spot) => spot.key)).size, 16);
  assert.equal(spotName('svbh'), 'SVBH');
  assert.equal(spotName('gate'), 'Main Gate');
  for (const spot of SPOTS) assert.ok(contrast(spot.paint, spot.ink) >= 4.5, spot.key);
});

test('category and condition keys are unique', () => {
  assert.equal(new Set(CATEGORIES.map((item) => item.key)).size, CATEGORIES.length);
  assert.equal(new Set(CONDITIONS.map((item) => item.key)).size, CONDITIONS.length);
});

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
