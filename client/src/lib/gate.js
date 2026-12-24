import { useLocation, useNavigate } from 'react-router';
import { put } from './api.js';
import { keepDraft, readDraft } from './draft.js';
import { useMe } from './queries.js';

// Runs `action` for someone who is signed in. Anyone else signs in first and comes back here.
// `later` is a listing to save on the way back.
export function useGate() {
  const { user } = useMe();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (action, later) => {
    if (user) return action();
    if (later) keepDraft('save-later', later);
    return navigate(`/signin?next=${encodeURIComponent(pathname + search)}`);
  };
}

export async function finishLater() {
  const id = readDraft('save-later');
  keepDraft('save-later', '');
  if (id) await put(`/listings/${id}/save`).catch(() => {});
}

// Only ever go back to a page of this site.
export const safeNext = (next) => (/^\/(?![/\\])[^\s\\]*$/.test(next ?? '') ? next : '/');
