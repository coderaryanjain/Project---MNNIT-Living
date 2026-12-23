import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
if (existsSync('.env')) process.loadEnvFile('.env');

// Without MONGODB_URI the site gets its own database, which keeps its files in .data/db.
let database;
let uri = process.env.MONGODB_URI;
if (!uri) {
  mkdirSync('.data/db', { recursive: true });
  database = await MongoMemoryServer.create({
    instance: { port: 27027, dbPath: '.data/db', storageEngine: 'wiredTiger' },
  });
  uri = 'mongodb://127.0.0.1:27027/mnnit-living';
}

const env = { ...process.env, MONGODB_URI: uri };
const parts = [
  spawn(process.execPath, ['--watch', '--watch-preserve-output', 'server/src/index.js'], {
    env: { ...env, PORT: 3001 },
    stdio: 'inherit',
  }),
  spawn('npm', ['run', 'dev', '--workspace', 'client'], {
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }),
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
