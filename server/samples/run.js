import { loadSettings, LOCAL_DATABASE, readConfig } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { createPhotos } from '../src/lib/photos.js';
import { addSamples, removeSamples } from './index.js';

const jobs = {
  add: [addSamples, 'Added'],
  remove: [removeSamples, 'Removed'],
};

function stop(message) {
  console.error(message);
  process.exit(1);
}

const [job, done] = jobs[process.argv[2]] ?? stop('Use: npm run samples:add or samples:remove');
loadSettings();
const config = readConfig();
if (config.mongo && !config.cloudinary && !/127\.0\.0\.1|localhost/.test(config.mongo)) {
  stop('Set CLOUDINARY_URL as well, or the photos would only be on this computer.');
}

try {
  await connect(config.mongo || LOCAL_DATABASE);
} catch (error) {
  stop(
    config.mongo
      ? `Can't reach the database: ${error.message}`
      : 'No database is running here. Start the site with "npm run dev" first.',
  );
}
const { listings, wanted } = await job(createPhotos(config));
console.log(`${done} ${listings} sample listings and ${wanted} wanted posts.`);
await disconnect();
