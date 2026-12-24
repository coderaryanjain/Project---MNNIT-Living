import { EventEmitter } from 'node:events';
import { Schema, model } from 'mongoose';
import { freshUntil } from '../lib/dates.js';
import { searchText } from '../lib/search.js';

// Who it's reserved for, and at what price. Only those two people ever see this.
const deal = new Schema(
  { buyer: { type: Schema.Types.ObjectId, ref: 'User' }, price: Number },
  { _id: false },
);

const schema = new Schema(
  {
    seller: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    price: { type: Number, required: true },
    category: { type: String, required: true },
    condition: { type: String, required: true },
    description: { type: String, default: '' },
    spot: { type: String, required: true },
    photos: [{ _id: false, key: String, width: Number, height: Number, color: String }],
    status: { type: String, enum: ['available', 'reserved', 'sold'], default: 'available' },
    deal,
    // When it was sold, and what was paid as far as the site knows. Older sales don't have either.
    soldAt: Date,
    soldFor: Number,
    freshUntil: {
      type: Date,
      default() {
        return freshUntil(this);
      },
    },
    hidden: { type: Boolean, default: false },
    // Set while the seller is suspended.
    paused: { type: Boolean, default: false },
    search: String,
    // Sent by the form, so a double tap doesn't post the same thing twice.
    postKey: String,
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index(
  { seller: 1, postKey: 1 },
  { unique: true, partialFilterExpression: { postKey: { $type: 'string' } } },
);

schema.pre('save', function () {
  this.search = searchText(this);
});

// For whoever keeps something about them in memory. It says so whichever way one was changed.
const changes = new EventEmitter();
export const whenListingsChange = (listener) => changes.on('change', listener);
for (const how of [
  'save',
  'insertMany',
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'deleteOne',
  'deleteMany',
]) {
  schema.post(how, () => changes.emit('change'));
}

export const Listing = model('Listing', schema);
