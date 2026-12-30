function importKey(library, nid) {
  if (typeof library !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,14}$/.test(library) ||
      !Number.isInteger(nid) || nid < 0 || nid > 0xffffffff) throw Error('invalid import');
  return library + ':0x' + nid.toString(16).padStart(8,'0');
}

function gpr64(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = BigInt(value);
  if (typeof value !== 'bigint' || value < -(1n << 63n) || value >= 1n << 64n)
    throw new RangeError('invalid 64-bit register');
  return BigInt.asUintN(64, value);
}

// Trusted synchronous callbacks only. Each call owns its register snapshot.
export class Dispatcher {
  #wide;
  #memory;
  #limit;
  #functions = new Map();
  #exports = new Map();
  #frames = [];

  constructor(memory, limit = 64, {gprBits = 32} = {}) {
    if (gprBits !== 32 && gprBits !== 64) throw new RangeError('invalid GPR width');
    this.#wide = gprBits === 64;
    if (!Number.isInteger(limit) || limit < 1 || limit > 256) throw new RangeError('invalid depth');
    this.#memory = memory;
    this.#limit = limit;
  }

  get depth() { return this.#frames.length; }
  get current() { return this.#frames.at(-1); }

  register(address, fn) {
    if (typeof fn !== 'function') throw new TypeError('expected function');
    const token = this.#memory.executionToken(address);
    if (this.#functions.get(address)?.token === token) throw new Error('duplicate function');
    this.#functions.set(address, { fn, token });
  }

  invalidate(address) {
    for (const [key, binding] of this.#exports)
      if (binding.address === address) this.#exports.delete(key);
    return this.#functions.delete(address);
  }

  exportFunction(library, nid, address) {
    const key = importKey(library, nid);
    if (this.#exports.has(key)) throw Error('duplicate export ' + key);
    const target = this.#functions.get(address);
    if (!target || target.token !== this.#memory.executionToken(address))
      throw Error('invalid export target ' + key);
    this.#exports.set(key, {address, target});
  }

  link(imports) {
    const missing = [];
    const slots = imports.map(({library, nid}) => {
      const key = importKey(library, nid);
      const binding = this.#exports.get(key);
      if (!binding) missing.push(key);
      else if (this.#memory.executionToken(binding.address) !== binding.target.token)
        throw Error('stale import ' + key);
      return {key, binding};
    });
    if (missing.length) throw Error('missing imports: ' + missing.join(', '));
    return (slot, argument = 0) => {
      if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) throw Error('invalid import slot');
      const {key, binding} = slots[slot];
      if (this.#exports.get(key) !== binding ||
          this.#functions.get(binding.address) !== binding.target) throw Error('stale import ' + key);
      return this.call(binding.address, argument);
    };
  }

  call(address, argument = 0, context = undefined) {
    const token = this.#memory.executionToken(address);
    const target = this.#functions.get(address);
    if (!target || target.token !== token) throw new Error('missing or stale function');
    if (this.depth >= this.#limit) throw new RangeError('depth exceeded');
    const registers = this.current ? this.current.registers.slice() :
      (this.#wide ? new BigUint64Array(32) : new Uint32Array(32));
    if (context) {
      if (this.depth) throw new Error('thread switch during call');
      if (this.#wide && context.stack !== undefined) registers[1] = gpr64(context.stack);
      registers[2] = this.#wide ? gpr64(context.toc) : context.toc;
      registers[13] = this.#wide ? gpr64(context.tls) : context.tls;
    }
    registers[3] = this.#wide ? gpr64(argument) : argument;
    const extra = this.#wide ? {
      flags: this.current ? {...this.current.flags} : {cr:0,xer:0,lr:0n,ctr:0n},
      // Each vector occupies 16 consecutive bytes in guest order.
      vmx: this.current?.vmx.slice() ?? new Uint8Array(32*16),
      fpr: this.current?.fpr.slice() ?? new Float64Array(32)
    } : {};
    const frame = Object.freeze({ pc: address, registers, ...extra });
    this.#frames.push(frame);
    try {
      const result = target.fn(frame, this.#memory);
      if (this.#wide) return gpr64(result);
      if (!Number.isInteger(result) || result < 0 || result >= 2 ** 32)
        throw new TypeError('expected synchronous uint32 result');
      return result;
    } finally {
      this.#frames.pop();
    }
  }
}
