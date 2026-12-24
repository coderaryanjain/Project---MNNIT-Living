import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

const HOUR = 60;

// A whole hostel can share one IP address, so limits by address are loose.
// The strict ones are per account.
export function createLimits(config) {
  const address = (req) =>
    ipKeyGenerator((config.behindCloudflare && req.get('cf-connecting-ip')) || req.ip);
  const person = (req) => (req.user ? String(req.user._id) : address(req));
  const account = (req) =>
    typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : address(req);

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
    address: limit(600, HOUR, address, 'Too many tries from this network. Wait a few minutes.'),
    guesses: limit(
      10,
      15,
      account,
      'Too many wrong passwords. Wait 15 minutes or reset your password.',
      { skipSuccessfulRequests: true },
    ),
    posts: limit(100, HOUR, person, 'That’s a lot of posting. Take a break for an hour.'),
    messages: limit(60, 1, person, 'You’re sending messages very fast. Wait a minute.'),
    reports: limit(30, HOUR, person, 'That’s a lot of reports. Try again in an hour.'),
    feedback: limit(30, HOUR, person, 'That’s a lot of feedback. Try again in an hour.'),
    secrets: limit(20, HOUR, person, 'Too many tries. Wait an hour.', {
      skipSuccessfulRequests: true,
    }),
  };
}
