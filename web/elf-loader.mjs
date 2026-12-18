import { PAGE, VirtualMemory } from './virtual-memory.mjs';

const modes = new Map([[4, 'r'], [5, 'rx'], [6, 'rw']]);
function requireField(valid, reason) {
  if (!valid) throw new Error(reason);
}

// Strict laboratory subset. No file picker, imports, relocations or native execution.
export function loadSyntheticElf(bytes, budget = 64 * 1024 * 1024) {
  requireField(bytes instanceof Uint8Array && bytes.length >= 64, 'short header');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u64 = offset => {
    const value = v.getBigUint64(offset);
    requireField(value <= BigInt(Number.MAX_SAFE_INTEGER), 'unsafe integer');
    return Number(value);
  };
  const extended = v.getUint32(12) === 0x50455432;
  requireField(v.getUint32(0) === 0x7f454c46 && v.getUint8(4) === 2 &&
    v.getUint8(5) === 2 && v.getUint8(6) === 1 && (extended || v.getUint32(12) === 0x50455431),
    'expected synthetic ELF64-BE PET1 or PET2');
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
    requireField(address % PAGE === 0 && size % PAGE === 0, 'partial page');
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
  for (const s of segments) memory.map(s.address, s.size);
  for (const s of segments) {
    if (s.fileSize) memory.write(s.address, bytes.subarray(s.offset, s.offset + s.fileSize));
    // Untouched bytes are already zero, including entire lazy BSS pages.
    for (let a = s.address; a < s.address + s.size; a += PAGE) memory.protect(a, s.mode);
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
