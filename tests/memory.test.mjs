import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGuestMemory } from '../web/memory.mjs';
const bytes=await readFile(new URL('../web/wasm/empire.wasm',import.meta.url));
async function make(){const e=(await WebAssembly.instantiate(bytes,{})).instance.exports;return {e,m:createGuestMemory(e)};}
const widths=[1,2,4,8];
const max=w=>(1n<<BigInt(w*8))-1n;
test('memory extension version and arena size',async()=>{const {e,m}=await make();assert.equal(e.empire_abi_version(),1);assert.equal(e.empire_memory_api_version(),1);assert.equal(m.size,65536);});
for(const w of widths){
  test(`BE ${w*8}-bit: maximum, unaligned, final valid address`,async()=>{
    const {e,m}=await make();const value=max(w);m.write(1,w,value);assert.equal(m.read(1,w),value);assert.deepEqual([...new Uint8Array(e.memory.buffer,e.empire_memory_ptr()+1,w)],Array(w).fill(255));
    m.write(m.size-w,w,value,true);assert.equal(m.read(m.size-w,w,true),value);
    assert.throws(()=>m.read(m.size-w+1,w),RangeError);assert.throws(()=>m.write(m.size-w+1,w,0n),RangeError);assert.equal(m.read(m.size-w,w,true),value);
  });
}
test('mixed widths share bytes in big-endian order',async()=>{const {m}=await make();m.write(0,8,0x0123456789abcdefn,true);assert.equal(m.read(0,1),1n);assert.equal(m.read(2,2),0x4567n);assert.equal(m.read(4,4),0x89abcdefn);m.write(2,2,0xfedcn);assert.equal(m.read(0,8),0x0123fedc89abcdefn);});
test('strict alignment rejects misaligned access and preserves bytes',async()=>{const {m}=await make();m.write(0,8,0x123456789abcdef0n);for(const w of [2,4,8]){assert.throws(()=>m.read(1,w,true),RangeError);assert.throws(()=>m.write(1,w,0n,true),RangeError);}assert.equal(m.read(0,8),0x123456789abcdef0n);});
test('raw C exports reject invalid widths, alignment and offsets',async()=>{const {e,m}=await make();for(const [o,w,a] of [[0,0,0],[0,3,0],[0,9,0],[0,-1,0],[0,4,2],[-1,8,0],[-4,8,0],[m.size,1,0]]){assert.equal(e.empire_mem_access_ok(o,w,a),0);assert.equal(e.empire_mem_write(o,w,a,1n),0);assert.equal(e.empire_mem_read(o,w,a),0n);}});
test('checked JS prevents numeric coercion, overflow and truncation',async()=>{const {m}=await make();for(const o of [-1,0x100000000,NaN,Infinity,1.5,'0'])assert.throws(()=>m.read(o,1),RangeError);for(const w of widths){assert.throws(()=>m.write(0,w,-1n),RangeError);assert.throws(()=>m.write(0,w,max(w)+1n),RangeError);assert.throws(()=>m.write(0,w,1),TypeError);}assert.throws(()=>m.read(0,4,1),TypeError);});
test('raw narrow writes reject overflow without partial mutation',async()=>{const {e,m}=await make();m.write(0,8,0xfedcba9876543210n);for(const w of [1,2,4])assert.equal(e.empire_mem_write(0,w,0,max(w)+1n),0);assert.equal(m.read(0,8),0xfedcba9876543210n);});
test('reset clears first and last bytes; instances isolated',async()=>{const {m}=await make(),{m:b}=await make();m.write(0,8,max(8));m.write(m.size-8,8,max(8));assert.equal(b.read(0,8),0n);m.reset();assert.equal(m.read(0,8),0n);assert.equal(m.read(m.size-8,8),0n);});
test('deterministic mixed-width differential test against DataView (1024 operations)',async()=>{const {m}=await make();const ref=new DataView(new ArrayBuffer(m.size));let seed=0x12345678;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};const get={1:'getUint8',2:'getUint16',4:'getUint32',8:'getBigUint64'};const set={1:'setUint8',2:'setUint16',4:'setUint32',8:'setBigUint64'};for(let i=0;i<1024;i++){const w=widths[i%4],off=rng()%(m.size-w+1);const v=((BigInt(rng())<<32n)|BigInt(rng()))&max(w);m.write(off,w,v);ref[set[w]](off,w===8?v:Number(v),false);assert.equal(m.read(off,w),BigInt(ref[get[w]](off,false)));const r=widths[(i+1)%4],p=Math.min(off,m.size-r);assert.equal(m.read(p,r),BigInt(ref[get[r]](p,false)));}for(let i=0;i<m.size;i++)assert.equal(m.read(i,1),BigInt(ref.getUint8(i)));});
