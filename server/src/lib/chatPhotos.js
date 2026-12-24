import { Message } from '../models/Message.js';
import { other, refuseIfClosed, roleOf, sendMessage, tellBoth } from './chats.js';
import { refuseIfGone } from './cleanup.js';
import { notFound, Problem } from './errors.js';

const otherIn = (chat, reader) => chat[other[roleOf(chat, reader)]];

// Nobody gets pictures from someone they never answered. Anything the other one did in the chat
// counts as an answer, accepting an offer included.
export const canSendPhotos = async (chat, sender) =>
  Boolean(await Message.exists({ conversation: chat._id, from: otherIn(chat, sender) }));

export async function refusePhotos(chat, sender) {
  const { name } = await refuseIfClosed(sender, otherIn(chat, sender));
  if (await canSendPhotos(chat, sender)) return;
  throw new Problem(403, `You can send photos once ${name.split(' ')[0]} has written back.`);
}

export async function sendPhoto(site, chat, sender, file, { text, clientId }) {
  // A second try after a lost answer. There's no need to work on the picture again.
  const before = await Message.findOne({ conversation: chat._id, from: sender._id, clientId });
  const photo = before ? before.photo : (await site.photos.add([file], 'chat'))[0];
  let message;
  try {
    message = await sendMessage(site, chat, sender, {
      kind: 'photo',
      text,
      photo,
      clientId,
      says: `${sender.name} sent you a photo about ${chat.title}${text ? `: “${text}”` : '.'}`,
    });
  } finally {
    // It failed, or the same one sent at the same moment got in first.
    if (!before && message?.photo?.key !== photo.key) await site.photos.drop([photo], 'chat');
  }
  await refuseIfGone(sender, () => removePhoto(site, message));
  return message;
}

export async function findPhoto(where) {
  const message = await Message.findOne({ ...where, photo: { $exists: true } });
  if (!message) throw notFound('photo');
  return message;
}

// The line in the chat stays, and says that there was one.
export async function removePhoto(site, message) {
  await site.photos.drop([message.photo], 'chat');
  await Message.updateOne({ _id: message._id }, { $unset: { photo: 1 } });
  await tellBoth(site, message.conversation);
}
