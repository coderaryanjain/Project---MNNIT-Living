import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const schema = new Schema(
  {
    kind: { type: String, enum: ['listing', 'person', 'wanted'], required: true },
    target: { type: ObjectId, required: true, index: true },
    // Whoever is responsible for the thing that was reported.
    about: { type: ObjectId, ref: 'User', required: true, index: true },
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
