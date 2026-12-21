import {MAX_SAVE,slotName} from './save-store.mjs';

// SHA-256 covers generation and payload. Detects corruption, not forgery.
const HEADER=36;
async function checksum(record) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256',record.subarray(32)));
}

async function inspect(store,key) {
  let bytes;
  try { bytes=await store.get(key); }
  catch(error) {
    if(error instanceof RangeError && error.message==='Save too large') return false;
    throw error;
  }
  if(bytes===null) return null;
  if(bytes.length<HEADER) return false;
  const digest=await checksum(bytes);
  if(!digest.every((byte,i)=>bytes[i]===byte)) return false;
  const version=new DataView(bytes.buffer,bytes.byteOffset).getUint32(32);
  return version ? {version,data:bytes.slice(HEADER),key} : false;
}

// Caller serializes access across tabs using one Web Lock per slot.
export async function history(store,slot,data) {
  const prefix='history-v1-'+slotName(slot);
  const keys=['a','b'].map(suffix=>slotName(prefix+'-'+suffix));
  const writing=data!==undefined;
  if(writing && (!(data instanceof Uint8Array) || data.length>MAX_SAVE-HEADER))
    throw RangeError('Tamaño de guardado no válido');
  const payload=writing ? data.slice() : null;
  const copies=await Promise.all(keys.map(key=>inspect(store,key)));
  const latest=copies.filter(Boolean).sort((a,b)=>b.version-a.version)[0];
  const damaged=copies.includes(false);
  if(!writing) {
    if(!latest && damaged) throw Error('No queda ninguna copia válida');
    return latest ? {...latest,recovered:damaged} : null;
  }
  const version=(latest?.version??0)+1;
  if(version>0xffffffff) throw RangeError('Límite de versiones');
  const target=keys.find(key=>key!==latest?.key);
  const record=new Uint8Array(HEADER+payload.length);
  new DataView(record.buffer).setUint32(32,version);
  record.set(payload,HEADER);
  record.set(await checksum(record));
  await store.put(target,record);
  const saved=await inspect(store,target);
  if(saved?.version!==version || saved.data.length!==payload.length ||
      !payload.every((v,i)=>saved.data[i]===v)) throw Error('No se pudo verificar la escritura');
  return saved;
}
