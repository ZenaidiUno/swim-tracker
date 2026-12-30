// One IndexedDB key/value store, mirrored in memory. Every change is written through.
const NAME = 'swim-tracker', STORE = 'kv';
let db;
export const cache = new Map();

const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = fn => new Promise((res, rej) => {
  const t = db.transaction(STORE, 'readwrite');
  fn(t.objectStore(STORE));
  t.oncomplete = () => res();
  t.onerror = t.onabort = () => rej(t.error);
});
const failed = e => alert('تعذر الحفظ على الجهاز: ' + (e?.message || e));

export async function init() {
  db = await open();
  await new Promise((res, rej) => {
    const r = db.transaction(STORE).objectStore(STORE).openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (!c) return res();
      cache.set(c.key, c.value);
      c.continue();
    };
    r.onerror = () => rej(r.error);
  });
}
export const get = k => cache.get(k);
export function put(k, v) {
  cache.set(k, v);
  return tx(s => s.put(structuredClone(v), k)).catch(failed);
}
export function del(k) {
  cache.delete(k);
  return tx(s => s.delete(k)).catch(failed);
}
export const entries = prefix => [...cache].filter(([k]) => k.startsWith(prefix));
// Replace everything in one transaction: a failed import leaves the old data untouched.
export async function replaceAll(records) {
  await tx(s => { s.clear(); for (const [k, v] of records) s.put(v, k); });
  cache.clear();
  for (const [k, v] of records) cache.set(k, v);
}
