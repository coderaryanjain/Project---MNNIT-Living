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
  quietly(() => run('readwrite', (store) => store.put({ at: Date.now(), value }, key)));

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

export async function loadDraft(name, maxAge = Infinity) {
  const read = (part) => quietly(() => run('readonly', (store) => store.get(`${name}/${part}`)));
  const [fields, photos] = await Promise.all([read('fields'), read('photos')]);
  if (!fields || Date.now() - fields.at > maxAge) return null;
  return {
    fields: fields.value,
    photos: (photos?.value ?? []).map((item) =>
      item.blob ? { ...item, url: URL.createObjectURL(item.blob) } : item,
    ),
  };
}
