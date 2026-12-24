import { PAGE } from './virtual-memory.mjs';
import { Dispatcher } from './dispatch.mjs';
import { loadSyntheticElf } from './elf-loader.mjs';

// Two marker records, no machine instructions. PET1 occupies ELF padding.
export function syntheticImage() {
  const bytes = new Uint8Array(0x204);
  const v = new DataView(bytes.buffer);
  bytes.set([0x7f, 69, 76, 70, 2, 2, 1]);
  v.setUint32(12, 0x50455431);
  v.setUint16(16, 2);
  v.setUint16(18, 21);
  v.setUint32(20, 1);
  v.setBigUint64(24, BigInt(PAGE));
  v.setBigUint64(32, 64n);
  v.setUint16(52, 64);
  v.setUint16(54, 56);
  v.setUint16(56, 2);
  function segment(p, flags, offset, address, length, size) {
    v.setUint32(p, 1);
    v.setUint32(p + 4, flags);
    [offset, address, address, length, size, 256].forEach((x, i) =>
      v.setBigUint64(p + 8 + i * 8, BigInt(x)));
  }
  segment(64, 5, 256, PAGE, 8, PAGE);
  segment(120, 6, 512, PAGE * 2, 4, PAGE * 2);
  v.setUint32(256, 0x54455354);
  v.setUint32(260, 0x4c454146);
  v.setUint32(512, 41);
  return bytes;
}

export function contextImage() {
  const bytes = new Uint8Array(0x224);
  bytes.set(syntheticImage());
  const v = new DataView(bytes.buffer);
  v.setUint32(12, 0x50455432);
  v.setBigUint64(24, 0x20000n);
  v.setUint16(56, 3);
  v.setBigUint64(152, 0x24n);
  v.setUint32(176, 7);
  v.setUint32(180, 4);
  [0x220, 0x20020, 0x20020, 4, 16, 16].forEach((x, i) =>
    v.setBigUint64(184 + i * 8, BigInt(x)));
  v.setUint32(0x200, PAGE);
  v.setUint32(0x204, 0x20010);
  v.setUint32(0x210, 41);
  v.setUint32(0x220, 1);
  return bytes;
}

// One page: 8 bytes RX, a gap, then 4 initialized bytes and 12 BSS bytes.
export function importImage() {
  const bytes = new Uint8Array(0x240);
  bytes.set(syntheticImage());
  const v = new DataView(bytes.buffer);
  v.setUint32(12, 0x50455433);
  v.setUint16(56, 3);
  v.setBigUint64(104, 8n);
  v.setBigUint64(136, 0x10100n);
  v.setBigUint64(144, 0x10100n);
  v.setBigUint64(160, 16n);
  v.setUint32(176, 0x60000001);
  v.setUint32(180, 4);
  v.setBigUint64(184, 0x210n);
  v.setBigUint64(208, 20n);
  v.setBigUint64(216, 20n);
  bytes.set(new TextEncoder().encode('demoMath'), 0x210);
  v.setUint32(0x220, 0xf0000001);
  return bytes;
}

export function runElfProbe() {
  const checks = [];
  function verify(name, condition) {
    if (!condition) throw new Error(name);
    checks.push(name);
  }
  function denied(name, action, reason) {
    try { action(); } catch (error) { verify(name, error.message === reason); return; }
    throw new Error(name);
  }
  const image = syntheticImage();
  const start = performance.now();
  const { memory: m, entry, segments } = loadSyntheticElf(image);
  const loadMs = performance.now() - start;
  const data = segments[1].address, boundary = data + PAGE;
  const initial = m.stats;
  verify('segments', m.read32(entry) === 0x54455354 && m.read32(data) === 41);
  verify('zero-fill', m.read(data + 4, 2 * PAGE - 4).every(x => x === 0));
  verify('lazy-bss', m.stats.residentBytes === 2 * PAGE);
  denied('code-write', () => m.write32(entry, 0), 'permission denied');
  const d = new Dispatcher(m);
  denied('data-execute', () => d.call(data), 'permission denied');
  denied('unknown-target', () => d.call(entry), 'missing or stale function');
  d.register(entry + 4, ({ registers }) => {
    registers[2] = 0;
    return registers[3] + 1;
  });
  d.register(entry, frame => {
    frame.registers[2] = 19;
    const value = d.call(entry + 4, m.read32(data));
    verify('restore', d.current === frame && frame.registers[2] === 19);
    return value;
  });
  verify('nested-call', d.call(entry) === 42 && d.depth === 0);
  const ppu = m.createReservation(), spu = m.createReservation();
  const word = ppu.load32(data);
  const line = spu.getLine(data);
  line[3]++;
  verify('spu-put', word === 41 && spu.putLine(data,line) && m.read32(data) === 42);
  verify('ppu-conflict', !ppu.store32(data,99) && ppu.load32(data) === 42);
  spu.getLine(data);
  verify('ppu-retry', ppu.store32(data,43) && !spu.putLine(data,line) && m.read32(data) === 43);
  m.write32(boundary - 2, 0x12345678);
  const peak = m.stats;
  verify('cross-page', m.read32(boundary - 2) === 0x12345678 && peak.residentBytes === 3 * PAGE);
  m.protect(boundary, 'r');
  denied('protected-tail', () => m.write32(boundary - 2, 0), 'permission denied');
  verify('no-partial-write', m.read32(boundary - 2) === 0x12345678);
  const begin = performance.now();
  let checksum = 0;
  for (let i = 0; i < 8192; i++) {
    const a = data + 4 * i;
    m.write32(a, i);
    checksum += m.read32(a);
  }
  const elapsedMs = performance.now() - begin;
  verify('checksum', checksum === 33550336);
  for (const a of [boundary, data, entry]) m.unmap(a);
  verify('release', m.stats.mappedBytes === 0 && m.stats.residentBytes === 0);
  denied('after-release', () => d.call(entry), 'unmapped');
  denied('truncated', () => loadSyntheticElf(image.slice(0, -1)), 'invalid segment bounds');
  const ext = loadSyntheticElf(contextImage());
  const threads = new Dispatcher(ext.memory, 64, {gprBits:64});
  const a = ext.createThread(0), b = ext.createThread(1);
  verify('opd', ext.entry === 0x20000 && ext.code === PAGE);
  verify('tls-zero', ext.memory.read(a.tls + 4, 12).every(x => x === 0));
  threads.register(ext.code, ({registers: r}, mem) => {
    const local = mem.read32(Number(r[13]));
    mem.write32(Number(r[13]), local + 1);
    return r[3] + BigInt(mem.read32(Number(r[2])) + local);
  });
  verify('toc', threads.call(ext.code, 0, a) === 42n);
  verify('tls-isolation', threads.call(ext.code, 0, a) === 43n &&
    threads.call(ext.code, 0, b) === 42n);
  verify('gpr64', threads.call(ext.code, 1n << 60n, b) === (1n << 60n) + 43n);
  for (const addr of [a.tls, b.tls, PAGE, data, boundary]) ext.memory.unmap(addr);
  verify('context-release', ext.memory.stats.mappedBytes === 0);
  const image3 = loadSyntheticElf(importImage(), PAGE);
  const vm = image3.memory, dispatch = new Dispatcher(vm);
  verify('shared-page', vm.stats.residentBytes === PAGE && vm.read32(0x10104) === 0);
  denied('region-gap', () => vm.read32(PAGE+8), 'unmapped');
  denied('region-write', () => vm.write32(PAGE,0), 'permission denied');
  denied('region-execute', () => dispatch.call(0x10100), 'permission denied');
  denied('missing-nid', () => dispatch.link(image3.imports), 'missing imports: demoMath:0xf0000001');
  dispatch.register(PAGE+4, ({registers}) => registers[3]+1);
  dispatch.exportFunction('demoMath',0xf0000001,PAGE+4);
  const invoke = dispatch.link(image3.imports);
  dispatch.register(image3.entry, frame => {
    vm.write32(0x10104, invoke(0, vm.read32(0x10100)));
    verify('import-return', dispatch.current === frame);
    return vm.read32(0x10104);
  });
  verify('linked-nid', dispatch.call(image3.entry) === 42 && dispatch.depth === 0);
  dispatch.invalidate(PAGE+4);
  denied('invalidated-nid', () => invoke(0), 'stale import demoMath:0xf0000001');
  vm.unmap(PAGE);
  return { scope: 'synthetic-only', checks, initial, peak, final: m.stats,
    loadMs, pairs: 8192, elapsedMs, checksum };
}
