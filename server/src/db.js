import mongoose from 'mongoose';

export async function connect(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000 });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export const disconnect = () => mongoose.disconnect();
