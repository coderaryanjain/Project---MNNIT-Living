import mongoose from 'mongoose';

export async function connect(uri, patience = 8000) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: patience });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export const disconnect = () => mongoose.disconnect();
