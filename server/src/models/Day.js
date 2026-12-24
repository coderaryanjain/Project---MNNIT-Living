import { Schema, model } from 'mongoose';

// How many alerts were emailed on a day. The free server forgets everything when it sleeps.
const schema = new Schema({
  day: { type: String, required: true, unique: true },
  alerts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 3 * 24 * 60 * 60 } },
});

export const Day = model('Day', schema);
