import { isOurs, writer } from './draft.js';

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

const quietly = async (work) => {
  try {
    return await work();
  } catch {
    return undefined;
  }
};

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
export async function loadSending(id) {
  const kept = await quietly(() => run('readonly', (store) => store.get(`sending/${id}`)));
  return kept && isOurs(kept) ? kept.value : undefined;
}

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
        if (by && by !== person) entry.delete();
        else entry.update({ ...entry.value, by: person });
        entry.continue();
      };
      return walk;
    }),
  );

export const forgetForms = () => quietly(() => run('readwrite', (store) => store.clear()));

export async function loadDraft(name, maxAge = Infinity) {
  const read = (part) => quietly(() => run('readonly', (store) => store.get(`${name}/${part}`)));
  const [fields, photos] = await Promise.all([read('fields'), read('photos')]);
  if (!fields || !isOurs(fields) || Date.now() - fields.at > maxAge) return null;
  return {
    fields: fields.value,
    photos: (photos?.value ?? []).map((item) =>
      item.blob ? { ...item, url: URL.createObjectURL(item.blob) } : item,
    ),
  };
}
