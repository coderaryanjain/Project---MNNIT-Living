import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const schema = new Schema(
  {
    conversation: { type: ObjectId, ref: 'Conversation', required: true },
    from: { type: ObjectId, ref: 'User', required: true },
    text: { type: String, required: true },
    // Made up by the sender's browser, so sending again after a lost connection is harmless.
    clientId: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ conversation: 1, _id: -1 });
schema.index({ conversation: 1, from: 1, clientId: 1 }, { unique: true });

export const Message = model('Message', schema);
