// Isolated synthetic save slots. No writes to imported game files.
export const MAX_SAVE = 1024 * 1024;
const PREFIX = 'empire-fixture-v1';
export function slotName(slot) {
  if (typeof slot !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(slot)) throw new TypeError('Invalid save slot');
  return slot;
}
function copyBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected Uint8Array');
  if (bytes.byteLength > MAX_SAVE) throw new RangeError('Save too large');
  return new Uint8Array(bytes);
}
export class SaveStore {
  constructor(backend) { this.backend = backend; }
  get kind() { return this.backend.kind; }
  async put(slot, bytes) { return this.backend.put(slotName(slot), copyBytes(bytes)); }
  async get(slot) { const data = await this.backend.get(slotName(slot)); return data === null ? null : copyBytes(data); }
  async remove(slot) { return this.backend.remove(slotName(slot)); }
  close() { this.backend.close?.(); }
}
export async function openOPFS(storage) {
  const root = await storage.getDirectory();
  const dir = await root.getDirectoryHandle(PREFIX, {create:true});
  return new SaveStore({kind:'OPFS',
    async put(slot, bytes) {
      const handle = await dir.getFileHandle(slot, {create:true});
      const writer = await handle.createWritable();
      try { await writer.write(bytes); await writer.close(); }
      catch (err) { try { await writer.abort(); } catch {} throw err; }
    },
    async get(slot) {
      try {
        const handle = await dir.getFileHandle(slot);
        const file = await handle.getFile();
        if (file.size > MAX_SAVE) throw new RangeError('Save too large');
        return new Uint8Array(await file.arrayBuffer());
      } catch (err) { if (err.name === 'NotFoundError') return null; throw err; }
    },
    async remove(slot) { try { await dir.removeEntry(slot); } catch (err) { if (err.name !== 'NotFoundError') throw err; } }
  });
}
export async function openIDB(indexedDB) {
  const db = await new Promise((resolve,reject)=>{
    const req = indexedDB.open(PREFIX,1);
    let blocked = false;
    req.onupgradeneeded = ()=>req.result.createObjectStore('slots');
    req.onerror = ()=>reject(req.error);
    req.onblocked = ()=>{ blocked = true; reject(new Error('IndexedDB upgrade blocked')); };
    req.onsuccess = ()=>{ if (blocked) req.result.close(); else resolve(req.result); };
  });
  db.onversionchange = ()=>db.close();
  function transaction(mode, operation) {
    return new Promise((resolve,reject)=>{
      const tx = db.transaction('slots',mode);
      let req;
      tx.oncomplete = ()=>resolve(req.result);
      tx.onabort = ()=>reject(tx.error || new Error('Transaction aborted'));
      tx.onerror = ()=>reject(tx.error || req?.error || new Error('Transaction failed'));
      try { req = operation(tx.objectStore('slots')); }
      catch (err) { tx.abort(); reject(err); }
    });
  }
  return new SaveStore({kind:'IndexedDB',
    put:(slot,bytes)=>transaction('readwrite',s=>s.put(bytes,slot)),
    async get(slot) { return (await transaction('readonly',s=>s.get(slot))) ?? null; },
    remove:slot=>transaction('readwrite',s=>s.delete(slot)),
    close:()=>db.close()
  });
}
// Select once. Do not silently switch stores after a quota/permission/write error.
export async function openSaveStore({storage = globalThis.navigator?.storage, indexedDB = globalThis.indexedDB, prefer = 'auto'} = {}) {
  if (!['auto','opfs','idb'].includes(prefer)) throw new TypeError('Invalid backend');
  if (prefer !== 'idb' && typeof storage?.getDirectory === 'function') return openOPFS(storage);
  if (prefer !== 'opfs' && indexedDB) return openIDB(indexedDB);
  throw new Error('Persistent storage unavailable');
}
