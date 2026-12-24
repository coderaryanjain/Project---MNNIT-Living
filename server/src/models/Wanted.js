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
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ createdAt: -1 });

export const Wanted = model('Wanted', schema);
