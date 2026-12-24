import { post } from './api.js';
import { cache } from './cache.js';
import { claimDrafts, forgetDrafts } from './draft.js';
import { claimForms, forgetForms } from './formDrafts.js';
import { finishLater } from './gate.js';
import { expectToLeave } from './queries.js';
import { say } from './toast.js';

// Someone just signed in. Everything fetched before that was meant for nobody in particular.
export async function enter(user) {
  claimDrafts(user.id);
  await claimForms(user.id);
  cache.removeQueries({ predicate: ({ queryKey }) => !['me', 'pending'].includes(queryKey[0]) });
  cache.setQueryData(['me'], { user, unread: 0 });
  await finishLater();
  cache.invalidateQueries({ queryKey: ['me'] });
}

export const updateUser = (user) => cache.setQueryData(['me'], (me) => ({ ...me, user }));

// Ends the session with `request`. Then a full page load, so nothing of the last person stays in
// memory, and nothing they'd half written stays on the computer.
export async function leave(request) {
  expectToLeave(true);
  try {
    await request();
  } catch (error) {
    expectToLeave(false);
    throw error;
  }
  forgetDrafts();
  await forgetForms();
  window.location.assign('/');
}

export const signOut = () =>
  leave(() => post('/auth/signout')).catch((error) => say(error.message));
