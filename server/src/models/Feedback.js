import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User' },
    email: String,
    message: { type: String, required: true },
  },
  { timestamps: true },
);

export const Feedback = model('Feedback', schema);
