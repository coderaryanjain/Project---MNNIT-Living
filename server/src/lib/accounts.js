import { isCollegeEmail } from '../../../shared/limits.js';
import { User } from '../models/User.js';
import { readCookie } from './cookies.js';
import { hash } from './tokens.js';

// Whose address it is. Two accounts can share one, as a sign-in address here and a college address
// there. Then it belongs to the one that signs in with it.
export const ownerOf = async (email) =>
  (await User.findOne({ email })) ?? User.findOne({ collegeEmail: email });

// Google always opens an account with its sign-in address. With the college address only if they've
// turned that on, because anyone at someone's open session for a minute could have added theirs.
export const opensWith = ({ email, googleEmail }, address) =>
  address === email || address === googleEmail;

// Everyone who comes back from Google in one browser, by the cookie they set out with.
export const tripsOf = (req) => ({
  browser: hash(readCookie(req.headers.cookie, 'trip')),
  expiresAt: { $gt: new Date() },
});

export const badge = (collegeEmail) => ({ collegeEmail, verifiedAt: new Date() });
export const ALREADY = 'You’re a verified student already.';

export const addAccount = ({ email, ...details }) =>
  User.create({ ...details, email, ...(isCollegeEmail(email) && badge(email)) });
