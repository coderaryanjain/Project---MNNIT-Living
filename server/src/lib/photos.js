import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import sharp from 'sharp';
import { LIMITS } from '../../../shared/limits.js';
import { LARGE, MEDIUM, SMALL } from '../../../shared/photo.js';
import { Problem } from './errors.js';

const MB = 1024 * 1024;
// How much memory one photo may need once it's open. A tiny file can hold a gigantic picture.
const ROOM = 80 * MB;
const readable = new Set(['jpeg', 'png', 'webp', 'heif']);

// The free server has little memory, so photos are worked on one at a time.
sharp.cache(false);
sharp.concurrency(1);
let queue = Promise.resolve();
const inTurn = (job) => (queue = queue.then(job, job));

const refuse = (message) => new Problem(400, 'Check the photos.', { photos: message });

// Uploads wait their turn on disk. A few big ones at once would fill the memory.
export function photoTaker(folder) {
  const upload = multer({
    dest: folder,
    limits: { files: LIMITS.photos, fileSize: 12 * MB, fields: 20 },
  }).array('photos');

  return (req, res, next) => {
    res.once('close', () => clear(req.files));
    upload(req, res, (error) => {
      if (!error) return next();
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(refuse('Each photo has to be under 12 MB.'));
      }
      if (error.code === 'LIMIT_FILE_COUNT') return next(refuse('Five photos is the most.'));
      return next(new Problem(400, 'That form didn’t arrive properly. Try sending it again.'));
    });
  };
}

const clear = (files = []) =>
  Promise.all(files.map(({ path }) => rm(path, { force: true }))).catch(console.error);

export function createPhotos(config) {
  const store = config.cloudinary ? onCloudinary(config.cloudinary) : onDisk(config.photoDir);

  async function drop(photos) {
    const names = photos.flatMap(({ key }) => Object.values(fileNames(key)));
    const results = await Promise.allSettled(names.map((name) => store.remove(name)));
    for (const { reason } of results) if (reason) console.error(reason);
  }

  return {
    drop,

    async add(files) {
      const added = [];
      try {
        for (const { path } of files) {
          const { sizes, ...about } = await inTurn(() => prepare(path));
          const photo = { key: randomBytes(9).toString('hex'), ...about };
          added.push(photo);
          // Even when one fails the others are waited for, or they would arrive after the clean-up.
          const saved = await Promise.allSettled(
            Object.entries(fileNames(photo.key)).map(([size, name]) =>
              store.save(name, sizes[size]),
            ),
          );
          const failed = saved.find(({ reason }) => reason);
          if (failed) throw failed.reason;
        }
      } catch (error) {
        await drop(added);
        throw error;
      }
      return added;
    },

    view({ key, width, height, color }) {
      const { small, medium, large } = fileNames(key);
      return {
        key,
        small: store.url(small),
        medium: store.url(medium),
        large: store.url(large),
        width,
        height,
        color,
      };
    },
  };
}

// The middle one is a JPEG because chat apps show it in link previews.
const fileNames = (key) => ({
  small: `${key}-s.webp`,
  medium: `${key}-m.jpg`,
  large: `${key}-l.webp`,
});

// The type comes from the bytes, never from the file name. Everything is drawn again,
// which turns it upright and leaves out where and when it was taken.
async function prepare(path) {
  try {
    const { format, width: across, height: down, channels: layers, depth } = await peek(path);
    if (!readable.has(format)) throw new Error(format);
    if (across * down * layers * (depth === 'uchar' ? 1 : 2) > ROOM) {
      throw refuse('One of those is too big to open. Try a smaller copy of it.');
    }
    const { data, info } = await sharp(path, { failOn: 'error' })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize({ width: LARGE, height: LARGE, fit: 'inside', withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const drawn = () => sharp(data, { raw: { width, height, channels } });
    const { dominant } = await drawn().stats();

    return {
      width,
      height,
      color: `#${[dominant.r, dominant.g, dominant.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`,
      sizes: {
        small: await drawn()
          .resize({ ...SMALL, fit: 'cover' })
          .webp({ quality: 70 })
          .toBuffer(),
        medium: await light(drawn().resize({ width: MEDIUM, withoutEnlargement: true })),
        large: await drawn().webp({ quality: 78 }).toBuffer(),
      },
    };
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw refuse('One of those isn’t a photo we can read. Use JPG, PNG or WebP.');
  }
}

// Only reads the first few bytes, so the size doesn't matter yet.
const peek = (path) => sharp(path, { limitInputPixels: false }).metadata();

// Grass, rust and brickwork make heavy files, so a busy photo gives up some quality
// to load as fast as the rest.
async function light(image) {
  let bytes;
  for (const quality of [74, 62, 50]) {
    bytes = await image.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
    if (bytes.length <= 110 * 1024) break;
  }
  return bytes;
}

function onDisk(folder) {
  return {
    url: (name) => `/photos/${name}`,
    async save(name, bytes) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, name), bytes);
    },
    remove: (name) => rm(join(folder, name), { force: true }),
  };
}

// All three sizes are made here and uploaded as they are, so showing them
// never uses up the free transformation quota.
function onCloudinary(address) {
  const { hostname: cloud, username, password, searchParams } = new URL(address);
  cloudinary.config({
    ...Object.fromEntries(searchParams),
    cloud_name: cloud,
    api_key: username,
    api_secret: password,
    secure: true,
  });
  const idOf = (name) => `mnnit-living/${name.replace(/\.\w+$/, '')}`;
  return {
    url: (name) => `https://res.cloudinary.com/${cloud}/image/upload/mnnit-living/${name}`,
    save: (name, bytes) =>
      new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload_stream({ public_id: idOf(name) }, (error, result) =>
            error ? reject(new Error(`Cloudinary: ${error.message}`)) : resolve(result),
          )
          .end(bytes);
      }),
    // Copies on Cloudinary's delivery network go too.
    remove: (name) => cloudinary.uploader.destroy(idOf(name), { invalidate: true }),
  };
}
