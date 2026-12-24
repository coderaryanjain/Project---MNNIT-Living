import { MongoBinary } from 'mongodb-memory-server-core';

// Downloads the database the tests use, if this computer doesn't have it yet. Many test files start
// at the same moment, and fetching it themselves they'd get in each other's way.
await MongoBinary.getPath();
