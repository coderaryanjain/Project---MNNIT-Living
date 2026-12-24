import { Schema, model } from 'mongoose';

// Someone on the way to Google and back. Once Google has said who they are, a new person stays one
// of these until they've told us what to call them.
const schema = new Schema({
  // The browser that set out, hashed. Nobody else can finish the trip.
  browser: { type: String, required: true, index: true },
  state: { type: String, index: true },
  nonce: String,
  next: String,
  email: { type: String, default: null },
  name: String,
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export const Trip = model('Trip', schema);
