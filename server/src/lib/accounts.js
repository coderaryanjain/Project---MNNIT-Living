import { isCollegeEmail } from '../../../shared/limits.js';
import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { readCookie } from './cookies.js';
import { hash } from './tokens.js';

// Whose address it is. Two accounts can share one, as a sign-in address here and a college address
// there. Then it belongs to the one that signs in with it.
export const ownerOf = async (email) =>
  (await User.findOne({ email })) ?? User.findOne({ collegeEmail: email });

// Google always opens an account with its sign-in address. With the college address it takes more:
// anyone who was at someone's open session for a minute could have added theirs.
export const opensWith = ({ email, googleEmail }, address) =>
  address === email || address === googleEmail;

// Everyone who comes back from Google in one browser, by the cookie they set out with.
export const tripsOf = (req) => ({
  browser: hash(readCookie(req.headers.cookie, 'trip')),
  expiresAt: { $gt: new Date() },
});

// They came back from Google with the college address on this account and then signed in to it with
// the password. That's enough to know that both are theirs.
export async function letGoogleIn(req, { _id, collegeEmail }) {
  const mine = { ...tripsOf(req), account: _id, email: collegeEmail };
  if (!(await Trip.findOneAndDelete(mine))) return false;
  await User.updateOne({ _id, collegeEmail }, { googleEmail: collegeEmail });
  return true;
}

export const badge = (collegeEmail) => ({ collegeEmail, verifiedAt: new Date() });
export const ALREADY = 'You’re a verified student already.';

export const addAccount = ({ email, ...details }) =>
  User.create({ ...details, email, ...(isCollegeEmail(email) && badge(email)) });
