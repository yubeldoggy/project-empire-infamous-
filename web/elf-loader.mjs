import { PAGE, VirtualMemory } from './virtual-memory.mjs';

const modes = new Map([[4, 'r'], [5, 'rx'], [6, 'rw']]);
function requireField(valid, reason) {
  if (!valid) throw new Error(reason);
}

// PET3 uses private import records, not the PS3 PRX format.
function mapRegions(memory, segments, budget) {
  const pages = new Map();
  let previousEnd = 0;
  for (const s of [...segments].sort((a,b) => a.address - b.address)) {
    requireField(s.address >= previousEnd, 'segment overlap');
    previousEnd = s.address + s.size;
    for (let base = s.address - s.address % PAGE; base < previousEnd; base += PAGE) {
      if (!pages.has(base)) pages.set(base, []);
      requireField(pages.size * PAGE <= budget, 'image exceeds budget');
      pages.get(base).push({start:Math.max(0,s.address-base),
        end:Math.min(PAGE,previousEnd-base), mode:s.mode});
    }
  }
  for (const base of pages.keys()) memory.map(base, PAGE);
  return pages;
}

export function loadSyntheticElf(bytes, budget = 64 * 1024 * 1024) {
  requireField(bytes instanceof Uint8Array && bytes.length >= 64, 'short header');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u64 = offset => {
    const value = v.getBigUint64(offset);
    requireField(value <= BigInt(Number.MAX_SAFE_INTEGER), 'unsafe integer');
    return Number(value);
  };
  const extended = v.getUint32(12) === 0x50455432;
  const partial = v.getUint32(12) === 0x50455433;
  const imports = [];
  requireField(v.getUint32(0) === 0x7f454c46 && v.getUint8(4) === 2 &&
    v.getUint8(5) === 2 && v.getUint8(6) === 1 && (partial || extended || v.getUint32(12) === 0x50455431),
    'expected synthetic ELF64-BE PET1, PET2 or PET3');
  requireField(v.getUint16(16) === 2 && v.getUint16(18) === 21 && v.getUint32(20) === 1 &&
    v.getUint16(52) === 64 && v.getUint16(54) === 56, 'unsupported layout');
  const entry = u64(24), table = u64(32), count = v.getUint16(56);
  requireField(count > 0 && count <= 128 && table >= 64 &&
    table <= bytes.length - count * 56, 'invalid header table');
  const segments = [];
  const memory = new VirtualMemory(budget);
  let total = 0, tls;
  for (let i = 0; i < count; i++) {
    const p = table + 56 * i;
    const mode = modes.get(v.getUint32(p + 4));
    const type = v.getUint32(p);
    if (partial && type === 0x60000001) {
      const start = u64(p+8), length = u64(p+32);
      requireField(!imports.length && mode === 'r' && length > 0 && length <= 20*256 &&
        length % 20 === 0 && start >= table + count*56 && start <= bytes.length-length &&
        u64(p+40) === length, 'invalid import table');
      for (let at = start; at < start+length; at += 20) {
        const name = bytes.subarray(at,at+16);
        const zero = name.indexOf(0);
        const library = String.fromCharCode(...name.subarray(0,zero));
        requireField(zero > 0 && name.subarray(zero).every(x => x === 0) &&
          /^[A-Za-z_][A-Za-z0-9_]*$/.test(library), 'invalid import library');
        imports.push(Object.freeze({library,nid:v.getUint32(at+16)}));
      }
      continue;
    }
    requireField((type === 1 || (extended && type === 7)) && mode, 'unsupported segment or permissions');
    const offset = u64(p + 8), address = u64(p + 16);
    const fileSize = u64(p + 32), size = u64(p + 40), align = u64(p + 48);
    requireField(size > 0 && size <= 2 ** 32 - address && fileSize <= size &&
      offset <= bytes.length - fileSize, 'invalid segment bounds');
    requireField(align <= 1 || ((BigInt(align) & (BigInt(align) - 1n)) === 0n &&
      offset % align === address % align), 'invalid alignment');
    if (type === 7) {
      requireField(!tls && mode === 'r' && size <= PAGE && align <= PAGE &&
        address % (align || 1) === 0, 'invalid TLS');
      tls = { address, size, fileSize, offset };
      continue;
    }
    requireField(partial || (address % PAGE === 0 && size % PAGE === 0), 'partial page');
    total += size;
    requireField(total <= budget, 'image exceeds budget');
    segments.push({ address, size, offset, fileSize, mode });
  }
  const contains = (addr, length, mode) => segments.find(s => s.mode === mode &&
    addr >= s.address && addr + length <= s.address + s.fileSize);
  let code = entry, toc;
  if (extended) {
    const data = contains(entry, 8, 'rw');
    requireField(data && entry % 8 === 0, 'invalid OPD');
    const pos = data.offset + (entry - data.address);
    code = v.getUint32(pos);
    toc = v.getUint32(pos + 4);
    requireField(toc % 4 === 0 && contains(toc, 4, 'rw'), 'invalid TOC');
    requireField(tls && segments.some(s => s.mode === 'rw' && tls.address >= s.address &&
      tls.address + tls.size <= s.address + s.size &&
      tls.offset - s.offset === tls.address - s.address &&
      tls.offset + tls.fileSize <= s.offset + s.fileSize), 'invalid TLS template');
  }
  requireField(code % 4 === 0 && contains(code, 4, 'rx'), 'invalid entry');
  // Private address space: reject overlaps and reserved ranges before copying.
  const pages = partial ? mapRegions(memory, segments, budget) : null;
  if (!pages) for (const s of segments) memory.map(s.address, s.size);
  for (const s of segments) {
    if (s.fileSize) memory.write(s.address, bytes.subarray(s.offset, s.offset + s.fileSize));
    // Untouched bytes are already zero, including entire lazy BSS pages.
    if (!pages) for (let a = s.address; a < s.address + s.size; a += PAGE) memory.protect(a, s.mode);
  }
  if (pages) {
    for (const [base, ranges] of pages) memory.sealPage(base, ranges);
    return {memory, entry, segments, imports:Object.freeze(imports)};
  }
  if (!extended) return { memory, entry, segments };
  const template = new Uint8Array(bytes.subarray(tls.offset, tls.offset + tls.fileSize));
  function createThread(slot) {
    requireField(Number.isInteger(slot) && slot >= 0 && slot < 16, 'invalid TLS slot');
    const base = 0x10f00000 + slot * PAGE;
    memory.map(base, PAGE, 'rw', 'tls');
    try {
      if (template.length) memory.write(base, template);
    } catch (error) {
      memory.unmap(base);
      throw error;
    }
    return Object.freeze({ toc, tls: base });
  }
  return { memory, entry, segments, code, toc, createThread };
}
