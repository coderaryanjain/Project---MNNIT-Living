import { Schema, model } from 'mongoose';

const DAY = 24 * 60 * 60;

// Something people looked for that nobody had, and how often on that day. Never who it was.
const schema = new Schema(
  {
    // By the calendar in India, such as "2027-05-12".
    day: { type: String, required: true },
    words: { type: String, required: true },
    count: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now, expires: 90 * DAY },
  },
  { versionKey: false },
);

schema.index({ day: 1, words: 1 }, { unique: true });

export const Miss = model('Miss', schema);
