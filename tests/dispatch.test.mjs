import test from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../web/dispatch.mjs';
import { VirtualMemory, PAGE } from '../web/virtual-memory.mjs';

test('GPR64 conserva registros entre llamadas, enlace y retorno con signo', () => {
  const [,m] = setup();
  const d = new Dispatcher(m, 3, {gprBits:64});
  const high = 0xfedcba9876543210n;
  d.register(PAGE+4, ({registers:r}) => {
    assert.deepEqual([r[1],r[2],r[3],r[13],r[31]], [32n,high,high,99n,high]);
    r[31] = 0n;
    return BigInt.asIntN(32, 0x80000001n);
  });
  d.exportFunction('Demo',1,PAGE+4);
  const invoke = d.link([{library:'Demo',nid:1}]);
  d.register(PAGE, ({registers:r}) => {
    r[31] = r[3];
    const result = invoke(0,r[3]);
    assert.equal(r[31],high);
    return result;
  });
  assert.equal(d.call(PAGE,high,{stack:32,toc:high,tls:99}),0xffffffff80000001n);
  for (const value of [2**53,1n<<64n,-(1n<<63n)-1n,1.5])
    assert.throws(()=>d.call(PAGE,value),/64-bit/);
  d.register(PAGE+8,()=>Promise.resolve(1));
  assert.throws(()=>d.call(PAGE+8),/64-bit/);
  assert.equal(d.depth,0);
});

function setup() {
  const m = new VirtualMemory();
  m.map(PAGE, PAGE, 'rx');
  m.map(2 * PAGE, PAGE);
  return [new Dispatcher(m, 3), m];
}

test('nested calls restore caller registers and share memory', () => {
  const [d, m] = setup();
  d.register(PAGE + 4, ({registers}, memory) => {
    assert.equal(d.depth, 2);
    assert.equal(registers[2], 42);
    registers[2] = 99;
    memory.write32(2 * PAGE, registers[3]);
    return registers[3] + 1;
  });
  d.register(PAGE, frame => {
    frame.registers[2] = 42;
    const result = d.call(PAGE + 4, 7);
    assert.equal(d.current, frame);
    assert.equal(frame.registers[2], 42);
    assert.equal(frame.registers[3], 11);
    return result;
  });
  assert.equal(d.call(PAGE, 11), 8);
  assert.equal(m.read32(2 * PAGE), 7);
  assert.equal(d.depth, 0);
});

test('exception and recursion restore context', () => {
  const [d] = setup();
  d.register(PAGE, () => d.call(PAGE));
  assert.throws(() => d.call(PAGE), /depth/);
  assert.equal(d.depth, 0);
  d.register(PAGE + 4, () => { throw new Error('synthetic fault'); });
  d.register(PAGE + 8, frame => {
    assert.throws(() => d.call(PAGE + 4), /synthetic fault/);
    assert.equal(d.current, frame);
    return 1;
  });
  assert.equal(d.call(PAGE + 8), 1);
  assert.equal(d.current, undefined);
});

test('reject missing, duplicate, non-executable and unaligned targets', () => {
  const [d, m] = setup();
  assert.throws(() => d.call(PAGE), /missing/);
  assert.throws(() => d.register(PAGE + 1, () => 0), /unaligned/);
  assert.throws(() => d.register(2 * PAGE, () => 0), /permission/);
  assert.throws(() => m.write32(PAGE, 0), /permission/);
  d.register(PAGE, () => 1);
  assert.throws(() => d.register(PAGE, () => 2), /duplicate/);
  assert.ok(d.invalidate(PAGE));
  assert.throws(() => d.call(PAGE), /missing/);
});

test('remapping or changing permissions invalidates old targets', () => {
  const [d, m] = setup();
  d.register(PAGE, () => 1);
  m.protect(PAGE, 'rw');
  assert.throws(() => d.call(PAGE), /permission/);
  m.protect(PAGE, 'rx');
  assert.throws(() => d.call(PAGE), /stale/);
  d.register(PAGE, () => 2);
  m.unmap(PAGE);
  m.map(PAGE, PAGE, 'rx');
  assert.throws(() => d.call(PAGE), /stale/);
  d.register(PAGE, () => 3);
  assert.equal(d.call(PAGE), 3);
});
