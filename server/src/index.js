import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSite } from './app.js';
import { readConfig } from './config.js';
import { connect, disconnect } from './db.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = readConfig();
if (!config.mongo) {
  console.error('MONGODB_URI is missing. For a local site with its own database, use: npm run dev');
  process.exit(1);
}

await connect(config.mongo);
const site = createSite(config);
await site.listen();
console.log(`MNNIT Living is up on port ${config.port}`);

async function stop() {
  await site.close();
  await disconnect();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
