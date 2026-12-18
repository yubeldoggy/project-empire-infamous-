import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSyntheticElf } from '../web/elf-loader.mjs';
import { syntheticImage, runElfProbe } from '../web/elf-probe.mjs';
import { PAGE } from '../web/virtual-memory.mjs';

test('synthetic load, dispatch, memory and release', () => {
  const report = runElfProbe();
  assert.equal(report.checks.length, 20);
  assert.equal(report.checksum, 33550336);
  assert.equal(report.initial.mappedBytes, 3 * PAGE);
});

test('input subview is copied and read-only data stays protected', () => {
  const image = syntheticImage();
  const bytes = new Uint8Array(image.length + 8).subarray(8);
  bytes.set(image);
  new DataView(bytes.buffer, 8).setUint32(124, 4);
  const { memory } = loadSyntheticElf(bytes);
  bytes.fill(0);
  assert.equal(memory.read32(2 * PAGE), 41);
  assert.throws(() => memory.write32(2 * PAGE, 1), /permission/);
});

test('budget limits the full image including BSS', () => {
  assert.throws(() => loadSyntheticElf(syntheticImage(), PAGE * 2), /budget/);
});

for (const [name, field, offset, value, expected] of [
  ['missing marker', 'setUint32', 12, 0, /PET1/],
  ['wrong endian', 'setUint8', 5, 1, /ELF64/],
  ['wrong machine', 'setUint16', 18, 3, /layout/],
  ['table truncation', 'setUint16', 56, 10, /table/],
  ['unsafe 64-bit offset', 'setBigUint64', 72, 2n ** 53n, /unsafe/],
  ['segment beyond input', 'setBigUint64', 128, 513n, /bounds/],
  ['address overflow', 'setBigUint64', 136, 0xffff0000n, /bounds/],
  ['partial page', 'setBigUint64', 160, 4096n, /partial/],
  ['incongruent alignment', 'setBigUint64', 112, 65536n, /alignment/],
  ['non-power-of-two alignment', 'setBigUint64', 112, 3n, /alignment/],
  ['segment overlap', 'setBigUint64', 136, 65536n, /overlap/],
  ['reserved memory', 'setBigUint64', 136, 0n, /reserved/],
  ['write and execute', 'setUint32', 68, 7, /permissions/],
  ['unsupported TLS', 'setUint32', 120, 7, /unsupported/],
  ['entry in data', 'setBigUint64', 24, 131072n, /entry/],
  ['entry outside initialized code', 'setBigUint64', 24, 65544n, /entry/],
]) {
  test('ELF rejects ' + name, () => {
    const bytes = syntheticImage();
    new DataView(bytes.buffer)[field](offset, value);
    assert.throws(() => loadSyntheticElf(bytes), expected);
  });
}
