import { Schema, model } from 'mongoose';

const DAY = 24 * 60 * 60;

const schema = new Schema({
  purpose: {
    type: String,
    enum: ['signup', 'reset', 'college', 'email', 'delete', 'google'],
    required: true,
  },
  email: { type: String, required: true, index: true },
  // The network it was asked from, hashed.
  from: String,
  tokenHash: { type: String, required: true, unique: true },
  codeHash: { type: String, default: '' },
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  name: String,
  passwordHash: String,
  tries: { type: Number, default: 0 },
  sends: { type: Number, default: 1 },
  sentAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: DAY } },
});

export const Code = model('Code', schema);
