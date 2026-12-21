import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPath,ReadOnlyVFS,MAX_READ} from '../web/vfs.mjs';
import {SaveStore,slotName,openSaveStore,MAX_SAVE} from '../web/save-store.mjs';
import {history} from '../web/save-history.mjs';

function memorySlots(){
  const files=new Map();
  const store=new SaveStore({get:key=>files.get(key)??null,put:(key,value)=>files.set(key,value)});
  return {files,store};
}
test('las ranuras alternan dos versiones sin mezclar sus datos',async()=>{
  const {files,store}=memorySlots();
  assert.equal(await history(store,'one'),null);
  for(const n of [1,2,3]) await history(store,'one',Uint8Array.of(n));
  await history(store,'two',Uint8Array.of(4));
  assert.equal(files.size,3);
  const first=await history(store,'one');
  assert.equal(first.version,3);
  assert.equal(first.data[0],3);
  assert.equal((await history(store,'two')).data[0],4);
});
test('una escritura truncada no destruye la última versión válida',async()=>{
  const {files,store}=memorySlots();
  await history(store,'one',Uint8Array.of(7));
  await history(store,'one',Uint8Array.of(8));
  store.backend.put=(key,value)=>files.set(key,value.slice(0,12));
  await assert.rejects(history(store,'one',Uint8Array.of(9)),/verificar/);
  const recovered=await history(store,'one');
  assert.equal(recovered.recovered,true);
  assert.equal(recovered.data[0],8);
});
test('se detecta corrupción tanto en la generación como en los datos',async()=>{
  const {files,store}=memorySlots();
  const a=await history(store,'one',Uint8Array.of(7));
  const b=await history(store,'one',Uint8Array.of(8));
  files.get(b.key)[32]^=1;
  assert.equal((await history(store,'one')).version,1);
  files.get(a.key)[36]^=1;
  await assert.rejects(history(store,'one'),/ninguna copia/);
});
test('una copia excesiva permite recuperar la otra sin ocultar errores de acceso',async()=>{
  const {files,store}=memorySlots();
  await history(store,'one',Uint8Array.of(7));
  const b=await history(store,'one',Uint8Array.of(8));
  files.set(b.key,new Uint8Array(MAX_SAVE+1));
  assert.equal((await history(store,'one')).data[0],7);
  store.backend.get=()=>{throw Error('access denied');};
  await assert.rejects(history(store,'one'),/access denied/);
});
const bytes = new Uint8Array([1,2,3,4]);
const fixture=()=>new ReadOnlyVFS([{path:'PS3_GAME/data.bin',blob:new Blob([bytes])}]);
test('canonical paths are case sensitive and reject traversal, drive and control characters',()=>{
 assert.equal(canonicalPath('PS3_GAME/a.bin'),'PS3_GAME/a.bin');
 for(const p of ['','/a','a/','a//b','a/../b','./a','C:/a','a\\b','a\u0000b','a/'.concat('x'.repeat(256)),null]) assert.throws(()=>canonicalPath(p));
});
test('list and stat expose metadata only',()=>{const v=fixture();assert.deepEqual(v.list(),[{path:'PS3_GAME/data.bin',size:4}]);assert.deepEqual(v.stat('PS3_GAME/data.bin'),v.list()[0]);assert.throws(()=>v.stat('ps3_game/data.bin'));});
test('duplicate paths and non-Blob entries are rejected',()=>{assert.throws(()=>new ReadOnlyVFS([{path:'a',blob:new Blob()},{path:'a',blob:new Blob()}]));assert.throws(()=>new ReadOnlyVFS([{path:'a',blob:bytes}]));});
test('file selection preserves folder paths and fallback names',()=>{const a=new File([bytes],'a');Object.defineProperty(a,'webkitRelativePath',{value:'root/a'});const b=new File([],'b');assert.deepEqual(ReadOnlyVFS.fromFiles([a,b]).list().map(x=>x.path),['b','root/a']);});
test('bounded partial read and zero length at EOF',async()=>{const v=fixture();assert.deepEqual(await v.read('PS3_GAME/data.bin',1,2),new Uint8Array([2,3]));assert.equal((await v.read('PS3_GAME/data.bin',4,0)).length,0);});
test('invalid ranges rejected without reads',async()=>{const v=fixture();for(const [off,len] of [[-1,1],[0,-1],[0,MAX_READ+1],[4,1],[5,0],[1.5,1],[0,NaN],[Number.MAX_SAFE_INTEGER+1,0]])await assert.rejects(v.read('PS3_GAME/data.bin',off,len),RangeError);});
test('large blob is read in slices, not in full',async()=>{const blob=new Blob([new Uint8Array(3*MAX_READ)]);blob.arrayBuffer=()=>{throw new Error('full read');};const v=new ReadOnlyVFS([{path:'large',blob}]);assert.equal((await v.read('large',2*MAX_READ,MAX_READ)).length,MAX_READ);});
test('returned bytes cannot change mounted file',async()=>{const v=fixture();const b=await v.read('PS3_GAME/data.bin',0,4);b[0]=99;assert.deepEqual(await v.read('PS3_GAME/data.bin',0,4),bytes);});
test('SHA-256 matches known vector for range abc',async()=>{const v=new ReadOnlyVFS([{path:'a',blob:new Blob(['xabcx'])}]);assert.equal(await v.hashRange('a',1,3),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');});
function memoryBackend(){const slots=new Map();return {kind:'test',async put(k,b){slots.set(k,b);},async get(k){return slots.get(k)??null;},async remove(k){slots.delete(k);}};}
test('save slot names are restricted',()=>{assert.equal(slotName('slot-1_A'),'slot-1_A');for(const s of ['', '../save','x/y','a.b','a'.repeat(65),null]) assert.throws(()=>slotName(s));});
test('save round trip copies caller and returned bytes',async()=>{const store=new SaveStore(memoryBackend());const b=new Uint8Array(bytes);await store.put('s',b);b[0]=99;const got=await store.get('s');assert.deepEqual(got,bytes);got[1]=99;assert.deepEqual(await store.get('s'),bytes);await store.remove('s');assert.equal(await store.get('s'),null);});
test('save caps, invalid bytes, invalid slot and independent slots',async()=>{const store=new SaveStore(memoryBackend());await assert.rejects(store.put('s',new Uint8Array(MAX_SAVE+1)));await assert.rejects(store.put('s',[]));await assert.rejects(store.get('../s'));await store.put('a',bytes);await store.put('b',new Uint8Array());assert.equal((await store.get('b')).length,0);await store.remove('b');assert.deepEqual(await store.get('a'),bytes);});
function fakeOPFS(){const files=new Map();const missing=()=>Object.assign(new Error('missing'),{name:'NotFoundError'});return {async getDirectory(){return {async getDirectoryHandle(name){assert.equal(name,'empire-fixture-v1');return {async getFileHandle(k,{create=false}={}){if(!files.has(k)&&!create)throw missing();return {async createWritable(){let pending;return {async write(b){pending=new Uint8Array(b);},async close(){files.set(k,pending);},async abort(){}};},async getFile(){return new Blob([files.get(k)]);}};},async removeEntry(k){if(!files.delete(k))throw missing();}};}};}};}
test('OPFS adapter protocol and reopen against mock directory',async()=>{const storage=fakeOPFS();const a=await openSaveStore({storage,indexedDB:null});assert.equal(a.kind,'OPFS');assert.equal(await a.get('s'),null);await a.put('s',bytes);a.close();const b=await openSaveStore({storage,indexedDB:null});assert.deepEqual(await b.get('s'),bytes);await b.remove('s');await b.remove('s');assert.equal(await b.get('s'),null);});
test('backend selection never falls back after a permission error',async()=>{let opened=false;const storage={async getDirectory(){throw new Error('Denied');}};const indexedDB={open(){opened=true;throw Error('should not open');}};await assert.rejects(openSaveStore({storage,indexedDB}),/Denied/);assert.equal(opened,false);await assert.rejects(openSaveStore({storage:null,indexedDB:null}),/unavailable/);await assert.rejects(openSaveStore({storage,indexedDB,prefer:'bad'}),/Invalid/);});
// Minimal protocol mock: only tests adapter event order and transaction completion.
function fakeIDB(){const slots=new Map();let initialized=false;let commits=0;return {get commits(){return commits;},open(name,version){assert.equal(name,'empire-fixture-v1');assert.equal(version,1);const req={};queueMicrotask(()=>{req.result={createObjectStore(n){assert.equal(n,'slots');},close(){},transaction(n,mode){assert.equal(n,'slots');const tx={objectStore(){return {put(b,k){assert.equal(mode,'readwrite');return schedule(()=>{slots.set(k,new Uint8Array(b));return k;});},get(k){assert.equal(mode,'readonly');return schedule(()=>slots.get(k));},delete(k){assert.equal(mode,'readwrite');return schedule(()=>slots.delete(k));}};}};function schedule(fn){const r={};queueMicrotask(()=>{r.result=fn();commits++;tx.oncomplete();});return r;}return tx;}};if(!initialized){initialized=true;req.onupgradeneeded();}req.onsuccess();});return req;}};}
test('IndexedDB fallback and explicit selection wait for transaction completion (mock)',async()=>{const indexedDB=fakeIDB();const a=await openSaveStore({storage:null,indexedDB});assert.equal(a.kind,'IndexedDB');await a.put('a',bytes);assert.equal(indexedDB.commits,1);a.close();const b=await openSaveStore({storage:fakeOPFS(),indexedDB,prefer:'idb'});assert.deepEqual(await b.get('a'),bytes);await b.remove('a');assert.equal(await b.get('a'),null);assert.equal(indexedDB.commits,4);b.close();});
