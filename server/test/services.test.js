import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { missing, readConfig } from '../src/config.js';
import { createMail } from '../src/lib/mail.js';

// The two outside services, played by stand-ins: what we send is what they document.
// Cloudinary's library picks http or https when it's first loaded, so it's told before that.
process.env.CLOUDINARY_URL = 'cloudinary://key:secret@name?upload_prefix=http://127.0.0.1';
const { createPhotos } = await import('../src/lib/photos.js');
const { photo } = await import('./helpers.js');

const asked = [];
let cloud;
before(async () => {
  cloud = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('latin1');
    const field = (name) => body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1];
    asked.push({
      path: req.url,
      id: field('public_id'),
      key: field('api_key'),
      bytes: body.length,
    });
    const full = body.includes('refuse-me');
    res.writeHead(full ? 400 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(full ? { error: { message: 'Quota' } } : { result: 'ok' }));
  });
  await new Promise((resolve) => cloud.listen(0, '127.0.0.1', resolve));
});
after(() => cloud.close());

test('photos go to Cloudinary in three sizes and are removed again', async () => {
  const prefix = `http://127.0.0.1:${cloud.address().port}`;
  const photos = createPhotos({
    ...readConfig({}),
    cloudinary: `cloudinary://12345:s-ecret_@MyCloud?upload_prefix=${encodeURIComponent(prefix)}`,
  });
  const [added] = await photos.add([{ buffer: await photo(1200, 1600) }]);
  const ids = ['s', 'm', 'l'].map((size) => `mnnit-living/${added.key}-${size}`);
  assert.deepEqual(asked.map(({ id }) => id).sort(), [...ids].sort());
  for (const { path, key, bytes } of asked) {
    assert.equal(path, '/v1_1/MyCloud/image/upload');
    assert.equal(key, '12345');
    assert.ok(bytes > 500);
  }
  const { small, medium, large } = photos.view(added);
  const base = `https://res.cloudinary.com/MyCloud/image/upload/mnnit-living/${added.key}`;
  assert.deepEqual([small, medium, large], [`${base}-s.webp`, `${base}-m.jpg`, `${base}-l.webp`]);

  asked.length = 0;
  await photos.drop([added]);
  assert.deepEqual(
    asked.map(({ path }) => path),
    Array(3).fill('/v1_1/MyCloud/image/destroy'),
  );
  assert.deepEqual(asked.map(({ id }) => id).sort(), [...ids].sort());
});

test('email goes to Brevo with the sender from the settings, and a refusal is noticed', async () => {
  const mail = createMail(
    readConfig({ BREVO_API_KEY: 'key-1', MAIL_FROM: 'MNNIT Living <hello@example.org>' }),
  );
  const calls = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
  await mail.code('someone@example.com', '123456', 'signup');
  const [url, { method, headers, body }] = calls.mock.calls[0].arguments;
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(method, 'POST');
  assert.equal(headers['api-key'], 'key-1');
  const sent = JSON.parse(body);
  assert.deepEqual(sent.sender, { name: 'MNNIT Living', email: 'hello@example.org' });
  assert.deepEqual(sent.to, [{ email: 'someone@example.com' }]);
  assert.match(sent.subject, /123456/);
  assert.match(sent.textContent, /123456/);
  assert.match(sent.htmlContent, /123456/);

  calls.mock.mockImplementation(async () => new Response('{"message":"bad key"}', { status: 401 }));
  await assert.rejects(mail.code('someone@example.com', '123456', 'signup'), /401.*bad key/);
  calls.mock.restore();
});

test('an address without a name still makes a proper sender', async () => {
  const mail = createMail(readConfig({ BREVO_API_KEY: 'k', MAIL_FROM: 'hello@example.org' }));
  const calls = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
  await mail.code('someone@example.com', '123456', 'reset');
  const { sender } = JSON.parse(calls.mock.calls[0].arguments[1].body);
  assert.deepEqual(sender, { name: 'MNNIT Living', email: 'hello@example.org' });
  calls.mock.restore();
});

test('a live site says which settings it is missing, and a local one needs none', () => {
  const names = (env) => missing(readConfig(env)).map((line) => line.split(' ')[0]);
  assert.deepEqual(names({}), []);
  assert.deepEqual(names({ NODE_ENV: 'production' }), ['CLOUDINARY_URL', 'BREVO_API_KEY']);
  const live = { NODE_ENV: 'production', CLOUDINARY_URL: 'cloudinary://a:b@c', BREVO_API_KEY: 'k' };
  assert.deepEqual(names(live), ['MAIL_FROM']);
  assert.deepEqual(names({ ...live, MAIL_FROM: 'post@example.com' }), []);
});
