import test from 'node:test';
import assert from 'node:assert/strict';
import {VirtualMemory, PAGE} from '../web/virtual-memory.mjs';
import {textureBank} from '../web/texture-memory.mjs';
import {TextureCache} from '../web/texture-cache.mjs';
import {probeSession} from '../web/gpu.mjs';

function simulatedGPU() {
  const devices = [];
  const gpu = {requestAdapter:async ()=>({requestDevice:async ()=>{
    let lose;
    const device = {
      lost:new Promise(resolve=>{lose=resolve;}),
      destroy(){ this.destroyed=true; lose({reason:'destroyed'}); }
    };
    devices.push(device);
    return device;
  }})};
  return {devices,session:probeSession(gpu,textureBank())};
}

test('WebGPU recupera un dibujo interrumpido y descarta el resultado anterior',async () => {
  const {devices,session} = simulatedGPU();
  let complete;
  const result = await session.draw(null,null,async ()=>{
    if (devices.length === 2) return 'nuevo';
    devices[0].destroy();
    return new Promise(resolve=>{complete=resolve;});
  });
  complete('antiguo');
  assert.equal(result.image,'nuevo');
  assert.equal(result.generation,2);
  session.close();
  assert.ok(devices.every(d=>d.destroyed));
  await assert.rejects(session.draw(null),/cerrada/);
});

test('WebGPU limita la recuperación a un reintento por dibujo',async () => {
  const {devices,session} = simulatedGPU();
  await assert.rejects(session.draw(null,null,async ()=>{
    devices.at(-1).destroy();
    return new Promise(()=>{});
  }),/repetida/);
  assert.equal(devices.length,2);
  session.close();
});

test('WebGPU propaga errores de dibujo sin repetirlos',async () => {
  const {devices,session} = simulatedGPU();
  await assert.rejects(session.draw(null,null,async ()=>{throw Error('shader');}),/shader/);
  assert.equal(devices.length,1);
  assert.ok(devices[0].destroyed);
  session.close();
});

globalThis.GPUTextureUsage ??= {TEXTURE_BINDING:4,COPY_DST:2};
function setup(limit=32) {
  const {memory,base} = textureBank();
  let lose;
  const uploads = [];
  const device = {
    lost:new Promise(resolve=>{lose=resolve;}),
    createTexture:()=>({destroy(){this.destroyed=true;}}),
    queue:{writeTexture(_,bytes){uploads.push(bytes);}}
  };
  const cache = new TextureCache(device,memory,limit);
  const get = (offset=0)=>cache.get(memory,base+offset,2,2);
  return {cache,get,memory,base,uploads,lose,device};
}

test('range watches isolate adjacent bytes and notify every overlapping observer',()=>{
  const {memory:m,base} = textureBank();
  const a=m.watch(base,16), b=m.watch(base+16,16), c=m.watch(base+4,8);
  m.write32(base+6,1);
  assert.ok(a.dirty && c.dirty && !b.dirty);
  b.release();
  b.release();
  assert.ok(b.dirty);
});

test('failed writes and reads preserve clean watches',()=>{
  const m = new VirtualMemory(PAGE);
  m.map(PAGE,2*PAGE);
  const w=m.watch(PAGE,PAGE);
  assert.throws(()=>m.write32(2*PAGE-2,1),/budget/);
  m.protect(2*PAGE,'r');
  assert.throws(()=>m.write32(2*PAGE-2,1),/permission/);
  m.read32(PAGE);
  assert.equal(w.dirty,false);
  assert.equal(m.stats.residentBytes,0);
  m.protect(PAGE,'r');
  assert.equal(w.dirty,true);
});

test('sealing and remapping invalidate watches, even at final address',()=>{
  const m = new VirtualMemory();
  m.map(0xffff0000,PAGE);
  const w=m.watch(0xffffffff,1);
  m.sealPage(0xffff0000,[{start:0,end:PAGE,mode:'r'}]);
  assert.ok(w.dirty);
  const next=m.watch(0xffffffff,1);
  m.unmap(0xffff0000);
  m.map(0xffff0000,PAGE);
  assert.ok(next.dirty);
});

test('hits avoid guest reads and uploads, dirty tiles reuse GPU allocation',()=>{
  const {cache,get,memory,base,uploads}=setup();
  const read=memory.read.bind(memory);
  let reads=0;
  memory.read=(...args)=>{reads++;return read(...args);};
  const a=get(),b=get(16);
  memory.write32(base+12,0xff00ffff);
  assert.equal(get(16),b);
  assert.equal(reads,4);
  assert.equal(get(),a);
  assert.equal(get(),a);
  assert.deepEqual([...uploads[2].slice(12)],[0,255,255,255]);
  assert.equal(reads,6);
  assert.deepEqual(cache.stats,{entries:2,hits:2,uploads:3,uploadedBytes:48,evictions:0,residentBytes:32});
});

test('least recently used entry is destroyed at capacity',()=>{
  const {cache,get}=setup();
  const a=get(),b=get(16);
  get();
  get(32);
  assert.ok(b.destroyed && !a.destroyed);
  assert.equal(cache.stats.evictions,1);
  assert.equal(cache.stats.residentBytes,32);
  cache.close();
  assert.ok(a.destroyed);
  assert.equal(cache.stats.residentBytes,0);
  assert.throws(()=>get(),/closed/);
});

test('unmapping drops stale texture and remap starts zeroed',()=>{
  const {cache,get,memory,uploads}=setup();
  const texture=get();
  memory.unmap(2*PAGE);
  assert.throws(()=>get(),/unmapped/);
  assert.ok(texture.destroyed);
  assert.equal(cache.stats.entries,0);
  memory.map(2*PAGE,PAGE);
  assert.notEqual(get(),texture);
  assert.deepEqual([...uploads[1].slice(8)],Array(8).fill(0));
});

test('device loss closes all entries',async()=>{
  const {get,lose}=setup();
  const t=get();
  lose();
  await Promise.resolve();
  assert.ok(t.destroyed);
  assert.throws(()=>get(),/closed/);
});

test('reject wrong memory, invalid dimensions and oversized entries',()=>{
  const {cache,get,memory,base}=setup(8);
  assert.throws(()=>get(),/budget/);
  assert.throws(()=>cache.get(memory,base,-1,1),/descriptor/);
  assert.throws(()=>cache.get(new VirtualMemory(),base,1,1),/different/);
  assert.equal(cache.stats.uploads,0);
});

test('upload failure cannot return stale pixels on retry',()=>{
  const {cache,get,device,memory,base}=setup();
  const old=get();
  memory.write32(base,0);
  device.queue.writeTexture=()=>{throw Error('failed upload');};
  assert.throws(()=>get(),/failed upload/);
  assert.ok(old.destroyed);
  assert.equal(cache.stats.entries,0);
});
