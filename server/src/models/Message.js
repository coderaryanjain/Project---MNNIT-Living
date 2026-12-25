import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const photo = new Schema(
  { key: String, width: Number, height: Number, color: String },
  { _id: false },
);

const schema = new Schema(
  {
    conversation: { type: ObjectId, ref: 'Conversation', required: true },
    from: { type: ObjectId, ref: 'User', required: true },
    // A note is something that happened, such as an offer being accepted.
    kind: { type: String, enum: ['text', 'offer', 'note', 'photo'], default: 'text' },
    text: {
      type: String,
      default: '',
      required() {
        return this.kind !== 'photo';
      },
    },
    // Gone once an admin has taken it down or its sender has left the site.
    photo,
    offer: {
      amount: Number,
      status: { type: String, enum: ['open', 'accepted', 'declined', 'replaced'] },
      answeredAt: Date,
    },
    // Made up by the sender's browser, so sending again after a lost connection is harmless.
    clientId: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ conversation: 1, _id: -1 });
schema.index({ conversation: 1, from: 1, clientId: 1 }, { unique: true });

export const Message = model('Message', schema);
