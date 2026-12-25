import { isOurs, quietly as tryTo, writer } from './draft.js';

// Unfinished listings, photos included. Text and photos are kept apart, so typing stays cheap.
// If the browser won't store anything the form still works; it just can't be picked up again.
function run(mode, job) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('mnnit-living', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('drafts');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const change = db.transaction('drafts', mode);
      const request = job(change.objectStore('drafts'));
      change.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      change.onabort = () => {
        db.close();
        reject(change.error);
      };
    };
  });
}

// It may also never answer. A page that was left while it opened the storage for the first time can
// hold up the ones after it. What was asked for still happens if it comes round, but nobody waits
// longer than this for it.
const quietly = (work, patience = 1000) =>
  Promise.race([
    work().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, patience)),
  ]);

// When someone signed out, unless their drafts were cleared then. Whatever is older is nobody's.
const LEFT = 'left-behind';
const isOver = ({ at }) => at <= Number(tryTo(() => localStorage.getItem(LEFT), 0));

// A slow phone gets more time here, or it would cost someone what they had written.
async function read(key) {
  const kept = await quietly(() => run('readonly', (store) => store.get(key)), 3000);
  return kept && isOurs(kept) && !isOver(kept) ? kept : undefined;
}

const keep = (key, value) =>
  quietly(() =>
    run('readwrite', (store) => store.put({ at: Date.now(), by: writer(), value }, key)),
  );

export const keepFields = (name, fields) => keep(`${name}/fields`, fields);
export const keepPhotos = (name, photos) =>
  keep(
    `${name}/photos`,
    photos.map(({ key, blob, photo }) => ({ key, blob, photo })),
  );

export const dropDraft = (name) =>
  quietly(() =>
    run('readwrite', (store) => {
      store.delete(`${name}/fields`);
      return store.delete(`${name}/photos`);
    }),
  );

// Photos on their way in a chat. The rest of the message is kept with the text ones.
export const keepSending = (id, blob) => keep(`sending/${id}`, blob);
export const dropSending = (id) =>
  quietly(() => run('readwrite', (store) => store.delete(`sending/${id}`)));
export const loadSending = async (id) => (await read(`sending/${id}`))?.value;

// Those of a tab that was closed before they went out. Nobody will ask for them again.
export const sweepSending = (maxAge) =>
  quietly(() =>
    run('readwrite', (store) => {
      const walk = store.openCursor(IDBKeyRange.bound('sending/', 'sending/~'));
      walk.onsuccess = () => {
        const { result: entry } = walk;
        if (!entry) return;
        if (Date.now() - entry.value.at > maxAge) entry.delete();
        entry.continue();
      };
      return walk;
    }),
  );

// Whatever was started before signing in is theirs now. Anyone else's goes.
export const claimForms = (person) =>
  quietly(() =>
    run('readwrite', (store) => {
      const walk = store.openCursor();
      walk.onsuccess = () => {
        const { result: entry } = walk;
        if (!entry) return;
        const { by } = entry.value;
        if ((by && by !== person) || isOver(entry.value)) entry.delete();
        else entry.update({ ...entry.value, by: person });
        entry.continue();
      };
      return walk;
    }),
  );

export function forgetForms() {
  tryTo(() => localStorage.setItem(LEFT, Date.now()));
  return quietly(async () => {
    await run('readwrite', (store) => store.clear());
    localStorage.removeItem(LEFT);
  });
}

export async function loadDraft(name, maxAge = Infinity) {
  const [fields, photos] = await Promise.all([read(`${name}/fields`), read(`${name}/photos`)]);
  if (!fields || Date.now() - fields.at > maxAge) return null;
  return {
    fields: fields.value,
    photos: (photos?.value ?? []).map((item) =>
      item.blob ? { ...item, url: URL.createObjectURL(item.blob) } : item,
    ),
  };
}
