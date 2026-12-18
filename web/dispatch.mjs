// Trusted synchronous callbacks only. Each call owns its register snapshot.
export class Dispatcher {
  #memory;
  #limit;
  #functions = new Map();
  #frames = [];

  constructor(memory, limit = 64) {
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

  invalidate(address) { return this.#functions.delete(address); }

  call(address, argument = 0, context = undefined) {
    const token = this.#memory.executionToken(address);
    const target = this.#functions.get(address);
    if (!target || target.token !== token) throw new Error('missing or stale function');
    if (this.depth >= this.#limit) throw new RangeError('depth exceeded');
    const registers = this.current ? this.current.registers.slice() : new Uint32Array(32);
    if (context) {
      if (this.depth) throw new Error('thread switch during call');
      registers[2] = context.toc;
      registers[13] = context.tls;
    }
    registers[3] = argument;
    const frame = Object.freeze({ pc: address, registers });
    this.#frames.push(frame);
    try {
      const result = target.fn(frame, this.#memory);
      if (!Number.isInteger(result) || result < 0 || result >= 2 ** 32)
        throw new TypeError('expected synchronous uint32 result');
      return result;
    } finally {
      this.#frames.pop();
    }
  }
}
