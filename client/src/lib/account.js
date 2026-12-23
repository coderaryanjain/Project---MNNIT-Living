import { post } from './api.js';
import { cache } from './cache.js';
import { dropDraft } from './formDrafts.js';
import { finishLater } from './gate.js';
import { say } from './toast.js';

// Someone just signed in. Everything fetched before that was meant for nobody in particular.
export async function enter(user) {
  cache.removeQueries({ predicate: ({ queryKey }) => !['me', 'pending'].includes(queryKey[0]) });
  cache.setQueryData(['me'], { user, unread: 0 });
  await finishLater();
  cache.invalidateQueries({ queryKey: ['me'] });
}

export const updateUser = (user) => cache.setQueryData(['me'], (me) => ({ ...me, user }));

// A full page load afterwards, so nothing of the last person stays in memory.
export async function signOut() {
  try {
    await post('/auth/signout');
    await dropDraft('sell');
    window.location.assign('/');
  } catch (error) {
    say(error.message);
  }
}
