import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    person: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    max: { type: Number, default: null },
    note: { type: String, default: '' },
    category: { type: String, default: '' },
    spot: { type: String, default: '' },
    hidden: { type: Boolean, default: false },
    // Set while the person is suspended.
    paused: { type: Boolean, default: false },
    // Sent by the form, so a double tap doesn't post the same thing twice.
    postKey: String,
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ createdAt: -1, _id: -1 });
schema.index(
  { person: 1, postKey: 1 },
  { unique: true, partialFilterExpression: { postKey: { $type: 'string' } } },
);

export const Wanted = model('Wanted', schema);
