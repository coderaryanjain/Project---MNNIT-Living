import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const schema = new Schema(
  {
    kind: {
      type: String,
      enum: ['listing', 'person', 'wanted', 'review', 'photo'],
      required: true,
    },
    target: { type: ObjectId, required: true, index: true },
    // Whoever is responsible for the thing that was reported. A review can outlive its author.
    about: { type: ObjectId, ref: 'User', default: null, index: true },
    title: { type: String, required: true },
    reporter: { type: ObjectId, ref: 'User', default: null },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
  },
  { timestamps: true },
);

schema.index({ status: 1, createdAt: 1 });

export const Report = model('Report', schema);
