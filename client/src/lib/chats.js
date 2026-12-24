import { useQuery } from '@tanstack/react-query';
import { api, post } from './api.js';
import { cache } from './cache.js';
import { keepDraft, readDraft } from './draft.js';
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

// Adds a message once, whether our own request or the live connection brought it first.
export function addMessage(id, message, me) {
  cache.setQueryData(['chat', id], (now) => {
    if (!now || now.messages.some((other) => other.id === message.id)) return now;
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
  const kept = readDraft('outbox');
  if (!kept || outbox.get().length) return;
  outbox.set(
    JSON.parse(kept).map((item) => ({ ...item, problem: item.problem || 'This wasn’t sent.' })),
  );
}
// The answer to a message can get lost although the message itself has arrived. Called once the
// real ones are on the screen, so nothing blinks.
export function dropArrived(messages) {
  const ids = new Set(messages.map((message) => message.clientId));
  const left = outbox.get().filter((item) => !ids.has(item.clientId));
  if (left.length < outbox.get().length) outbox.set(left);
}
export const useOutbox = (chat) => useStore(outbox).filter((item) => item.chat === chat);

const note = (clientId, change) =>
  outbox.set(
    outbox.get().map((item) => (item.clientId === clientId ? { ...item, ...change } : item)),
  );

let line = Promise.resolve();

// One at a time, so quick messages arrive in the order they were written.
function deliver({ chat, text, clientId }) {
  line = line.then(async () => {
    try {
      const { message } = await post(`/conversations/${chat}/messages`, { text, clientId });
      addMessage(chat, message, message.from);
      dropArrived([message]);
      cache.invalidateQueries({ queryKey: ['chats'] });
    } catch (error) {
      note(clientId, { problem: error.message });
    }
  });
}

export function sendMessage(chat, text) {
  const item = { chat, text, clientId: crypto.randomUUID(), at: new Date().toISOString() };
  outbox.set([...outbox.get(), item]);
  deliver(item);
}

export function sendAgain(item) {
  note(item.clientId, { problem: '' });
  deliver(item);
}
