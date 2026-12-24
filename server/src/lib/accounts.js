import { isCollegeEmail } from '../../../shared/limits.js';
import { User } from '../models/User.js';

// Whose address it is. Two accounts can share one, as a sign-in address here and a college address
// there. Then it belongs to the one that signs in with it.
export const ownerOf = async (email) =>
  (await User.findOne({ email })) ?? User.findOne({ collegeEmail: email });

export const badge = (collegeEmail) => ({ collegeEmail, verifiedAt: new Date() });

export const addAccount = ({ email, ...details }) =>
  User.create({ ...details, email, ...(isCollegeEmail(email) && badge(email)) });
