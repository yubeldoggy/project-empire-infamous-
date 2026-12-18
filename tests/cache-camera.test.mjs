import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {openArchive} from '../web/psarc.mjs';
import {ReadOnlyVFS} from '../web/vfs.mjs';
import {multiply,model,perspective,orbit} from '../web/camera.mjs';

const block=65536;
async function sample(limit,corrupt=false) {
  const packed=[1,2,3].map(x=>deflateSync(new Uint8Array(block).fill(x)));
  const data=new Uint8Array(68+packed.reduce((sum,b)=>sum+b.length,0));
  const v=new DataView(data.buffer);
  [0x50534152,0x10003,0x7a6c6962,68,30,1,block,0].forEach((x,i)=>v.setUint32(4*i,x));
  v.setUint32(53,3*block);v.setUint32(58,68);
  let offset=68;
  packed.forEach((b,i)=>{v.setUint16(62+2*i,b.length);data.set(b,offset);offset+=b.length;});
  if(corrupt)data[68]=0;
  const vfs=new ReadOnlyVFS([{path:'sample',blob:new Blob([data])}]);
  const archive=await openArchive(vfs,'sample',{cacheBytes:limit});
  const read=vfs.read.bind(vfs);
  let reads=0;
  vfs.read=(...args)=>{reads++;return read(...args);};
  return {archive,get:i=>archive.read(0,i*block,1),reads:()=>reads};
}

test('same eight reads: 8 loads disabled, 3 with a two-block LRU',async()=>{
  for(const limit of [0,2*block]){
    const {get,archive,reads}=await sample(limit);
    for(const i of [0,1,0,1,0,2,0,2])assert.equal((await get(i))[0],i+1);
    assert.equal(reads(),limit?3:8);
    assert.equal(archive.cacheStats.hits,limit?5:0);
    assert.equal(archive.cacheStats.evictions,limit?1:0);
    assert.equal(archive.cacheStats.bytes,limit);
  }
});
test('shared pending decode produces independent results',async()=>{
  const {get,archive,reads}=await sample(block);
  const [a,b]=await Promise.all([get(0),get(0)]);
  a.fill(0);
  assert.equal(b[0],1);assert.equal((await get(0))[0],1);
  assert.equal(archive.cacheStats.joined,1);assert.equal(reads(),1);
});
test('clearing during decode prevents cache repopulation',async()=>{
  const {get,archive,reads}=await sample(block);
  const task=get(0);
  archive.clearCache();await task;
  assert.equal(archive.cacheStats.bytes,0);
  await get(0);assert.equal(reads(),2);
  archive.clearCache();assert.equal(archive.cacheStats.entries,0);
});
test('corrupt blocks are never retained',async()=>{
  const {get,archive,reads}=await sample(block,true);
  await assert.rejects(get(0));await assert.rejects(get(0));
  assert.equal(reads(),2);assert.equal(archive.cacheStats.failures,2);
  assert.equal(archive.cacheStats.entries,0);
});
test('cache budget validation and multi-block range',async()=>{
  await assert.rejects(sample(-1),/budget/);
  const {archive}=await sample(block-1);
  assert.deepEqual([...await archive.read(0,block-1,2)],[1,2]);
  assert.equal(archive.cacheStats.entries,0);
});

function transform(m,v){
  return [0,1,2,3].map(i=>v.reduce((sum,x,k)=>sum+m[i+k*4]*x,0));
}
function close(a,b){assert.ok(Math.abs(a-b)<1e-5);}
test('model combines rotation, scaling and translation',()=>{
  const p=transform(model(1,2,3,2,3,4,Math.PI/2),[1,1,1,1]);
  [5,5,1,1].forEach((x,i)=>close(p[i],x));
});
test('perspective puts near and far planes at WebGPU depths zero and one',()=>{
  const proj=perspective(Math.PI/4,16/9,.1,80);
  for(const [z,depth] of [[-.1,0],[-80,1]]){
    const p=transform(proj,[0,0,z,1]);close(p[2]/p[3],depth);
  }
  assert.throws(()=>perspective(0,1,.1,80));
  assert.throws(()=>perspective(1,1,80,.1));
});
test('orbit retains aim while changing azimuth and elevation',()=>{
  for(const yaw of [-2,0,1.5]){
    const vp=multiply(perspective(1,1,.1,80),orbit(yaw,.8,19));
    const [x,y,z,w]=transform(vp,[0,1.4,0,1]);
    close(x,0);close(y,0);close(w,19);assert.ok(z/w>0&&z/w<1);
  }
  assert.throws(()=>orbit(0,Math.PI/2,1));
});
