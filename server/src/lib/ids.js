import { isObjectIdOrHexString } from 'mongoose';
import { notFound } from './errors.js';

// For router.param: anything that can't be an id is simply not found.
export const checkId = (what) => (req, res, next, id) =>
  isObjectIdOrHexString(id) ? next() : next(notFound(what));
