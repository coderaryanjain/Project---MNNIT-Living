import { timingSafeEqual } from 'node:crypto';
import { Code } from '../models/Code.js';
import { User } from '../models/User.js';
import { clearCookie, readCookie, setCookie } from './cookies.js';
import { Problem } from './errors.js';
import { hash, newCode, newToken } from './tokens.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const LIFE = 10 * MINUTE;
const GAP = 60 * SECOND;
const TRIES = 5;
const PER_DAY = 10;

// The cookie ties a code to the browser that asked for it. Without that, someone could
// start a sign-up with your address and their password, and wait for you to type the code.
export async function startCode(site, res, details) {
  await checkDay(details);
  const token = newToken();
  const now = Date.now();
  const record = new Code({
    ...details,
    tokenHash: hash(token),
    sentAt: now,
    expiresAt: now + LIFE,
  });
  await deliver(site, record, token);
  setCookie(res, site.config, 'pending', token, 60 * MINUTE);
  return describe(record);
}

export async function resendCode(site, req) {
  const { record, token } = await findCode(req);
  const wait = secondsLeft(record);
  if (wait > 0) {
    throw new Problem(429, `Wait ${wait} seconds, then ask again.`, null, { retryIn: wait });
  }
  await checkDay(record);
  const now = Date.now();
  Object.assign(record, {
    sends: record.sends + 1,
    tries: 0,
    sentAt: now,
    expiresAt: now + LIFE,
  });
  await deliver(site, record, token);
  return describe(record);
}

export async function findCode(req) {
  const token = readCookie(req.headers.cookie, 'pending');
  const record = token && (await Code.findOne({ tokenHash: hash(token), usedAt: null }));
  const isTheirs = !record?.user || record.user.equals(req.user?._id);
  if (!record || !isTheirs) throw new Problem(410, 'Start again to get a new code.');
  return { record, token };
}

export async function pendingCode(req) {
  try {
    return describe((await findCode(req)).record);
  } catch {
    return null;
  }
}

export async function spendCode(site, res, { record, token }, code) {
  if (record.expiresAt < Date.now()) {
    throw new Problem(410, 'That code has expired. Send a new one.');
  }
  const counted = await Code.findOneAndUpdate(
    { _id: record._id, usedAt: null, tries: { $lt: TRIES } },
    { $inc: { tries: 1 } },
    { returnDocument: 'after' },
  );
  if (!counted) throw new Problem(429, 'Too many wrong tries. Send a new code.');

  if (!sameHash(counted.codeHash, hash(`${token}:${code}`))) {
    const left = TRIES - counted.tries;
    const next = left ? `${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Send a new one.';
    throw new Problem(400, 'Check the code.', { code: `That’s not the code. ${next}` });
  }

  const spent = await Code.updateOne({ _id: record._id, usedAt: null }, { usedAt: new Date() });
  if (!spent.modifiedCount) throw new Problem(410, 'Start again to get a new code.');
  clearCookie(res, site.config, 'pending');
}

async function deliver(site, record, token) {
  const { purpose, email } = record;
  const code = newCode();
  const owner =
    purpose === 'signup'
      ? await User.findOne({ $or: [{ email }, { collegeEmail: email }] })
      : purpose === 'reset' && (await User.findOne({ email }));

  // The page never says whether an address has an account. Only its inbox does.
  const usable = purpose === 'signup' ? !owner : purpose !== 'reset' || Boolean(owner);
  record.codeHash = usable ? hash(`${token}:${code}`) : '';
  await record.save();

  if (purpose === 'reset') {
    // Not awaited, or the response time would show which addresses have accounts.
    if (usable) site.mail.code(email, code, purpose).catch(console.error);
    return;
  }
  try {
    await (usable
      ? site.mail.code(email, code, purpose)
      : site.mail.alreadyJoined(email, owner.email));
  } catch (error) {
    console.error(error);
    throw new Problem(502, 'We couldn’t send the email. Try again in a minute.');
  }
}

async function checkDay({ email, purpose }) {
  const [day] = await Code.aggregate([
    { $match: { email, purpose, createdAt: { $gt: new Date(Date.now() - DAY) } } },
    { $group: { _id: null, sends: { $sum: '$sends' } } },
  ]);
  if (day?.sends >= PER_DAY) {
    throw new Problem(429, 'That’s a lot of codes for one day. Try again tomorrow.');
  }
}

const secondsLeft = ({ sentAt }) => Math.max(0, Math.ceil((sentAt - Date.now() + GAP) / SECOND));

const describe = (record) => ({
  purpose: record.purpose,
  email: record.email,
  resendIn: secondsLeft(record),
});

const sameHash = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
