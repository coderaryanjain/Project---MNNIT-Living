import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const schema = new Schema(
  {
    listing: { type: ObjectId, required: true, index: true },
    conversation: { type: ObjectId, required: true },
    // Empty once that account has been deleted.
    from: { type: ObjectId, ref: 'User', default: null, index: true },
    about: { type: ObjectId, ref: 'User', required: true, index: true },
    good: { type: Boolean, required: true },
    text: { type: String, default: '' },
    // Taken down by an admin. It stays here so it can't simply be written again.
    removed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index(
  { conversation: 1, from: 1 },
  { unique: true, partialFilterExpression: { from: { $type: 'objectId' } } },
);

export const Review = model('Review', schema);
