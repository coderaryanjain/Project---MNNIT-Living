import { useQuery } from '@tanstack/react-query';
import { api, post } from './api.js';
import { askAgain, cache } from './cache.js';
import { keepDraft, readDraft } from './draft.js';
import { dropSending, keepSending, loadSending, sweepSending } from './formDrafts.js';
import { createStore, useStore } from './store.js';

export const useChats = () =>
  useQuery({ queryKey: ['chats'], queryFn: () => api('/conversations') });

export const useChat = (id) =>
  useQuery({
    queryKey: ['chat', id],
    queryFn: async () => {
      const fresh = await api(`/conversations/${id}`);
      return merge(cache.getQueryData(['chat', id]), fresh);
    },
  });

// A reload brings the latest page only. Keep the older pages already on screen, and anything
// that arrived live while the reload was on its way. Ids sort by time.
function merge(now, fresh) {
  const [first] = fresh.messages;
  const newest = now?.messages.at(-1);
  if (!first || !newest || newest.id < first.id) return fresh;
  const last = fresh.messages.at(-1);
  const older = now.messages.filter((message) => message.id < first.id);
  const newer = now.messages.filter((message) => message.id > last.id);
  return {
    ...fresh,
    messages: [...older, ...fresh.messages, ...newer],
    earlier: older.length ? now.earlier : fresh.earlier,
  };
}

export async function loadEarlier(id) {
  const { messages } = cache.getQueryData(['chat', id]);
  const page = await api(`/conversations/${id}/messages?before=${messages[0].id}`);
  cache.setQueryData(['chat', id], (now) => ({
    ...now,
    messages: [...page.messages, ...now.messages],
    earlier: page.earlier,
  }));
}

export const changeConversation = (id, change) =>
  cache.setQueryData(
    ['chat', id],
    (now) => now && { ...now, conversation: { ...now.conversation, ...change } },
  );

// These photos have been taken down. Loading the chat again only brings its last page, and they may
// be further up.
export const losePhotos = (id, gone) =>
  cache.setQueryData(['chat', id], (now) => {
    const lose = (message) => (gone.includes(message.id) ? { ...message, photo: null } : message);
    return now && { ...now, messages: now.messages.map(lose) };
  });

// Adds a message once, whether our own request or the live connection brought it first.
export function addMessage(id, message, me) {
  const key = ['chat', id];
  // Just being opened, and what's on its way may be from before this.
  if (!cache.getQueryData(key)) return askAgain(...key);
  return cache.setQueryData(key, (now) => {
    if (now.messages.some((other) => other.id === message.id)) return now;
    const { conversation, messages } = now;
    const unread = message.from === me ? 0 : conversation.unread + 1;
    return { ...now, messages: [...messages, message], conversation: { ...conversation, unread } };
  });
}

export const setUnread = (unread) => cache.setQueryData(['me'], (me) => me && { ...me, unread });

export function clearUnread(id) {
  changeConversation(id, { unread: 0 });
  cache.setQueryData(
    ['chats'],
    (now) =>
      now && {
        ...now,
        items: now.items.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)),
      },
  );
}

export async function markRead(id) {
  const { unread } = await post(`/conversations/${id}/read`);
  clearUnread(id);
  setUnread(unread);
  // A list that was already on its way may have been put together before this.
  cache.invalidateQueries({ queryKey: ['chats'] });
}

// Messages on their way, kept outside the page so switching chats doesn't lose one, and in the
// tab so a reload doesn't either.
const outbox = createStore([]);
outbox.follow(() => {
  const items = outbox.get();
  keepDraft('outbox', items.length ? JSON.stringify(items) : '');
});
export function restoreOutbox() {
  sweepSending(24 * 60 * 60 * 1000);
  const kept = readDraft('outbox');
  if (!kept || outbox.get().length) return;
  outbox.set(
    JSON.parse(kept).map((item) => ({ ...item, problem: item.problem || 'This wasn’t sent.' })),
  );
  for (const item of outbox.get()) if (item.photo) findOwn(item.clientId);
}

// The photos sent from this tab, by the browser's own copy. They're shown from that from the moment
// they're sent, so that nothing blinks when the stored one is there.
const own = new Map();
const keepOwn = (clientId, blob, url = URL.createObjectURL(blob)) =>
  own.set(clientId, { blob, url });
export const ownPhoto = (clientId) => own.get(clientId)?.url;
async function findOwn(clientId) {
  const blob = await loadSending(clientId);
  if (!blob) return;
  keepOwn(clientId, blob);
  // Has it drawn again, with its picture.
  note(clientId, {});
}
// The answer to a message can get lost although the message itself has arrived. Called once the
// real ones are on the screen, so nothing blinks.
export function dropArrived(messages) {
  const ids = new Set(messages.map((message) => message.clientId));
  takeOut((item) => ids.has(item.clientId));
}
function takeOut(which) {
  const gone = outbox.get().filter(which);
  if (!gone.length) return;
  outbox.set(outbox.get().filter((item) => !gone.includes(item)));
  for (const item of gone) if (item.photo) dropSending(item.clientId);
}
export const useOutbox = (chat) => useStore(outbox).filter((item) => item.chat === chat);

const note = (clientId, change) =>
  outbox.set(
    outbox.get().map((item) => (item.clientId === clientId ? { ...item, ...change } : item)),
  );

const lines = { text: Promise.resolve(), photo: Promise.resolve() };

// One at a time, so quick messages arrive in the order they were written. Photos have a line of
// their own, or a slow one would hold up the talk.
function deliver(item) {
  const { chat, clientId } = item;
  const line = item.photo ? 'photo' : 'text';
  lines[line] = lines[line].then(async () => {
    try {
      const { message } = await (item.photo ? postPhoto(item) : postText(item));
      addMessage(chat, message, message.from);
      dropArrived([message]);
      cache.invalidateQueries({ queryKey: ['chats'] });
    } catch (error) {
      note(clientId, { problem: error.message });
    }
  });
}

const postText = ({ chat, text, clientId }) =>
  post(`/conversations/${chat}/messages`, { text, clientId });

async function postPhoto({ chat, text, clientId }) {
  const blob = own.get(clientId)?.blob ?? (await loadSending(clientId));
  if (!blob) throw new Error('The browser has lost this photo. Throw it away and pick it again.');
  const form = new FormData();
  form.set('clientId', clientId);
  form.set('text', text);
  form.append('photos', blob, 'photo.jpg');
  return api(`/conversations/${chat}/photos`, { method: 'POST', body: form });
}

function send(item) {
  outbox.set([...outbox.get(), item]);
  deliver(item);
}
const start = (chat, text) => ({
  chat,
  text,
  clientId: crypto.randomUUID(),
  at: new Date().toISOString(),
});

export const sendMessage = (chat, text) => send(start(chat, text));

// Each is a message of its own. What was written goes with the last one.
export function sendPhotos(chat, photos, text) {
  photos.forEach(({ blob, url, width, height }, i) => {
    const item = { ...start(chat, i === photos.length - 1 ? text : ''), photo: { width, height } };
    keepOwn(item.clientId, blob, url);
    keepSending(item.clientId, blob);
    send(item);
  });
}

export function sendAgain(item) {
  note(item.clientId, { problem: '' });
  deliver(item);
}

export function throwAway({ clientId }) {
  takeOut((item) => item.clientId === clientId);
  URL.revokeObjectURL(ownPhoto(clientId));
  own.delete(clientId);
}

// Photos picked for a chat and not sent yet. Kept here so that looking something up doesn't lose
// them, not even those still being made smaller.
const trays = createStore({});
const nothing = [];
export const useTray = (chat) => useStore(trays)[chat] ?? nothing;
export function changeTray(chat, change) {
  const all = trays.get();
  trays.set({ ...all, [chat]: change(all[chat] ?? nothing) });
}
