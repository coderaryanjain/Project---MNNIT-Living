import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: String,
    // Kept apart from the sign-in address: college addresses stop working after graduation.
    collegeEmail: String,
    // When they got the badge. Accounts from before this was kept don't have it.
    verifiedAt: Date,
    // The college address again, once they've said that Google may open the account with it.
    googleEmail: String,
    course: { type: String, default: '' },
    year: { type: Number, default: null },
    spot: { type: String, default: '' },
    // A plain day such as "2027-05-12", by the calendar in India.
    leavingOn: { type: String, default: null },
    emailAlerts: { type: Boolean, default: true },
    // The last email about something they want. There's one a day at most.
    wantedMailAt: { type: Date, default: null },
    blocked: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], index: true },
    suspended: { type: Boolean, default: false },
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index(
  { collegeEmail: 1 },
  { unique: true, partialFilterExpression: { collegeEmail: { $type: 'string' } } },
);

export const User = model('User', schema);
