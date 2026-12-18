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
  requireField(v.getUint32(0) === 0x7f454c46 && v.getUint8(4) === 2 &&
    v.getUint8(5) === 2 && v.getUint8(6) === 1 && v.getUint32(12) === 0x50455431,
    'expected synthetic ELF64-BE PET1');
  requireField(v.getUint16(16) === 2 && v.getUint16(18) === 21 && v.getUint32(20) === 1 &&
    v.getUint16(52) === 64 && v.getUint16(54) === 56, 'unsupported layout');
  const entry = u64(24), table = u64(32), count = v.getUint16(56);
  requireField(count > 0 && count <= 128 && table >= 64 &&
    table <= bytes.length - count * 56, 'invalid header table');
  const segments = [];
  const memory = new VirtualMemory(budget);
  let total = 0;
  for (let i = 0; i < count; i++) {
    const p = table + 56 * i;
    const mode = modes.get(v.getUint32(p + 4));
    requireField(v.getUint32(p) === 1 && mode, 'unsupported segment or permissions');
    const offset = u64(p + 8), address = u64(p + 16);
    const fileSize = u64(p + 32), size = u64(p + 40), align = u64(p + 48);
    requireField(size > 0 && size <= 2 ** 32 - address && fileSize <= size &&
      offset <= bytes.length - fileSize, 'invalid segment bounds');
    requireField(address % PAGE === 0 && size % PAGE === 0, 'partial page');
    requireField(align <= 1 || ((BigInt(align) & (BigInt(align) - 1n)) === 0n &&
      offset % align === address % align), 'invalid alignment');
    total += size;
    requireField(total <= budget, 'image exceeds budget');
    segments.push({ address, size, offset, fileSize, mode });
  }
  requireField(entry % 4 === 0 && segments.some(s => s.mode === 'rx' &&
    entry >= s.address && entry + 4 <= s.address + s.fileSize), 'invalid entry');
  // Private address space: reject overlaps and reserved ranges before copying.
  for (const s of segments) memory.map(s.address, s.size);
  for (const s of segments) {
    if (s.fileSize) memory.write(s.address, bytes.subarray(s.offset, s.offset + s.fileSize));
    // Untouched bytes are already zero, including entire lazy BSS pages.
    for (let a = s.address; a < s.address + s.size; a += PAGE) memory.protect(a, s.mode);
  }
  return { memory, entry, segments };
}
