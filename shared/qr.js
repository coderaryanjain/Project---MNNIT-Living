// Makes QR codes, so that no outside service gets to know who prints what.
// Bytes only, error correction level M: enough to survive a crease or thin toner.

// For versions 1 to 10: codewords in all, error correction codewords per block, blocks.
const SIZES = [
  [26, 10, 1],
  [44, 16, 1],
  [70, 26, 1],
  [100, 18, 2],
  [134, 24, 2],
  [172, 16, 4],
  [196, 18, 4],
  [242, 22, 4],
  [292, 22, 5],
  [346, 26, 5],
];
const ALIGNMENT = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];
const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

// Returns rows of booleans, true for dark. The white border around it is up to the caller.
export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  const version = 1 + SIZES.findIndex((_, i) => bytes.length <= capacity(i + 1));
  if (!version) throw new Error('That is too long for a QR code.');

  const { grid, free } = layOut(version);
  const bits = codewords(bytes, version).flatMap((word) => toBits(word, 8));
  free.forEach(([r, c], i) => {
    grid[r][c] = bits[i] === 1;
  });
  const tries = MASKS.map((mask, number) => {
    const masked = grid.map((row) => [...row]);
    for (const [r, c] of free) masked[r][c] = masked[r][c] !== mask(r, c);
    writeFormat(masked, number);
    return { masked, score: penalty(masked) };
  });
  return tries.reduce((best, next) => (next.score < best.score ? next : best)).masked;
}

const toBits = (value, length) => Array.from({ length }, (_, i) => (value >> (length - 1 - i)) & 1);
const countLength = (version) => (version < 10 ? 8 : 16);

function dataLength(version) {
  const [total, perBlock, blocks] = SIZES[version - 1];
  return total - perBlock * blocks;
}
const capacity = (version) => Math.floor((dataLength(version) * 8 - 4 - countLength(version)) / 8);

// Arithmetic in the field of 256 elements that the error correction is defined over.
const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP[i] = x;
  EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x > 127 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function corrections(data, length) {
  let generator = [1];
  for (let i = 0; i < length; i += 1) {
    const before = generator;
    generator = [...before, 0].map((term, j) => term ^ times(before[j - 1] ?? 0, EXP[i]));
  }
  let rest = Array(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest = [...rest.slice(1), 0].map((term, j) => term ^ times(generator[j + 1], factor));
  }
  return rest;
}

function codewords(bytes, version) {
  const [total, perBlock, blocks] = SIZES[version - 1];
  const room = dataLength(version);
  const bits = [
    ...toBits(4, 4),
    ...toBits(bytes.length, countLength(version)),
    ...[...bytes].flatMap((byte) => toBits(byte, 8)),
  ];
  // The end mark, then zeros up to a whole byte.
  bits.push(...Array(Math.min(4, room * 8 - bits.length)).fill(0));
  bits.push(...Array((8 - (bits.length % 8)) % 8).fill(0));
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room; i += 1) data.push(i % 2 ? 0x11 : 0xec);

  // The last blocks are one longer when it doesn't divide evenly. All are then interleaved.
  const base = Math.floor(total / blocks) - perBlock;
  const longer = total % blocks;
  const parts = [];
  for (let i = 0, at = 0; i < blocks; i += 1) {
    const length = base + (i >= blocks - longer ? 1 : 0);
    parts.push(data.slice(at, at + length));
    at += length;
  }
  const checks = parts.map((part) => corrections(part, perBlock));
  const interleave = (lists, length) =>
    Array.from({ length }, (_, i) => lists.map((list) => list[i])).flat();
  const mixed = interleave(parts, base + 1).filter((word) => word !== undefined);
  return [...mixed, ...interleave(checks, perBlock)];
}

// Draws everything that isn't data, and lists the cells left for the data in the order it runs.
function layOut(version) {
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const square = (row, column, reach, isDark) => {
    for (let r = Math.max(0, row - reach); r <= Math.min(size - 1, row + reach); r += 1) {
      for (let c = Math.max(0, column - reach); c <= Math.min(size - 1, column + reach); c += 1) {
        grid[r][c] = isDark(Math.max(Math.abs(r - row), Math.abs(c - column)));
      }
    }
  };
  for (const [r, c] of [
    [3, 3],
    [3, size - 4],
    [size - 4, 3],
  ]) {
    square(r, c, 4, (ring) => ring !== 2 && ring !== 4);
  }
  const places = ALIGNMENT[version - 1];
  for (const r of places) {
    for (const c of places) {
      const inCorner = (r === 6 && (c === 6 || c === size - 7)) || (r === size - 7 && c === 6);
      if (!inCorner) square(r, c, 2, (ring) => ring !== 1);
    }
  }
  for (let i = 8; i < size - 8; i += 1) {
    grid[6][i] ??= i % 2 === 0;
    grid[i][6] ??= i % 2 === 0;
  }
  writeFormat(grid, 0);
  if (version > 6) writeVersion(grid, version);

  const free = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i += 1) {
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1]) if (grid[r][c] === null) free.push([r, c]);
    }
  }
  return { grid, free };
}

// `value` followed by the remainder that lets a reader check and repair it.
function withCheck(value, length, divisor) {
  let rest = value;
  for (let i = 0; i < length; i += 1) rest = (rest << 1) ^ ((rest >> (length - 1)) * divisor);
  return (value << length) | rest;
}

function writeFormat(grid, mask) {
  const size = grid.length;
  // Level M is 00, so the mask number is all there is to say.
  const bits = withCheck(mask, 10, 0x537) ^ 0x5412;
  for (let i = 0; i < 15; i += 1) {
    const on = ((bits >> i) & 1) === 1;
    if (i < 6) grid[i][8] = on;
    else if (i < 8) grid[i + 1][8] = on;
    else if (i === 8) grid[8][7] = on;
    else grid[8][14 - i] = on;
    if (i < 8) grid[8][size - 1 - i] = on;
    else grid[size - 15 + i][8] = on;
  }
  grid[size - 8][8] = true;
}

function writeVersion(grid, version) {
  const bits = withCheck(version, 12, 0x1f25);
  for (let i = 0; i < 18; i += 1) {
    const [far, near] = [grid.length - 11 + (i % 3), Math.floor(i / 3)];
    const on = ((bits >> i) & 1) === 1;
    grid[near][far] = on;
    grid[far][near] = on;
  }
}

// Long runs, solid blocks and anything that looks like a corner make a code harder to read.
function penalty(grid) {
  const size = grid.length;
  const columns = grid.map((_, c) => grid.map((row) => row[c]));
  let score = 0;
  for (const line of [...grid, ...columns]) {
    const text = line.map(Number).join('');
    for (const [run] of text.matchAll(/(\d)\1{4,}/g)) score += run.length - 2;
    score += 40 * [...text.matchAll(/(?=10111010000|00001011101)/g)].length;
  }
  for (let r = 1; r < size; r += 1) {
    for (let c = 1; c < size; c += 1) {
      const same = [grid[r - 1][c], grid[r][c - 1], grid[r - 1][c - 1]];
      if (same.every((cell) => cell === grid[r][c])) score += 3;
    }
  }
  const dark = grid.flat().filter(Boolean).length / (size * size);
  return score + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}
