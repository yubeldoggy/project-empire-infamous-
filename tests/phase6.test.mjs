import test from 'node:test';
import assert from 'node:assert/strict';
import {executeWord,vector,vectorOp} from '../web/ppu-ops.mjs';
import {services} from '../web/boot-services.mjs';
import {sceneFIFO,fifoPlan} from '../web/rsx-plan.mjs';
import {pipelineFor} from '../web/scene-loader.mjs';

test('PPU 64 bits, signo, CR0 y límites',()=>{
  const r=new BigUint64Array(32),flags={cr:0,xer:0};
  const run=xo=>executeWord({registers:r,flags,fpr:new Float64Array(32)},
    (31<<26)|(3<<21)|(4<<16)|(5<<11)|(xo<<1)|1);
  r[4]=-9n;r[5]=2n;run(489);
  assert.equal(BigInt.asIntN(64,r[3]),-4n);
  assert.equal(flags.cr>>>28,8);
  run(457);assert.equal(r[3],(1n<<63n)-5n);
  run(233);assert.equal(r[3],(1n<<64n)-18n);
  r[5]=0n;assert.throws(()=>run(489),RangeError);
  r[4]=1n<<63n;r[5]=-1n;assert.throws(()=>run(489),RangeError);
  r[3]=1n;r[5]=63n;run(27);assert.equal(r[4],1n<<63n);
  r[3]=r[4];run(539);assert.equal(r[4],1n);
  r[5]=64n;run(539);assert.equal(r[4],0n);
});

test('VMX unsigned, igualdad y destino solapado',()=>{
  const f={vmx:new Uint8Array(512)};
  vector(f,1).setUint32(0,0x80000000);
  vector(f,2).setUint32(0,1);
  for(const [op,n] of [['vmaxuw',0x80000000],['vminuw',1],['vcmpequw',0],['vnor',0x7ffffffe]]){
    vectorOp(f,op,3,1,2);assert.equal(vector(f,3).getUint32(0),n);
  }
  executeWord({...f,registers:new BigUint64Array(32),fpr:new Float64Array(32)},0x10211086);
  assert.equal(vector(f,1).getUint32(12),0xffffffff);
});

test('semáforo cooperativo acotado por sesión',()=>{
  const {syscall:s}=services();
  assert.equal(s(94,2n,1n),0x80010005);
  assert.equal(s(94,1n,0n),0x80010002);
  assert.equal(s(94,1n,2n),0);
  assert.equal(s(94,1n,1n),0x8001000a);
  s(43);assert.equal(s(93,1n),0);
  assert.equal(services().syscall(93,1n),0x8001000a);
  assert.equal(s(93,1n),0);assert.equal(s(93,1n),0x8001000a);
});

test('FIFO valida máscaras de escritura y comparación de profundidad',()=>{
  function plan(mask,cmp){
    const bytes=new Uint8Array(16+sceneFIFO().length),v=new DataView(bytes.buffer);
    [0x40324,mask,0x40a6c,cmp].forEach((x,i)=>v.setUint32(4*i,x));
    bytes.set(sceneFIFO(),16);return fifoPlan(bytes,3,9);
  }
  assert.equal(plan(0x10100,515).writeMask,3);
  assert.equal(plan(0x10100,515).compare,'less-equal');
  assert.throws(()=>plan(2,512));assert.throws(()=>plan(1,520));
});

test('caché por dispositivo, reintento y expulsión',async()=>{
  const d={},create=()=>({});
  const p=pipelineFor(d,'a',create);
  assert.equal(p,pipelineFor(d,'a',create));
  assert.notEqual(await p,await pipelineFor({},'a',create));
  await assert.rejects(pipelineFor(d,'b',()=>{throw Error('compile');}));
  await pipelineFor(d,'b',create);
  for(let i=0;i<8;i++)await pipelineFor(d,i,create);
  assert.notEqual(p,pipelineFor(d,'a',create));
});

import {district} from '../web/phase4.mjs';
test('los prefijos de índices conservan las etapas del distrito',()=>{
  const mesh=district(false);
  for(const n of [0,2,4,6,8]){
    const stage=district(false,n);
    assert.deepEqual(mesh.indices.subarray(0,mesh.stages[n]),stage.indices);
    assert.deepEqual(mesh.vertices.subarray(0,stage.vertices.length),stage.vertices);
  }
});
