function database() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('umaq-drafts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('drafts');
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}
export async function draftStore(action, value) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('drafts');
      const r = action === 'get' ? store.get('current') : action === 'put' ? store.put(value, 'current') : store.delete('current');
      tx.oncomplete = () => resolve(r.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
