import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { loadSettings, LOCAL_DATABASE } from '../server/src/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
loadSettings();

const isTaken = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => resolve(socket.destroy()));
    socket.once('error', () => resolve(false));
  });
for (const port of [3000, 3001]) {
  if (await isTaken(port)) {
    console.error(`Port ${port} is taken. Is the site already running in another window?`);
    process.exit(1);
  }
}

// Without MONGODB_URI the site gets its own database, which keeps its files in .data/db.
let database;
let uri = process.env.MONGODB_URI;
if (!uri) {
  mkdirSync('.data/db', { recursive: true });
  database = await MongoMemoryServer.create({
    instance: {
      port: Number(new URL(LOCAL_DATABASE).port),
      dbPath: '.data/db',
      storageEngine: 'wiredTiger',
      // The first start on an older laptop can take a while.
      launchTimeout: 60_000,
    },
  });
  uri = LOCAL_DATABASE;
}

// Started without npm in between, which would call it an error when they're stopped.
const start = (args, options) => spawn(process.execPath, args, { stdio: 'inherit', ...options });
const vite = dirname(createRequire(join(root, 'client/')).resolve('vite/package.json'));
const parts = [
  start(['--watch', '--watch-preserve-output', 'server/src/index.js'], {
    env: { ...process.env, MONGODB_URI: uri, PORT: 3001 },
  }),
  start([join(vite, 'bin/vite.js'), '--logLevel', 'warn'], { cwd: 'client' }),
];

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  for (const part of parts) part.kill();
  await database?.stop({ doCleanup: false });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const part of parts) part.on('exit', stop);
