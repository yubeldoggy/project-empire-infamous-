// Checked host facade for the synthetic memory API. All values are unsigned BigInt.
export function createGuestMemory(e) {
  if (e.empire_memory_api_version?.() !== 1) throw new Error('Memory API incompatible');
  const size = e.empire_memory_size() >>> 0;
  const base = e.empire_memory_ptr() >>> 0;
  if (!size || base + size > e.memory.buffer.byteLength) throw new RangeError('Invalid arena');
  function check(offset, width, aligned) {
    if (!Number.isInteger(offset) || offset < 0 || offset > 0xffffffff)
      throw new RangeError('Invalid guest offset');
    if (![1, 2, 4, 8].includes(width)) throw new RangeError('Invalid access width');
    if (typeof aligned !== 'boolean') throw new TypeError('aligned must be boolean');
    if (!e.empire_mem_access_ok(offset, width, Number(aligned))) throw new RangeError('Guest access fault');
  }
  return Object.freeze({
    size,
    read(offset, width, aligned = false) {
      check(offset, width, aligned);
      return BigInt.asUintN(64, e.empire_mem_read(offset, width, Number(aligned)));
    },
    write(offset, width, value, aligned = false) {
      check(offset, width, aligned);
      if (typeof value !== 'bigint') throw new TypeError('Use BigInt for guest values');
      if (value < 0n || value >= (1n << BigInt(width * 8))) throw new RangeError('Value does not fit');
      if (e.empire_mem_write(offset, width, Number(aligned), value) !== 1) throw new Error('Guest write failed');
    },
    reset() { e.empire_reset(); },
  });
}
