import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    listing: { type: Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    // What it cost on the day it was saved.
    price: Number,
  },
  { timestamps: true },
);

schema.index({ user: 1, listing: 1 }, { unique: true });

export const Save = model('Save', schema);
