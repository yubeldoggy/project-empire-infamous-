import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {openArchive} from '../web/psarc.mjs';
import {ReadOnlyVFS} from '../web/vfs.mjs';
import {fifoPlan, sceneFIFO} from '../web/rsx-plan.mjs';

function archiveBytes() {
  const packed = deflateSync(new Uint8Array(65536).fill(42));
  const toc = 98, offset = toc + 2;
  const bytes = new Uint8Array(offset + packed.length + 3);
  const v = new DataView(bytes.buffer);
  [0x50534152, 0x10003, 0x7a6c6962, toc, 30, 2, 65536, 3]
    .forEach((n,i) => v.setUint32(i*4,n));
  v.setUint32(53,2);
  v.setUint32(58,toc);
  v.setUint32(78,1);
  v.setUint32(83,65539);
  v.setUint32(88,offset);
  v.setUint16(92,2);
  v.setUint16(94,packed.length);
  v.setUint16(96,3);
  bytes.set([97,10], toc);
  bytes.set(packed,offset);
  bytes.set([1,2,3],offset+packed.length);
  return bytes;
}
const mount = bytes => new ReadOnlyVFS([{path:'test.psarc',blob:new Blob([bytes])}]);
const open = bytes => openArchive(mount(bytes),'test.psarc');

test('PSARC index skips payload and seeks to raw tail',async()=>{
  const bytes = archiveBytes(), vfs = mount(bytes);
  const reads = [], read = vfs.read.bind(vfs);
  vfs.read = (path,p,n) => { reads.push([p,n]); return read(path,p,n); };
  const a = await openArchive(vfs,'test.psarc');
  assert.equal(a.count,2);
  assert.equal(a.blocks,3);
  assert.equal(a.stat(1).length,65539);
  assert.deepEqual(reads,[[0,32],[32,66]]);
  assert.deepEqual([...await a.read(1,65537,2)],[2,3]);
  assert.deepEqual(reads[2],[bytes.length-2,2]);
});
test('PSARC reads across zlib and raw blocks',async()=>{
  const a = await open(archiveBytes());
  assert.deepEqual([...await a.read(1,65534,5)],[42,42,1,2,3]);
  assert.equal((await a.read(1,65539,0)).length,0);
  await assert.rejects(a.read(1,65539,1),/range/);
  await assert.rejects(a.read(2,0,1),/entry/);
});
test('PSARC zero size denotes a full uncompressed block',async()=>{
  const bytes = new Uint8Array(100+65536+3);
  bytes.set(archiveBytes().slice(0,100));
  new DataView(bytes.buffer).setUint16(94,0);
  bytes[100+65535] = 77;
  assert.deepEqual([...await (await open(bytes)).read(1,65535,2)],[77,0]);
});
test('PSARC corrupt compressed payload is detected on demand',async()=>{
  const bytes = archiveBytes();
  bytes[100] = 0;
  const a = await open(bytes);
  await assert.rejects(a.read(1,0,1));
});
test('PSARC rejects malformed offsets, truncated payloads and unsupported codecs',async()=>{
  for (const [p,value] of [[0,0],[4,0],[8,0],[12,99],[16,8],[20,100001],[24,1],[28,4],[78,999],[88,1]]) {
    const bytes = archiveBytes();
    new DataView(bytes.buffer).setUint32(p,value);
    await assert.rejects(open(bytes));
  }
  await assert.rejects(open(archiveBytes().slice(0,-1)),/truncated/);
  await assert.rejects(open(archiveBytes().slice(0,31)),/header/);
});
const plan = b => fifoPlan(b,7,9);
test('FIFO mixes direct and indexed triangles',()=>{
  const base = plan(sceneFIFO()), alt = plan(sceneFIFO(true));
  assert.deepEqual(base.draws,[{first:0,count:3,indexed:false},{first:3,count:6,indexed:true}]);
  assert.deepEqual(base.clear,[0,0,0,1]);
  assert.ok(base.depth && !alt.depth);
  assert.equal(alt.texture,16);
  assert.deepEqual(alt.clear.map(x=>x*255),[32,64,96,255]);
});
test('FIFO repeated method packet stays on one method',()=>{
  const original = sceneFIFO();
  const bytes = new Uint8Array(original.length-4);
  bytes.set(original.slice(0,36));
  const v = new DataView(bytes.buffer);
  v.setUint32(36,0x40081824);
  v.setUint32(40,0x02000000);
  bytes.set(original.slice(48),44);
  assert.equal(plan(bytes).draws.filter(x=>x.indexed).length,2);
});
test('FIFO rejects invalid packet sizes, jumps, ranges and partial clears',()=>{
  for (const [p,value] of [[0,0],[0,0x20000000],[0,0x1ffc0000],[8,1],[16,2],[24,32],[40,0x02000006],[48,0x05000004]]) {
    const b=sceneFIFO();
    new DataView(b.buffer).setUint32(p,value);
    assert.throws(()=>plan(b));
  }
  for (const bytes of [sceneFIFO().slice(0,-1),sceneFIFO().slice(0,-4),new Uint8Array(16388)])
    assert.throws(()=>plan(bytes));
});
