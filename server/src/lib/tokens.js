import { createHash, randomBytes, randomInt } from 'node:crypto';

export const newToken = () => randomBytes(32).toString('base64url');
export const newCode = () => String(randomInt(1_000_000)).padStart(6, '0');
export const hash = (text) => createHash('sha256').update(text).digest('hex');
