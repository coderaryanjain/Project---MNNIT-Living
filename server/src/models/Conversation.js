import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;
const each = (field) => ({ buyer: field, seller: field });

const schema = new Schema(
  {
    listing: { type: ObjectId, ref: 'Listing', required: true },
    // Kept here so the chat still makes sense if the listing is deleted.
    title: { type: String, required: true },
    buyer: { type: ObjectId, ref: 'User', required: true, index: true },
    seller: { type: ObjectId, ref: 'User', required: true, index: true },
    last: { kind: String, text: String, from: ObjectId, at: Date },
    // The newest offer. Older ones can't be accepted, whatever their status says.
    openOffer: { type: ObjectId, default: null },
    // Set when the seller says this buyer got it. Then both are asked how it went.
    soldAt: { type: Date, default: null },
    // Set with the first review. After that the sale can't be taken back.
    settled: { type: Boolean, default: false },
    // The last few messages this chat has taken in, so that none counts twice.
    counted: [ObjectId],
    unread: each({ type: Number, default: 0 }),
    readAt: each({ type: Date, default: null }),
    // Whether they've already had an email about this chat since they last read it.
    alerted: each({ type: Boolean, default: false }),
  },
  { timestamps: true },
);

schema.index({ listing: 1, buyer: 1 }, { unique: true });

export const Conversation = model('Conversation', schema);
