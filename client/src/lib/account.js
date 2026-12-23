import { post } from './api.js';
import { say } from './toast.js';

// A full page load afterwards, so nothing of the last person stays in memory.
export async function signOut() {
  try {
    await post('/auth/signout');
    window.location.assign('/');
  } catch (error) {
    say(error.message);
  }
}
