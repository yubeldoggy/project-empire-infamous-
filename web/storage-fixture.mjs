import {ReadOnlyVFS} from './vfs.mjs';
import {openSaveStore} from './save-store.mjs';
export async function runStorageProbe(prefer = 'auto') {
  const bytes = new Uint8Array([0x12,0x34,0x56,0x78]);
  const vfs = new ReadOnlyVFS([{path:'synthetic/data.bin',blob:new Blob([bytes])}]);
  const partial = await vfs.read('synthetic/data.bin',1,2);
  const readOK = partial[0] === 0x34 && partial[1] === 0x56;
  const slot = `probe-${crypto.randomUUID()}`;
  let store = await openSaveStore({prefer});
  const kind = store.kind;
  try {
    await store.put(slot,bytes);
    store.close();
    store = null;
    store = await openSaveStore({prefer:kind === 'OPFS'?'opfs':'idb'});
    const saved = await store.get(slot);
    const saveOK = saved?.length === bytes.length && bytes.every((b,i)=>saved[i] === b);
    await store.remove(slot);
    const deleteOK = await store.get(slot) === null;
    return {ok:readOK && saveOK && deleteOK,kind,readOK,saveOK,deleteOK};
  } finally {
    // Reacquire the same backend for cleanup if reopen failed; never touch other slots.
    if (!store) store = await openSaveStore({prefer:kind === 'OPFS'?'opfs':'idb'});
    try { await store.remove(slot); } finally { store.close(); }
  }
}
