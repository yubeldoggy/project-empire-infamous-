import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadOnlyVFS, MAX_READ } from '../web/vfs.mjs';
import { inspectDisc, discPaths, parseSfo, parseSfb } from '../web/disc.mjs';

function fixture(id='BCUS98119', version='02.00', second=id) {
  const sfo = new Uint8Array(512), sfb = new Uint8Array(128);
  const a = new DataView(sfo.buffer), b = new DataView(sfb.buffer);
  const encode = s => new TextEncoder().encode(s);
  a.setUint32(0, 0x00505346);
  a.setUint32(8, 96, true);
  a.setUint32(12, 256, true);
  a.setUint32(16, 4, true);
  Object.entries({TITLE_ID:id, VERSION:version, APP_VER:'01.00', CATEGORY:'DG'})
    .forEach(([key,value],i) => {
      const p = 20 + i * 16;
      a.setUint16(p, i*16, true);
      a.setUint16(p+2, 0x204, true);
      a.setUint32(p+4, value.length+1, true);
      a.setUint32(p+8, 16, true);
      a.setUint32(p+12, i*16, true);
      sfo.set(encode(key),96+i*16);
      sfo.set(encode(value),256+i*16);
    });
  b.setUint32(0,0x2e534642);
  sfb.set(encode('TITLE_ID'),32);
  b.setUint32(48,96);
  b.setUint32(52,16);
  sfb.set(encode(second.slice(0,4)+'-'+second.slice(4)),96);
  return [sfo,sfb,Uint8Array.of(83,67,69,0,0,0,0,2)];
}
const entries = (parts, root='disc/') => parts.map((part,i) =>
  ({path:root+discPaths[i],blob:new Blob([part])}));
const inspect = parts => inspectDisc(new ReadOnlyVFS(entries(parts)));

function bootImage(){
  const bytes=new Uint8Array(768), v=new DataView(bytes.buffer);
  const wide=(p,x)=>v.setBigUint64(p,BigInt(x));
  bytes.set([127,69,76,70,2,2,1]);
  v.setUint32(16,0x20015); v.setUint32(20,1);
  wide(24,0x20000); wide(32,64);
  v.setUint16(52,64); v.setUint16(54,56); v.setUint16(56,2);
  for(const [p,flags,offset,start] of [[64,5,256,65536],[120,6,512,131072]]){
    v.setUint32(p,1); v.setUint32(p+4,flags);
    wide(p+8,offset); wide(p+16,start); wide(p+32,256); wide(p+40,256); wide(p+48,256);
  }
  v.setUint32(512,65536); v.setUint32(516,131088);
  return bytes;
}

test('la carpeta con ELF propio pasa por el cargador y valida el descriptor',async()=>{
  const parts=fixture();
  parts[2]=bootImage();
  const run=()=>inspectDisc(new ReadOnlyVFS(entries(parts)),{checkLoader:true});
  assert.deepEqual((await run()).boot,{accepted:true,loads:2,imports:0,pending:[],executed:false,
    peak:131072,released:true,scan:{words:0,pc:65536,op:0,stop:'sin soporte general'},
    functions:{calls:[],indirect:[],truncated:false,visited:1,unsupported:[65536]}});
  new DataView(parts[2].buffer).setUint32(512,131072);
  assert.match((await run()).boot.reason,/Entrada/);
});

test('SELF comprueba el mapa sin leer la carga ni aceptar tablas truncadas',async()=>{
  const parts=fixture(), bytes=new Uint8Array(512), v=new DataView(bytes.buffer);
  bytes.set(parts[2]); parts[2]=bytes;
  v.setUint16(10,1); v.setBigUint64(48,144n); v.setBigUint64(56,208n);
  bytes.set(bootImage().subarray(0,176),144);
  for(const limit of [320,319]){
    v.setBigUint64(16,BigInt(limit)); v.setBigUint64(24,BigInt(512-limit));
    const vfs=new ReadOnlyVFS(entries(parts)), read=vfs.read.bind(vfs);
    const ends=[];
    vfs.read=(path,p,n)=>{
      if(path.endsWith('EBOOT.BIN'))ends.push(p+n);
      return read(path,p,n);
    };
    const {boot}=await inspectDisc(vfs,{checkLoader:true});
    assert.equal(boot.accepted,false);
    assert.ok(Math.max(...ends)<=limit);
    if(limit===320)assert.equal(boot.mapped,131072);
    else assert.match(boot.reason,/Tabla SELF/);
  }
});

test('disc profile, nested directory and exact read limit', async () => {
  const vfs = new ReadOnlyVFS(entries(fixture(),'a/b/'));
  const calls = [];
  const original = vfs.read.bind(vfs);
  vfs.read = (...args) => { calls.push(args); return original(...args); };
  assert.deepEqual(await inspectDisc(vfs), {id:'BCUS98119',version:'02.00',app:'01.00',
    format:'SCE',editionMatch:true,referenceMatch:true});
  assert.deepEqual(calls.map(c=>c[2]).sort((a,b)=>a-b),[8,128,512]);
});
test('other editions and revisions are distinct',async()=>{
  assert.equal((await inspect(fixture('BCES00220'))).editionMatch,false);
  const other = await inspect(fixture('BCUS98119','01.00'));
  assert.ok(other.editionMatch && !other.referenceMatch);
  const parts = fixture();
  parts[2].fill(0);
  assert.equal((await inspect(parts)).referenceMatch,false);
});
test('conflicting metadata, missing files and multiple roots',async()=>{
  await assert.rejects(inspect(fixture('BCUS98119','02.00','BCES00220')),/coinciden/);
  await assert.rejects(inspect(fixture().slice(0,2)),/EBOOT/);
  await assert.rejects(inspectDisc(new ReadOnlyVFS([...entries(fixture()),...entries(fixture(),'second/')])),/una sola/);
});
test('malformed metadata fails within bounds',async()=>{
  const [a,b] = fixture();
  a.fill(255,8,12);
  b.fill(255,48,52);
  assert.throws(()=>parseSfo(a),/Tabla/);
  assert.throws(()=>parseSfb(b),/Tabla/);
  await assert.rejects(inspect([new Uint8Array(65537),b,new Uint8Array(8)]),/Tamaño/);
});

class SparseBlob extends Blob {
  reads = [];
  get size() { return 8 * 2**30; }
  slice(start,end) {
    this.reads.push([start,end]);
    return new Blob([new Uint8Array(end-start).fill(start % 251)]);
  }
  arrayBuffer() { throw Error('full read forbidden'); }
}
function mount(blob) { return new ReadOnlyVFS([{path:'x',blob}]); }
test('stream crosses 4 GiB without wrapping or prefetch',async()=>{
  const file = new SparseBlob(), start = 2**32-2;
  const stream = mount(file).blocks('x',{offset:start,length:9,blockSize:4});
  assert.equal(file.reads.length,0);
  const first = (await stream.next()).value;
  assert.equal(file.reads.length,1);
  structuredClone(first.bytes,{transfer:[first.bytes.buffer]});
  const lengths = [];
  for await(const block of stream) lengths.push(block.bytes.length);
  assert.deepEqual(lengths,[4,1]);
  assert.deepEqual(file.reads,[[start,start+4],[start+4,start+8],[start+8,start+9]]);
});
test('EOF and range limits avoid invalid reads',async()=>{
  const file = new SparseBlob(), vfs = mount(file);
  assert.ok((await vfs.blocks('x',{offset:file.size}).next()).done);
  for(const options of [{offset:-1},{offset:file.size,length:1},{length:1.2},{blockSize:0},{blockSize:MAX_READ+1}])
    await assert.rejects(vfs.blocks('x',options).next(),RangeError);
  assert.equal(file.reads.length,0);
  assert.equal((await vfs.blocks('x',{offset:file.size-1}).next()).value.bytes.length,1);
});
test('early stop and cancellation do not fetch another slice',async()=>{
  const file = new SparseBlob(), vfs = mount(file);
  for await (const chunk of vfs.blocks('x')) { assert.equal(chunk.bytes.length,65536); break; }
  const controller = new AbortController();
  const stream = vfs.blocks('x',{signal:controller.signal});
  await stream.next();
  controller.abort();
  await assert.rejects(stream.next(),{name:'AbortError'});
  assert.equal(file.reads.length,2);
});
