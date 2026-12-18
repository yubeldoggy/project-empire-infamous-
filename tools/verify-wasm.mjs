import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {inspectWasm, benchmarkWasm} from '../web/runtime.mjs';

const args = process.argv.slice(2);
const reactor = args[0] === '--reactor';
if (reactor) args.shift();
if (reactor && !args.length) throw Error('Missing reactor path');
const reference = new URL('../web/wasm/empire.wasm', import.meta.url);
const baseline = await WebAssembly.compile(await readFile(reference));
const names = m => WebAssembly.Module.exports(m).map(x=>x.name);
for (const file of args.length ? args : [reference]) {
  const bytes = await readFile(file);
  const module = await WebAssembly.compile(bytes);
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const exports = names(module);
  for (const key of names(baseline)) assert.ok(exports.includes(key), 'Missing ' + key);
  if (reactor) assert.ok(exports.includes('_initialize'), 'Missing reactor initializer');
  const result = await inspectWasm(bytes);
  const bench = await benchmarkWasm(bytes);
  assert.ok(result.ok && bench.ok);
  assert.equal(result.memoryBytes, 65536);
  assert.equal(bench.checksum, 3932483584);
  console.log({abi:result.abi, wide:result.wide, ppu:result.ppu.ok, checksum:bench.checksum});
}
