import { randomUUID } from 'node:crypto';
import { sendMessage } from './chats.js';
import { Problem } from './errors.js';

// A line in the chat about something that happened. It reads after "You" and after a name.
export const leaveNote = (site, chat, from, note) =>
  sendMessage(site, chat, from, { kind: 'note', clientId: randomUUID(), ...note });

// The same, for when it doesn't matter that one of them has blocked the other since.
export async function tryNote(site, chat, from, note) {
  try {
    await leaveNote(site, chat, from, note);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
  }
}
