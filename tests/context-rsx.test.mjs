import test from 'node:test';
import assert from 'node:assert/strict';
import { contextImage, runElfProbe } from '../web/elf-probe.mjs';
import { loadSyntheticElf } from '../web/elf-loader.mjs';
import { PAGE } from '../web/virtual-memory.mjs';
import { indexedPlan, sceneCommands } from '../web/rsx-plan.mjs';

test('PET2 resolves descriptor and preserves a private TLS template', () => {
  const bytes = contextImage();
  const ext = loadSyntheticElf(bytes);
  bytes.fill(0);
  const a = ext.createThread(0);
  assert.equal(ext.memory.read32(a.tls), 1);
  assert.equal(ext.memory.read32(a.toc), 41);
  assert.throws(() => ext.createThread(0), /overlap/);
  assert.throws(() => ext.createThread(16), /slot/);
  ext.memory.write32(a.tls, 88);
  ext.memory.unmap(a.tls);
  assert.equal(ext.memory.read32(ext.createThread(0).tls), 1);
  assert.ok(runElfProbe().checks.includes('tls-isolation'));
});

test('failed TLS allocation rolls back its page', () => {
  const ext = loadSyntheticElf(contextImage(), 3 * PAGE);
  ext.createThread(0);
  const before = ext.memory.stats;
  assert.throws(() => ext.createThread(1), /budget/);
  assert.deepEqual(ext.memory.stats, before);
});

for (const [name, offset, value, error] of [
  ['unaligned OPD', 28, 0x20004, /OPD/],
  ['code in data', 512, 0x20000, /entry/],
  ['TOC in code', 516, 0x10000, /TOC/],
  ['missing template', 176, 2, /unsupported/],
  ['inconsistent TLS offset', 188, 0x210, /template/],
  ['excess TLS', 220, 65537, /TLS/],
]) test(name, () => {
  const bytes = contextImage();
  new DataView(bytes.buffer).setUint32(offset, value);
  assert.throws(() => loadSyntheticElf(bytes), error);
});

test('RSX indexed triangles preserve submission order', () => {
  assert.deepEqual(indexedPlan(sceneCommands(), 9), [{first:0,count:3},{first:3,count:6}]);
});
test('RSX rejects invalid state, ranges and unsupported methods', () => {
  const c = sceneCommands();
  for (const bad of [c.slice(1),c.slice(0,3),[c[0],c[0]],[[0,0]],
    [c[0],[0x1824,0],c[3]],[c[0],[0x1824,0xffffffff],c[3]]])
    assert.throws(() => indexedPlan(bad,9));
  assert.throws(() => indexedPlan(c,8), /range/);
});
