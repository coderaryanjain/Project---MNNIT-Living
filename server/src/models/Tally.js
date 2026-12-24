import { Schema, model } from 'mongoose';

// What's left of things that were deleted: how many there were of them, from which day, and what
// was paid. Nothing about whose they were.
const schema = new Schema({
  // By the calendar in India, such as "2027-05-12".
  day: { type: String, required: true },
  name: { type: String, required: true },
  count: { type: Number, default: 0 },
  rupees: { type: Number, default: 0 },
});

schema.index({ day: 1, name: 1 }, { unique: true });

export const Tally = model('Tally', schema);
