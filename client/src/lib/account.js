import { post } from './api.js';
import { dropDraft } from './formDrafts.js';
import { say } from './toast.js';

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
