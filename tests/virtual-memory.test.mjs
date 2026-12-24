import test from 'node:test';
import assert from 'node:assert/strict';
import { VirtualMemory, PAGE } from '../web/virtual-memory.mjs';

test('el puente Wasm recibe una dirección i32 negativa y conserva el límite de i64',async()=>{
  const m=new VirtualMemory(PAGE);
  m.map(2**32-PAGE,PAGE);
  const {read32,write32}=m.wasm32Imports();
  // Módulo propio que reexporta r(i64)->i32 y w(i32,i32)->void.
  const bytes=Uint8Array.of(
    0,97,115,109,1,0,0,0,
    1,11,2,96,1,126,1,127,96,2,127,127,0,
    2,13,2,1,109,1,114,0,0,1,109,1,119,0,1,
    7,9,2,1,114,0,0,1,119,0,1
  );
  const {instance:{exports:e}}=await WebAssembly.instantiate(bytes,{m:{r:read32,w:write32}});
  e.w(0xfffffffc,0x80000000);
  assert.equal(e.r(0xfffffffcn),-2147483648);
  assert.throws(()=>e.r(0x1fffffffcn),RangeError);
  assert.throws(()=>e.r(-4n),RangeError);
});

test('Wasm32 traduce i32 firmado e i64 PPU sin asignar todo el espacio',()=>{
  const m=new VirtualMemory(PAGE);
  m.map(2**32-PAGE,PAGE);
  const {read32,write32}=m.wasm32Imports();
  write32(-4,-2147483647);
  assert.equal(read32(0xfffffffcn),0x80000001);
  assert.deepEqual([...m.read(0xfffffffc,4)],[128,0,0,1]);
  const p=m.createReservation();
  p.load32(0xfffffffc);
  write32(0xfffffffcn,-1);
  assert.equal(p.store32(0xfffffffc,0),false);
  assert.equal(read32(-4),0xffffffff);
  assert.equal(m.stats.residentBytes,PAGE);
});

test('Wasm32 rechaza truncamiento, desalineación y escrituras sin permiso',()=>{
  const m=new VirtualMemory();
  m.map(PAGE,PAGE);
  const {read32,write32}=m.wasm32Imports();
  write32(PAGE,123);
  for(const p of [0x100010000n,0x100010000,-4n,-2147483649,1.5,PAGE+1,0xffffffffn]){
    assert.throws(()=>write32(p,0),RangeError);
    assert.throws(()=>read32(p),RangeError);
  }
  for(const v of [1n,2**32,NaN])assert.throws(()=>write32(PAGE,v),RangeError);
  m.protect(PAGE,'r');
  assert.throws(()=>write32(PAGE,0),/permission/);
  assert.equal(read32(PAGE),123);
});

test('DMA y PPU invalidan reservas de la misma línea incluso al restaurar los bytes',()=>{
  const m=new VirtualMemory();
  m.map(PAGE,PAGE);
  const p=m.createReservation(), s=m.createReservation();
  p.load32(PAGE+124);
  const block=s.getLine(PAGE);
  m.write(PAGE,new Uint8Array([1]));
  m.write(PAGE,new Uint8Array([0]));
  assert.equal(p.store32(PAGE+124,7),false);
  assert.equal(s.putLine(PAGE,block),false);
  assert.equal(m.read32(PAGE+124),0);
  p.load32(PAGE+124);
  const adjacent=s.getLine(PAGE+128);
  adjacent[0]=0xab;
  assert.equal(m.read32(PAGE+128),0);
  assert.ok(s.putLine(PAGE+128,adjacent));
  adjacent[0]=0;
  assert.equal(m.read32(PAGE+128),0xab000000);
  assert.ok(p.store32(PAGE+124,7));
  assert.equal(p.store32(PAGE+124,8),false);
});

test('una transferencia rechazada no altera los datos ni la reserva',()=>{
  const m=new VirtualMemory();
  m.map(PAGE,PAGE*2);
  m.protect(2*PAGE,'r');
  const p=m.createReservation();
  const end=2*PAGE-4;
  p.load32(end);
  assert.throws(()=>m.write(end,new Uint8Array(8).fill(7)),/permission/);
  assert.equal(m.read32(end),0);
  assert.ok(p.store32(end,9));
  p.load32(end);
  m.unmap(PAGE);
  m.map(PAGE,PAGE);
  assert.equal(p.store32(end,10),false);
  assert.equal(m.read32(end),0);
});

test('reservas en el extremo de 32 bits, alineación y consumo tras error',()=>{
  const m=new VirtualMemory();
  m.map(2**32-PAGE,PAGE);
  const p=m.createReservation();
  const line=2**32-128;
  assert.throws(()=>p.getLine(line+1),/range/);
  assert.throws(()=>p.load32(line+1),/unaligned/);
  p.getLine(line);
  assert.throws(()=>p.putLine(line,new Uint8Array(127)),/128-byte/);
  assert.equal(p.putLine(line,new Uint8Array(128)),false);
  p.load32(line);
  assert.equal(p.store32(line+4,1),false);
  assert.equal(p.store32(line,1),false);
  p.load32(0xfffffffc);
  assert.ok(p.store32(0xfffffffc,0xffffffff));
  assert.equal(m.read32(0xfffffffc),0xffffffff);
});

test('recupera una página de ceros sin invalidar permisos ni observadores',()=>{
  const m=new VirtualMemory(PAGE);
  m.map(PAGE,2*PAGE);
  m.write32(PAGE,0);
  m.protect(PAGE,'r');
  const watch=m.watch(PAGE,4);
  m.write32(2*PAGE,123);
  assert.equal(m.read32(PAGE),0);
  assert.equal(m.read32(2*PAGE),123);
  assert.equal(watch.dirty,false);
  assert.throws(()=>m.write32(PAGE,1),/permission/);
  assert.equal(m.usage.peakBytes,PAGE);
  assert.equal(m.usage.reclaimedBytes,PAGE);
});
test('no recupera destinos ni páginas con datos al fallar una escritura',()=>{
  const m=new VirtualMemory(2*PAGE);
  m.map(PAGE,3*PAGE);
  m.write32(PAGE,23);
  m.write32(2*PAGE,0);
  assert.throws(()=>m.write32(3*PAGE-2,0xffffffff),/budget/);
  assert.equal(m.read32(PAGE),23);
  assert.equal(m.read32(3*PAGE-2),0);
  assert.equal(m.usage.budgetFailures,1);
  assert.equal(m.usage.reclaimedBytes,0);
});
test('el cierre detecta observadores pendientes y libera todos los mapas',()=>{
  const m=new VirtualMemory();
  m.map(PAGE,3*PAGE);
  m.write32(PAGE,1);
  const watch=m.watch(PAGE,2*PAGE);
  const {before,after}=m.releaseAll();
  assert.equal(before.watchedPages,2);
  assert.ok(watch.dirty);
  assert.equal(after.watchedPages+after.residentBytes+after.mappedBytes,0);
  assert.equal(m.releaseAll().before.mappedBytes,0);
});

test('mapping and reading use no backing pages', () => {
  const m = new VirtualMemory();
  m.map(PAGE, 2 * PAGE);
  assert.equal(m.read32(PAGE), 0);
  assert.deepEqual(m.stats, {mappedBytes: 131072, residentBytes: 0, budgetBytes: 67108864});
  m.write32(PAGE, 0x12345678);
  const copy = m.read(PAGE, 4);
  assert.deepEqual([...copy], [18, 52, 86, 120]);
  copy.fill(0);
  assert.equal(m.read32(PAGE), 0x12345678);
  assert.equal(m.stats.residentBytes, PAGE);
});

test('cross-page word splits in big-endian order', () => {
  const m = new VirtualMemory();
  m.map(PAGE, 2 * PAGE);
  m.write32(0x1fffe, 0x12345678);
  assert.deepEqual([...m.read(0x1fffe, 2)], [0x12, 0x34]);
  assert.deepEqual([...m.read(0x20000, 2)], [0x56, 0x78]);
  assert.equal(m.read32(0x1fffe), 0x12345678);
  assert.equal(m.stats.residentBytes, 2 * PAGE);
});

test('missing or read-only tail leaves first page intact', () => {
  const m = new VirtualMemory();
  m.map(PAGE, PAGE);
  m.write32(0x1fffc, 0xffffffff);
  assert.throws(() => m.write32(0x1fffe, 0), /unmapped/);
  assert.equal(m.read32(0x1fffc), 0xffffffff);
  m.map(2 * PAGE, PAGE, 'r');
  assert.throws(() => m.write32(0x1fffe, 0), /permission/);
  assert.equal(m.read32(0x1fffc), 0xffffffff);
  assert.equal(m.stats.residentBytes, PAGE);
});

test('budget failure leaves no partial allocation', () => {
  const m = new VirtualMemory(PAGE);
  m.map(PAGE, 2 * PAGE);
  assert.throws(() => m.write32(0x1fffe, 1), /budget/);
  assert.equal(m.stats.residentBytes, 0);
  m.write32(PAGE, 99);
  assert.throws(() => m.write32(2 * PAGE, 1), /budget/);
  m.unmap(PAGE);
  assert.equal(m.stats.residentBytes, 0);
  m.map(PAGE, PAGE);
  assert.equal(m.read32(PAGE), 0);
});

test('last address works, wrap and invalid ranges fail', () => {
  const m = new VirtualMemory();
  m.map(0xffff0000, PAGE);
  m.write(0xffffffff, Uint8Array.of(42));
  assert.equal(m.read(0xffffffff, 1)[0], 42);
  assert.throws(() => m.read(0xffffffff, 2), /range/);
  for (const a of [-1, NaN, 1.5, 2 ** 32]) assert.throws(() => m.read32(a), /range/);
  assert.throws(() => m.read32(0), /unmapped/);
});

test('reserved windows and ambiguous addresses cannot be claimed by users', () => {
  const m = new VirtualMemory();
  for (const a of [0, 0x10000000, 0x10f00000, 0xdf000000])
    assert.throws(() => m.map(a, PAGE), /reserved/);
  m.map(0x10f00000, PAGE, 'rw', 'tls');
  m.map(0xdf000000, PAGE, 'rw', 'callback');
  assert.throws(() => m.map(PAGE, PAGE, 'rw', 'tls'), /outside/);
});

test('mapping conflict does not publish a prefix', () => {
  const m = new VirtualMemory();
  m.map(2 * PAGE, PAGE);
  assert.throws(() => m.map(PAGE, 2 * PAGE), /overlap/);
  assert.throws(() => m.read32(PAGE), /unmapped/);
  assert.throws(() => m.map(PAGE, PAGE, 'rwx'), /permissions/);
  assert.throws(() => m.map(PAGE + 1, PAGE), /unaligned/);
});
