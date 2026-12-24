import { createSite } from './app.js';
import { loadSettings, missing, readConfig } from './config.js';
import { connect, disconnect } from './db.js';
import { stayAwake } from './lib/awake.js';

loadSettings();
const config = readConfig();
if (!config.mongo) {
  console.error('MONGODB_URI is missing. For a local site with its own database, use: npm run dev');
  process.exit(1);
}

await connect(config.mongo);
const site = createSite(config);
await site.listen();
console.log(`MNNIT Living is up at ${config.url}`);
for (const warning of missing(config)) console.warn(warning);
const sleep = stayAwake(config);

async function stop() {
  // A phone that has gone silent can hold its connection open for a long time.
  setTimeout(() => process.exit(0), 15_000).unref();
  sleep();
  await site.close();
  await disconnect();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
