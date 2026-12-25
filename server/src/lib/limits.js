import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { safeNext } from '../../../shared/next.js';

const HOUR = 60;

// A whole hostel can share one IP address, so limits by address are loose and short.
// The strict ones are per person.
export const addressOf = (config, req) =>
  ipKeyGenerator((config.behindCloudflare && req.get('cf-connecting-ip')) || req.ip);

export function createLimits(config) {
  const address = (req) => addressOf(config, req);
  const person = (req) => (req.user ? String(req.user._id) : address(req));
  const account = (req) =>
    typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : address(req);
  const failures = { skipSuccessfulRequests: true };
  const guessed = 'Too many wrong passwords. Wait a while or reset your password.';
  const tooMany = 'Too many tries. Wait an hour.';

  const limit = (count, minutes, keyGenerator, message, more) =>
    rateLimit({
      limit: count,
      windowMs: minutes * 60_000,
      keyGenerator,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res) => res.status(429).json({ error: message }),
      ...more,
    });

  return {
    address: limit(120, 1, address, 'Too many tries from this network. Wait a minute.', failures),
    // The first is for whoever is guessing. The second is for guesses from many places at once,
    // and high enough that one place alone can't use it to lock someone out.
    guesses: [
      limit(10, 15, (req) => `${account(req)} ${address(req)}`, guessed, failures),
      limit(50, HOUR, account, guessed, failures),
    ],
    codes: [
      limit(10, HOUR, person, 'That’s a lot of codes. Try again in an hour.', {
        skip: (req) => !req.user,
      }),
      limit(120, 5, address, 'That’s a lot of codes for one network. Wait five minutes.', {
        skip: (req) => Boolean(req.user),
      }),
    ],
    // Pressed on the way to Google, so the answer is a page and not a message.
    trips: limit(120, 5, address, '', {
      handler: (req, res) => {
        const next = safeNext(req.query.next);
        const query = { google: 'busy', ...(next !== '/' && { next }) };
        res.redirect(`/signin?${new URLSearchParams(query)}`);
      },
    }),
    searches: limit(120, 1, address, 'Too many searches from this network. Wait a minute.'),
    posts: limit(100, HOUR, person, 'That’s a lot of posting. Take a break for an hour.'),
    changes: limit(100, HOUR, person, 'That’s a lot of changes. Take a break for an hour.'),
    messages: limit(60, 1, person, 'You’re sending messages very fast. Wait a minute.'),
    // Comes right before the work on a picture, and what it was for doesn't matter. One that is
    // sent again after a lost answer needs no work.
    pictures: limit(30, HOUR, person, 'That’s a lot of photos. Try again in an hour.', {
      skip: (req) => Boolean(req.before),
    }),
    reports: limit(10, HOUR, person, 'That’s a lot of reports. Try again in an hour.'),
    feedback: limit(10, HOUR, person, 'That’s a lot of feedback. Try again in an hour.'),
    secrets: limit(20, HOUR, person, tooMany, failures),
    // Each one that works sends an email.
    switches: limit(10, HOUR, person, tooMany),
  };
}
