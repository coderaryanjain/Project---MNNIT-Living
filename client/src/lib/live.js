import { cache } from './cache.js';
import {
  addMessage,
  changeConversation,
  clearUnread,
  losePhotos,
  restoreOutbox,
  setUnread,
} from './chats.js';
import { createStore, useStore } from './store.js';

const connected = createStore(true);
const typing = createStore({});
let socket = null;

export const useConnected = () => useStore(connected);
export const useTyping = (chat) => Boolean(useStore(typing)[chat]);

let begin = () => {};
export const connectNow = () => begin();

let told = 0;

// Called on every key. Tells the other person at most once every second and a half.
export function tellTyping(chat) {
  if (Date.now() - told < 1500) return;
  told = Date.now();
  socket?.volatile.emit('typing', { id: chat });
}

const refresh = (...keys) => {
  for (const key of keys) cache.invalidateQueries({ queryKey: [key] });
};

function setTyping(chat, timer) {
  const { [chat]: before, ...rest } = typing.get();
  clearTimeout(before);
  typing.set(timer ? { ...rest, [chat]: timer } : rest);
}

// Keeps this tab up to date for as long as someone is signed in. Returns a way to stop.
export function goLive(me) {
  let wanted = true;
  let slow;
  let retry;
  restoreOutbox();

  // Short drops are normal on phones and not worth mentioning. Counted from the first sign of
  // trouble, or every failed try to reconnect would put the notice off again.
  const lost = () => {
    slow ??= setTimeout(() => connected.set(false), 1500);
  };
  const found = () => {
    clearTimeout(slow);
    slow = undefined;
    connected.set(true);
  };

  async function start() {
    const { io } = await import('socket.io-client');
    if (!wanted || socket) return;
    socket = io();

    socket.on('connect', () => {
      found();
      // Anything may have happened while we were away.
      refresh('me', 'chats', 'chat');
    });
    socket.on('disconnect', (reason) => {
      lost();
      if (reason !== 'io server disconnect') return;
      // Either the session has ended, or the server is restarting and will be back.
      refresh('me');
      setTimeout(() => wanted && socket.connect(), 1000);
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'signed out') refresh('me');
      else lost();
    });

    socket.on('message', ({ conversation, message, unread }) => {
      addMessage(conversation, message, me);
      setUnread(unread);
      if (message.from !== me) setTyping(conversation, null);
      refresh('chats');
    });
    socket.on('read', ({ id, seenAt }) => changeConversation(id, { seenAt }));
    socket.on('cleared', ({ id, unread }) => {
      clearUnread(id);
      setUnread(unread);
      refresh('chats');
    });
    socket.on('typing', ({ id }) => {
      setTyping(
        id,
        setTimeout(() => setTyping(id, null), 4000),
      );
    });
    socket.on('changed', ({ id, gone }) => {
      if (gone) losePhotos(id, gone);
      refresh('chats', 'chat', 'listing');
    });
  }

  const now = () => {
    clearTimeout(retry);
    if (socket?.connected) return found();
    // Asking it to connect does nothing while it's waiting for its next try, so it starts afresh.
    if (socket) return socket.disconnect().connect();
    // The script that does all this may not have loaded either.
    return start().catch(failed);
  };
  const failed = () => {
    lost();
    retry = setTimeout(now, 5000);
  };
  begin = now;
  now();
  // The library itself says nothing when the signal goes while it's still connecting.
  window.addEventListener('offline', lost);
  window.addEventListener('online', now);
  return () => {
    wanted = false;
    begin = () => {};
    window.removeEventListener('offline', lost);
    window.removeEventListener('online', now);
    clearTimeout(slow);
    clearTimeout(retry);
    socket?.disconnect();
    socket = null;
  };
}
