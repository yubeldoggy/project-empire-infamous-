import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rangeClient,rangeProvider} from '../web/range-channel.mjs';
import {ReadOnlyVFS} from '../web/vfs.mjs';
import {readFile} from 'node:fs/promises';
import {instantiateCore} from '../web/wasm-core.mjs';
import {createGuestMemory} from '../web/memory.mjs';

const loadCore = async () => instantiateCore(
  await readFile(new URL('../web/wasm/empire.wasm',import.meta.url)));

test('WASM conserva los límites de la zona invitada al crecer',async () => {
  const core = await loadCore(), guest = createGuestMemory(core);
  const sent = [], client = rangeClient(m=>sent.push(m),4);
  const end = guest.size;
  await assert.rejects(client.readGuest(0,2,core,end-1),RangeError);
  await assert.rejects(client.readGuest(0,1,core,-1),RangeError);
  assert.equal(sent.length,0);
  guest.write(end-2,2,0xaabbn);
  const pending = client.readGuest(3,4,core,end-1);
  core.memory.grow(1);
  client.receive({...reply(sent[0]),bytes:Uint8Array.of(19)});
  assert.deepEqual(await pending,{status:'ok',valid:1});
  assert.equal(guest.read(end-2,2),0xaa13n);
  await assert.rejects(client.readGuest(0,1,core,end),RangeError);
});

test('WASM ignora respuestas canceladas incluso tras renovar la memoria',async () => {
  const core = await loadCore(), guest = createGuestMemory(core);
  const sent = [], client = rangeClient(m=>sent.push(m),4);
  guest.write(0,1,0xaan);
  const pending = client.readGuest(0,1,core,0);
  client.cancel();
  core.memory.grow(1);
  client.receive(reply(sent[0]));
  assert.equal((await pending).status,'cancelled');
  assert.equal(guest.read(0,1),0xaan);
});

const target = () => new Uint8Array(6).fill(170);
const reply = req => ({...req,status:'ok',valid:1,bytes:Uint8Array.of(16)});

test('L1 bounded EOF copy with guard bytes and strict VFS',async () => {
  const vfs = new ReadOnlyVFS([{path:'x',blob:new Blob([Uint8Array.of(16,17,18,19)])}]);
  const provide = rangeProvider(vfs,'x',msg=>client.receive(msg));
  const client = rangeClient(provide,4);
  const out = target();
  assert.deepEqual(await client.read(2,4,out.subarray(1)),{status:'ok',valid:2});
  assert.deepEqual(await client.read(4,4,out),{status:'ok',valid:0});
  await assert.rejects(client.read(5,4,out),RangeError);
  await assert.rejects(client.read(4,1048577,out),RangeError);
  assert.deepEqual([...out],[170,18,19,170,170,170]);
});

test('L2 cancellation discards duplicates even during next request',async () => {
  const sent = [], out = target(), c = rangeClient(m=>sent.push(m),4);
  const first = c.read(0,1,out);
  c.cancel();
  assert.equal((await first).status,'cancelled');
  const second = c.read(0,1,out);
  c.receive(reply(sent[0]));
  c.receive(reply(sent[0]));
  assert.deepEqual(out,target());
  c.receive(reply(sent[2]));
  assert.equal((await second).valid,1);
  assert.equal(out[0],16);
});

test('L3 deadline wins before timer and stale session cannot reuse id',async () => {
  let time = 0;
  const sent = [], out = target(), make = () => rangeClient(m=>sent.push(m),4,()=>time);
  const a = make(), first = a.read(0,1,out,50);
  time = 50;
  a.receive(reply(sent[0]));
  assert.equal((await first).status,'timeout');
  a.close();
  const b = make(), second = b.read(0,1,out);
  b.receive(reply(sent[0]));
  assert.deepEqual(out,target());
  b.receive(reply(sent[2]));
  assert.equal((await second).valid,1);
});

test('L4 malformed reply and closed channel never write',async () => {
  const out = target(), sent = [], c = rangeClient(m=>sent.push(m),4);
  const first = c.read(0,1,out);
  c.receive({...reply(sent[0]),bytes:new Uint8Array(2)});
  assert.equal((await first).status,'io');
  const second = c.read(0,1,out);
  c.close();
  c.receive(reply(sent[1]));
  assert.equal((await second).status,'closed');
  assert.deepEqual(out,target());
});
