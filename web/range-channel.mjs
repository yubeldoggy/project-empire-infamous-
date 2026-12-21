import {MAX_READ} from './vfs.mjs';
import {createGuestMemory} from './memory.mjs';

// Keep only the arena coordinates while the Worker is reading.
class GuestTarget {
  constructor(core,offset) {
    const {size} = createGuestMemory(core);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > size)
      throw RangeError('guest offset');
    this.memory = core.memory;
    this.start = (core.empire_memory_ptr() >>> 0) + offset;
    this.length = size - offset;
  }
  set(bytes) {
    new Uint8Array(this.memory.buffer,this.start,bytes.length).set(bytes);
  }
}

function count(size, offset, length) {
  if (![size,offset,length].every(Number.isSafeInteger) || offset < 0 ||
      offset > size || length < 0 || length > MAX_READ) throw RangeError('range');
  return Math.min(length, size-offset);
}

// One pre-authorized file per channel. Never send paths or writable views.
export function rangeProvider(vfs, path, send) {
  let active = null;
  return async ({type,session,id,offset,length}) => {
    if (type === 'cancel') {
      if (active?.session === session && active?.id === id) active.cancelled = true;
      return;
    }
    if (type !== 'read') return;
    const reply = (status,bytes = new Uint8Array()) =>
      send({session,id,status,bytes,valid:bytes.length});
    if (active) return reply('busy');
    let n;
    try { n = count(vfs.stat(path).size,offset,length); }
    catch { return reply('range'); }
    active = {session,id,cancelled:false};
    try {
      const bytes = n ? await vfs.read(path,offset,n) : new Uint8Array();
      if (!active.cancelled) {
        if (bytes.length !== n) reply('io');
        else reply('ok',bytes);
      }
    } catch {
      if (!active.cancelled) reply('io');
    } finally { active = null; }
  };
}

export function rangeClient(send, size, now = () => performance.now()) {
  const session = crypto.randomUUID();
  let next = 0, pending = null, closed = false;
  function finish(status, valid = 0) {
    const p = pending;
    pending = null;
    clearTimeout(p.timer);
    p.resolve({status,valid});
  }
  function cancel(status = 'cancelled') {
    if (!pending) return;
    const {id} = pending;
    finish(status);
    send({type:'cancel',session,id});
  }
  const client = {
    cancel: () => cancel(),
    close() { closed = true; cancel('closed'); },
    async readGuest(offset,length,core,destination,timeout) {
      return client.read(offset,length,new GuestTarget(core,destination),timeout);
    },
    async read(offset,length,target,timeout = 5000) {
      if (closed || pending) return {status:closed ? 'closed' : 'busy',valid:0};
      const n = count(size,offset,length);
      if (!(target instanceof Uint8Array || target instanceof GuestTarget) || target.length < n ||
          !Number.isInteger(timeout) || timeout < 1 || timeout > 2147483647)
        throw RangeError('destination or timeout');
      const id = ++next;
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          if (pending?.id === id) cancel('timeout');
        }, timeout);
        pending = {id,n,target,resolve,timer,deadline:now()+timeout};
        try { send({type:'read',session,id,offset,length}); }
        catch { finish('io'); }
      });
    },
    receive(message) {
      const p = pending;
      if (!p || message?.session !== session || message.id !== p.id) return;
      if (now() >= p.deadline) return cancel('timeout');
      const {status,valid,bytes} = message;
      if (status === 'busy' || status === 'range') return finish(status);
      if (status !== 'ok' || valid !== p.n || !(bytes instanceof Uint8Array) ||
          bytes.length !== p.n || bytes.buffer.byteLength !== p.n ||
          p.target.length < p.n) return finish('io');
      try { if (p.n) p.target.set(bytes); }
      catch { return finish('io'); }
      finish('ok',p.n);
    }
  };
  return client;
}
