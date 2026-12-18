import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE } from '../web/virtual-memory.mjs';
import { Dispatcher } from '../web/dispatch.mjs';
import { importImage } from '../web/elf-probe.mjs';
import { loadSyntheticElf } from '../web/elf-loader.mjs';

function load(changes = [], budget = PAGE) {
  const bytes = importImage();
  const v = new DataView(bytes.buffer);
  for (const [offset, value] of changes) v.setBigUint64(offset, BigInt(value));
  return loadSyntheticElf(bytes, budget);
}

test('shared page: RX, inaccessible gap, RW and BSS', () => {
  const {memory:m} = load();
  assert.equal(m.stats.mappedBytes,PAGE);
  assert.equal(m.read32(PAGE+256),41);
  assert.ok(m.read(PAGE+260,12).every(x=>x===0));
  assert.throws(()=>m.read(PAGE+7,2),/unmapped/);
  assert.throws(()=>m.read(PAGE+272,1),/unmapped/);
  assert.throws(()=>m.protect(PAGE,'rw'),/sealed/);
  assert.throws(()=>m.executionToken(PAGE+256),/permission/);
  assert.throws(()=>m.write32(PAGE,0),/permission/);
});

test('adjacent RW and RX allow a read but reject the entire mixed write', () => {
  const {memory:m} = load([[24,PAGE+16],[80,PAGE+16],[112,4],[136,PAGE]]);
  m.write32(PAGE+12,0xffffffff);
  const before = m.read(PAGE+14,4);
  assert.throws(()=>m.write32(PAGE+14,0),/permission/);
  assert.deepEqual(m.read(PAGE+14,4),before);
});

test('partial segment across pages charges both and checks final byte', () => {
  const edits = [[136,2*PAGE-2],[168,2]];
  assert.throws(()=>load(edits),/budget/);
  const {memory:m} = load(edits,2*PAGE);
  assert.equal(m.read32(2*PAGE-2),41);
  assert.equal(m.stats.residentBytes,2*PAGE);
  m.write32(2*PAGE+10,0x12345678);
  assert.throws(()=>m.write32(2*PAGE+11,0),/unmapped/);
  assert.equal(m.read32(2*PAGE+10),0x12345678);
});

test('overlap with zero-fill and invalid alignment are rejected', () => {
  assert.throws(()=>load([[104,257]]),/overlap/);
  assert.throws(()=>load([[136,PAGE+255]]),/alignment/);
});
test('execution requires four permitted bytes', () => {
  const {memory:m} = load([[96,6],[104,6]]);
  assert.throws(()=>m.executionToken(PAGE+4),/unmapped/);
});
test('import table validates record length, name and bounds', () => {
  assert.throws(()=>load([[208,19]]),/import table/);
  assert.throws(()=>load([[184,565]]),/import table/);
  assert.throws(()=>load([[528,0]]),/library/);
});
test('library namespaces distinguish equal unsigned NIDs', () => {
  const {memory,imports} = load();
  const d = new Dispatcher(memory), nid = imports[0].nid;
  d.register(PAGE,()=>11);
  d.register(PAGE+4,()=>22);
  d.exportFunction('demoMath',nid,PAGE);
  d.exportFunction('other',nid,PAGE+4);
  assert.throws(()=>d.exportFunction('other',nid,PAGE),/duplicate/);
  assert.throws(()=>d.exportFunction('other',-1,PAGE),/invalid/);
  const call = d.link([...imports,{library:'other',nid}]);
  assert.equal(call(0),11);
  assert.equal(call(1),22);
  assert.throws(()=>call(2),/slot/);
  d.invalidate(PAGE);
  d.register(PAGE,()=>33);
  d.exportFunction('demoMath',nid,PAGE);
  assert.throws(()=>call(0),/stale/);
  assert.equal(d.link(imports)(0),33);
});
test('failed link lists missing imports without calling any target', () => {
  const d = new Dispatcher(load().memory);
  assert.throws(()=>d.link([{library:'a',nid:0},{library:'b',nid:1}]),
    /a:0x00000000, b:0x00000001/);
  assert.equal(d.depth,0);
});
test('nested import fault restores registers and stack', () => {
  const {memory,imports} = load();
  const d = new Dispatcher(memory);
  d.register(PAGE+4,({registers})=>{registers[2]=99;throw Error('fault');});
  d.exportFunction('demoMath',imports[0].nid,PAGE+4);
  const call = d.link(imports);
  d.register(PAGE, frame=>{
    assert.throws(()=>call(0),/fault/);
    assert.equal(d.current,frame);
    return frame.registers[2];
  });
  assert.equal(d.call(PAGE,0,{toc:17,tls:0}),17);
  assert.equal(d.depth,0);
});
