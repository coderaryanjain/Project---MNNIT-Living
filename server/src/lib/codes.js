import { timingSafeEqual } from 'node:crypto';
import { Code } from '../models/Code.js';
import { User } from '../models/User.js';
import { ownerOf } from './accounts.js';
import { clearCookie, readCookie, setCookie } from './cookies.js';
import { Problem } from './errors.js';
import { addressOf } from './limits.js';
import { hash, newCode, newToken } from './tokens.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const LIFE = 10 * MINUTE;
const GAP = 60 * SECOND;
const TRIES = 5;
// How many codes one inbox gets. From a single network it's fewer, so that whoever tries to fill
// it up doesn't also keep its owner from getting one.
const PER_HOUR = { network: 5, everywhere: 20 };
const PER_DAY = { network: 10, everywhere: 40 };

// The cookie ties a code to the browser that asked for it. Without that, someone could
// start a sign-up with your address and their password, and wait for you to type the code.
export async function startCode(site, req, res, details) {
  const token = newToken();
  const now = Date.now();
  const record = await Code.create({
    ...details,
    from: hash(addressOf(site.config, req)),
    tokenHash: hash(token),
    sentAt: now,
    expiresAt: now + LIFE,
  });
  // Counted afterwards, so that many at the same moment can't all slip through.
  try {
    await checkFlood(record);
  } catch (error) {
    await record.deleteOne();
    throw error;
  }
  await deliver(site, record, token);
  setCookie(res, site.config, 'pending', token, HOUR);
  return describe(record);
}

export async function resendCode(site, req) {
  const { record, token } = await findCode(req);
  const wait = secondsLeft(record);
  if (wait > 0) throw tooSoon(wait);
  await checkFlood(record, 1);
  const now = Date.now();
  // Of several taps at the same moment, only one gets to send.
  const claimed = await Code.findOneAndUpdate(
    { _id: record._id, usedAt: null, sends: record.sends },
    { $inc: { sends: 1 }, tries: 0, sentAt: now, expiresAt: now + LIFE },
    { returnDocument: 'after' },
  );
  if (!claimed) throw tooSoon(GAP / SECOND);
  await deliver(site, claimed, token);
  return describe(claimed);
}

const tooSoon = (seconds) =>
  new Problem(429, `Wait ${seconds} seconds, then ask again.`, null, { retryIn: seconds });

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
      ? await ownerOf(email)
      : purpose === 'reset' && (await User.findOne({ email }));

  // The page never says whether an address has an account. Only its inbox does.
  const usable = purpose === 'signup' ? !owner : purpose !== 'reset' || Boolean(owner);
  record.codeHash = usable ? hash(`${token}:${code}`) : '';
  await record.save();

  const lost = async (error) => {
    console.error(error);
    // It never arrived, so it doesn't count.
    await Code.updateOne({ _id: record._id }, { $inc: { sends: -1 } });
  };
  if (purpose === 'reset') {
    // Not awaited, or the response time would show which addresses have accounts.
    if (usable) site.afterwards(site.mail.code(email, code, purpose).catch(lost));
    return;
  }
  try {
    await (usable
      ? site.mail.code(email, code, purpose)
      : site.mail.alreadyJoined(email, owner.email === email ? email : hint(owner.email)));
  } catch (error) {
    await lost(error);
    throw new Problem(502, 'We couldn’t send the email. Try again in a minute.');
  }
}

// Enough to remind its owner of which address it is, and too little for anyone else.
const hint = (address) =>
  address.replace(/^(.)(?:.*(.))?@/, (_, first, last = '') => `${first}…${last}@`);

async function checkFlood({ email, purpose, from }, coming = 0) {
  const sent = await Code.find({ email, purpose });
  const tooMany = (span, most) => {
    const recent = sent.filter(({ sentAt }) => sentAt > Date.now() - span);
    const count = (codes) => codes.reduce((sum, { sends }) => sum + sends, coming);
    const fromHere = recent.filter((code) => code.from === from);
    return count(fromHere) > most.network || count(recent) > most.everywhere;
  };
  if (tooMany(HOUR, PER_HOUR)) {
    throw new Problem(429, 'That’s a lot of codes for one address. Try again in an hour.');
  }
  if (tooMany(DAY, PER_DAY)) {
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
