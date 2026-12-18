import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE, VirtualMemory } from '../web/virtual-memory.mjs';
import { TEXTURE_RGBA } from '../web/gpu-scene.mjs';
import { readTexture, fifoTexture, textureBank } from '../web/texture-memory.mjs';
import { sceneFIFO } from '../web/rsx-plan.mjs';
import { renderProbe } from '../web/gpu.mjs';

test('ARGB across pages matches reference and isolates snapshots', () => {
  const bank = textureBank();
  const before = fifoTexture(bank, 0);
  bank.memory.write32(bank.base + 12, 0x8000ffff);
  assert.deepEqual(before, TEXTURE_RGBA);
  assert.deepEqual([...fifoTexture(bank, 0).slice(12)], [0,255,255,128]);
  assert.deepEqual([...fifoTexture(bank, 16).slice(12)], [255,0,255,255]);
});

test('RGBA rows ignore padding and work on read-only pages', () => {
  const m = new VirtualMemory();
  m.map(PAGE,PAGE);
  m.write32(PAGE,0x01020304);
  m.write32(PAGE+4,0xffffffff);
  m.write32(PAGE+8,0x05060708);
  m.protect(PAGE,'r');
  assert.deepEqual([...readTexture(m,{address:PAGE,width:1,height:2,pitch:8})],[1,2,3,4,5,6,7,8]);
});

test('unmapping stops upload before requesting a GPU', async () => {
  const bank = textureBank();
  bank.memory.unmap(2*PAGE);
  let requested = false;
  await assert.rejects(renderProbe({requestAdapter(){requested=true;}}, sceneFIFO(), bank), /unmapped/);
  assert.equal(requested,false);
  bank.memory.map(2*PAGE,PAGE);
  assert.deepEqual([...fifoTexture(bank,0).slice(8)], Array(8).fill(0));
});

test('reject invalid layouts, overflows and unknown slots', () => {
  const bank = textureBank();
  for (const item of [{width:0},{height:2049},{pitch:7},{address:0xffffffff},
    {address:-1},{pitch:NaN},{format:'unknown'}])
    assert.throws(()=>readTexture(bank.memory,{address:bank.base,width:2,height:2,...item}));
  assert.throws(()=>fifoTexture(bank,4), /slot/);
});
