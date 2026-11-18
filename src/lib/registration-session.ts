// Browser-only calls persist files in IndexedDB, scoped by a sessionStorage token.
const KEY = "signature-registration-session";
function sessionKey() {
  let key = sessionStorage.getItem(KEY);
  if (!key) { key = crypto.randomUUID(); sessionStorage.setItem(KEY, key); }
  return key;
}
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("signature-registration", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("progress");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Progress could not be saved on this device."));
  });
}
export async function loadRegistrationProgress<T>(): Promise<T | undefined> {
  const db = await database();
  try { return await new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction("progress").objectStore("progress").get(sessionKey());
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  }); } finally { db.close(); }
}
export async function saveRegistrationProgress(value: unknown) {
  const db = await database();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("progress", "readwrite");
    tx.objectStore("progress").put(value, sessionKey());
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  }); } finally { db.close(); }
}
export async function clearRegistrationProgress() {
  const db = await database();
  try { await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("progress", "readwrite");
    tx.objectStore("progress").delete(sessionKey());
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  }); } finally { db.close(); sessionStorage.removeItem(KEY); }
}