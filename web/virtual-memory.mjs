export const PAGE = 65536;
const LIMIT = 2 ** 32;
const LINE = 128;
const reservations = [
  [0, PAGE, null],
  [0x10000000, 0x10010000, null], // main/RSX overlap, unresolved
  [0x10f00000, 0x11000000, 'tls'],
  [0xdf000000, 0xe0000000, 'callback'],
];

function checkRange(address, size) {
  if (!Number.isInteger(address) || address < 0 || !Number.isInteger(size) ||
      size <= 0 || size > LIMIT - address) throw new RangeError('invalid range');
}

// Wasm i32 arrives signed. PPU i64 must fit the guest address space before narrowing.
function guestWord(p) {
  if (typeof p === 'bigint') {
    if (p < 0n || p > 0xfffffffcn) throw new RangeError('invalid guest address');
    p = Number(p);
  } else {
    if (!Number.isInteger(p) || p < -0x80000000 || p >= LIMIT)
      throw new RangeError('invalid guest address');
    p = p >>> 0;
  }
  if (p % 4) throw new RangeError('unaligned guest word');
  return p;
}

function permissions(mode) {
  if (!['r', 'rw', 'rx'].includes(mode)) throw new Error('invalid permissions');
}

// Single-owner, synchronous prototype. Map entries describe full guest pages.
export class VirtualMemory {
  #pages = new Map();
  #resident = 0;
  #peak = 0;
  #reclaimed = 0;
  #failures = 0;
  #budget;
  #watches = new Map();

  constructor(budget = 64 * 1024 * 1024) {
    checkRange(0, budget);
    if (budget % PAGE) throw new RangeError('unaligned budget');
    this.#budget = budget;
  }

  get stats() {
    return { mappedBytes: this.#pages.size * PAGE, residentBytes: this.#resident,
      budgetBytes: this.#budget };
  }

  wasm32Imports() {
    return {
      read32: p => this.read32(guestWord(p)),
      write32: (p,v) => {
        if (!Number.isInteger(v) || v < -0x80000000 || v >= LIMIT)
          throw new RangeError('invalid wasm word');
        this.write32(guestWord(p),v >>> 0);
      }
    };
  }

  get usage() {
    return {...this.stats,peakBytes:this.#peak,reclaimedBytes:this.#reclaimed,
      budgetFailures:this.#failures,watchedPages:this.#watches.size};
  }

  // Zero-backed pages read identically without backing storage. Keep mappings,
  // permissions and watches intact. Never evict a destination of the pending write.
  #reclaim(required, chunks) {
    const excluded = new Set(chunks.map(c=>c.page));
    const candidates = [];
    for (const page of this.#pages.values()) {
      if (!page.bytes || excluded.has(page) || page.bytes.some(Boolean)) continue;
      candidates.push(page);
      if (candidates.length*PAGE >= required) break;
    }
    if (candidates.length*PAGE < required) return false;
    for (const page of candidates) page.bytes = null;
    this.#resident -= candidates.length*PAGE;
    this.#reclaimed += candidates.length*PAGE;
    return true;
  }

  // Only the owner of a completed session may discard all mappings.
  releaseAll() {
    const before = this.usage;
    for (const n of this.#pages.keys()) this.unmap(n*PAGE);
    return {before,after:this.usage};
  }

  map(address, size, mode = 'rw', owner = 'user') {
    checkRange(address, size);
    permissions(mode);
    if (address % PAGE || size % PAGE) throw new RangeError('unaligned mapping');
    if (!['user', 'tls', 'callback'].includes(owner)) throw new Error('invalid owner');
    for (const [start, end, role] of reservations) {
      if (address < end && start < address + size && owner !== role) throw new Error('reserved');
      if (owner === role && (address < start || address + size > end)) throw new Error('outside reservation');
    }
    const first = address / PAGE, end = first + size / PAGE;
    for (let i = first; i < end; i++) {
      if (this.#pages.has(i)) throw new Error('overlap');
    }
    for (let i = first; i < end; i++) {
      this.#pages.set(i, { mode, owner, bytes: null, token: Symbol() });
    }
  }

  // Seal a staged page with disjoint byte ranges. Gaps remain inaccessible.
  sealPage(address, regions) {
    checkRange(address, PAGE);
    if (address % PAGE || !regions.length) throw new Error('invalid page layout');
    const page = this.#page(address);
    if (page.regions || page.mode !== 'rw') throw new Error('not a staging page');
    let last = 0;
    page.regions = regions.map(({start, end, mode}) => {
      permissions(mode);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < last ||
          end <= start || end > PAGE) throw new Error('invalid region');
      last = end;
      return {start, end, mode};
    });
    page.token = Symbol();
    this.#invalidate(address, PAGE);
  }

  #page(address, permission, length = 1) {
    const page = this.#pages.get(Math.floor(address / PAGE));
    if (!page) throw new Error('unmapped');
    if (permission && page.regions) {
      let cursor = address % PAGE;
      const end = cursor + length;
      for (const region of page.regions) {
        if (region.end <= cursor) continue;
        if (region.start > cursor) break;
        if (!region.mode.includes(permission)) throw new Error('permission denied');
        cursor = region.end;
        if (cursor >= end) return page;
      }
      throw new Error('unmapped');
    }
    if (permission && !page.mode.includes(permission)) throw new Error('permission denied');
    return page;
  }

  protect(address, mode) {
    checkRange(address, PAGE);
    if (address % PAGE) throw new RangeError('unaligned page');
    permissions(mode);
    const page = this.#page(address);
    if (page.regions) throw new Error('sealed page');
    if (page.mode !== mode) {
      page.mode = mode;
      page.token = Symbol();
      this.#invalidate(address, PAGE);
    }
  }

  unmap(address) {
    checkRange(address, PAGE);
    if (address % PAGE) throw new RangeError('unaligned page');
    if (this.#page(address).bytes) this.#resident -= PAGE;
    this.#pages.delete(address / PAGE);
    this.#invalidate(address, PAGE);
  }

  // One independent reservation per simulated processor. All operations run
  // synchronously on the VM owner, never as Atomics across Workers.
  createReservation() {
    let pending;
    const clear = () => {
      pending?.watch.release();
      pending = undefined;
    };
    const reserve = (address, size) => {
      clear();
      checkRange(address,size);
      if (address % size) throw new RangeError('unaligned reservation');
      const line = address - address % LINE;
      const value = size === LINE ? this.read(line,LINE) : this.read32(address);
      pending = {address, size, watch:this.watch(line,LINE)};
      return value;
    };
    const commit = (address, size, value) => {
      const valid = pending?.address === address && pending?.size === size &&
        !pending.watch.dirty;
      clear();
      if (!valid) return false;
      if (size === LINE) {
        if (!(value instanceof Uint8Array) || value.length !== LINE)
          throw new RangeError('expected 128-byte transfer');
        this.write(address,value);
      } else this.write32(address,value);
      return true;
    };
    return Object.freeze({
      load32: address => reserve(address,4),
      store32: (address,value) => commit(address,4,value),
      getLine: address => reserve(address,LINE),
      putLine: (address,bytes) => commit(address,LINE,bytes),
      clear
    });
  }

  // One-shot range watches indexed by guest page. No history of writes is kept.
  watch(address, size) {
    this.#chunks(address, size, 'r');
    const first = Math.floor(address / PAGE);
    const end = address + size;
    let dirty = false;
    const item = { address, end, release: () => {
      if (dirty) return;
      dirty = true;
      for (let n = first; n * PAGE < end; n++) {
        const set = this.#watches.get(n);
        set.delete(item);
        if (!set.size) this.#watches.delete(n);
      }
    }};
    for (let n = first; n * PAGE < end; n++) {
      if (!this.#watches.has(n)) this.#watches.set(n, new Set());
      this.#watches.get(n).add(item);
    }
    return {get dirty() { return dirty; }, release:item.release};
  }

  #invalidate(address, size) {
    if (!this.#watches.size) return;
    const end = address + size;
    for (let n = Math.floor(address / PAGE); n * PAGE < end; n++) {
      const set = this.#watches.get(n);
      if (!set) continue;
      for (const item of set)
        if (address < item.end && item.address < end) item.release();
    }
  }

  executionToken(address) {
    checkRange(address, 4);
    if (address % 4) throw new RangeError('unaligned function');
    return this.#page(address, 'x', 4).token;
  }

  #chunks(address, size, permission) {
    checkRange(address, size);
    const chunks = [];
    for (let pos = 0; pos < size;) {
      const offset = (address + pos) % PAGE;
      const length = Math.min(size - pos, PAGE - offset);
      chunks.push({ page: this.#page(address + pos, permission, length), offset, pos, length });
      pos += length;
    }
    return chunks;
  }

  read(address, size) {
    const chunks = this.#chunks(address, size, 'r');
    if (size > this.#budget) throw new RangeError('read buffer exceeds budget');
    const result = new Uint8Array(size);
    for (const { page, offset, pos, length } of chunks) {
      if (page.bytes) result.set(page.bytes.subarray(offset, offset + length), pos);
    }
    return result;
  }

  write(address, data) {
    if (!(data instanceof Uint8Array)) throw new TypeError('expected Uint8Array');
    const chunks = this.#chunks(address, data.length, 'w');
    const missing = chunks.filter(c => !c.page.bytes);
    const excess = this.#resident + missing.length * PAGE - this.#budget;
    if (excess>0 && !this.#reclaim(excess,chunks)) {
      this.#failures++;
      throw new RangeError('budget exceeded');
    }
    // Stage every allocation before changing any page.
    const buffers = missing.map(() => new Uint8Array(PAGE));
    missing.forEach(({ page }, i) => { page.bytes = buffers[i]; });
    this.#resident += buffers.length * PAGE;
    this.#peak = Math.max(this.#peak,this.#resident);
    for (const { page, offset, pos, length } of chunks) {
      page.bytes.set(data.subarray(pos, pos + length), offset);
    }
    this.#invalidate(address, data.length);
  }

  read32(address) {
    return new DataView(this.read(address, 4).buffer).getUint32(0, false);
  }

  write32(address, value) {
    if (!Number.isInteger(value) || value < 0 || value >= LIMIT) throw new RangeError('invalid word');
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, false);
    this.write(address, bytes);
  }
}
