import { api, post } from './api.js';
import { cache } from './cache.js';
import { claimDrafts, forgetDrafts } from './draft.js';
import { claimForms, forgetForms } from './formDrafts.js';
import { finishLater } from './gate.js';
import { expectToLeave } from './queries.js';
import { claimRecent, forgetRecent } from './recent.js';
import { say } from './toast.js';

// Someone just signed in. Everything fetched before that was meant for nobody in particular.
export async function enter(user) {
  claimDrafts(user.id);
  claimRecent(user.id);
  await claimForms(user.id);
  cache.removeQueries({ predicate: ({ queryKey }) => !['me', 'pending'].includes(queryKey[0]) });
  cache.setQueryData(['me'], (me) => ({ ...me, user, unread: 0 }));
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
  forgetRecent();
  await forgetForms();
  window.location.assign('/');
}

// Browsers keep a page they've left, to show it at once when someone goes Back. After signing out
// that would bring back the last person's. So theirs is covered on the way out, and loaded anew
// on the way back. One from before someone signed in with Google is loaded anew as well.
export function coverWhenLeft() {
  window.addEventListener('pagehide', ({ persisted }) => {
    if (persisted && cache.getQueryData(['me'])?.user) document.body.hidden = true;
  });
  window.addEventListener('pageshow', async ({ persisted }) => {
    if (!persisted) return;
    const isIn = async () => (await api('/me').catch(() => null))?.user;
    if (document.body.hidden || (await isIn())) window.location.reload();
  });
}

export const signOut = () =>
  leave(() => post('/auth/signout')).catch((error) => say(error.message));
