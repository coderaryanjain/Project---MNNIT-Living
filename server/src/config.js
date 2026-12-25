import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

const list = (text = '') =>
  text
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const GOOGLE = {
  ask: 'https://accounts.google.com/o/oauth2/v2/auth',
  tell: 'https://oauth2.googleapis.com/token',
};

// The database that `npm run dev` starts when there's no MONGODB_URI.
export const LOCAL_DATABASE = 'mongodb://127.0.0.1:27027/mnnit-living';

export function loadSettings() {
  const file = join(root, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function readConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  return {
    production,
    port: Number(env.PORT) || 3000,
    host: production ? '0.0.0.0' : '127.0.0.1',
    url: new URL(env.APP_URL || env.RENDER_EXTERNAL_URL || 'http://localhost:3000').origin,
    behindCloudflare: Boolean(env.RENDER),
    mongo: env.MONGODB_URI || '',
    cloudinary: env.CLOUDINARY_URL || '',
    brevoKey: env.BREVO_API_KEY || '',
    mailFrom: env.MAIL_FROM || '',
    feedbackEmail: env.FEEDBACK_EMAIL || '',
    admins: list(env.ADMIN_EMAILS),
    studentsOnly: env.STUDENTS_ONLY === 'true',
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, ...GOOGLE }
        : null,
    keepAwake: env.KEEP_AWAKE === 'true',
    hashRounds: 10,
    photoDir: join(root, '.data/photos'),
    uploadDir: join(root, '.data/uploads'),
    clientDir: join(root, 'client/dist'),
  };
}

// A live site starts without these, but it loses things.
export function missing(config) {
  const { production, cloudinary, brevoKey, mailFrom, feedbackEmail, admins } = config;
  if (!production) return [];
  return [
    !cloudinary && 'CLOUDINARY_URL is missing, so photos disappear when the server restarts.',
    !brevoKey && 'BREVO_API_KEY is missing, so emails are printed here instead of sent.',
    brevoKey && !mailFrom && 'MAIL_FROM is missing, so every email will be refused.',
    !feedbackEmail && 'FEEDBACK_EMAIL is missing, so nobody hears about feedback or reports.',
    !admins.length && 'ADMIN_EMAILS is missing, so nobody can act on reports.',
  ].filter(Boolean);
}
