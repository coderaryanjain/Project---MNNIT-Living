import { Schema, model } from 'mongoose';

// How many alerts were emailed on a day. The free server forgets everything when it sleeps.
const schema = new Schema({
  day: { type: String, required: true },
  // Whose messages or listings they were about. Empty for everyone's together.
  by: { type: String, default: '' },
  alerts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 3 * 24 * 60 * 60 } },
});

schema.index({ day: 1, by: 1 }, { unique: true });

export const Day = model('Day', schema);
