import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSyntheticElf } from '../web/elf-loader.mjs';
import { syntheticImage, runElfProbe } from '../web/elf-probe.mjs';
import { PAGE } from '../web/virtual-memory.mjs';
import { chainImage } from '../web/ppu-chain.mjs';

test('el ELF de la cadena mantiene p_memsz y separa código, TOC y TLS',()=>{
  const code=Uint8Array.from({length:76},(_,i)=>i);
  const image=loadSyntheticElf(chainImage(code,0x80000000,3));
  const {memory}=image;
  const thread=image.createThread(0);
  assert.equal(image.code,PAGE);
  assert.equal(image.segments[0].size,PAGE);
  assert.deepEqual(memory.read(image.code,76),code);
  assert.throws(()=>memory.write32(image.code,1),/permission/);
  assert.equal(memory.read32(thread.toc),0x80000000);
  assert.equal(memory.read32(thread.tls),3);
  assert.equal(memory.read32(thread.toc+4),0);
  memory.releaseAll();
});

test('el programa encadenado rechaza un segmento de longitud inesperada',()=>{
  for(const length of [75,77]) assert.throws(()=>chainImage(new Uint8Array(length),0,0),/Longitud/);
});

test('synthetic load, dispatch, memory and release', () => {
  const report = runElfProbe();
  assert.equal(report.checks.length, 32);
  for (const name of ['gpr64','spu-put','ppu-conflict','ppu-retry'])
    assert.ok(report.checks.includes(name));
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
