import test from 'node:test';
import assert from 'node:assert/strict';
import {compileShader, passthrough, lit, verifyLighting} from '../web/shader-ir.mjs';
import {instantiateCore} from '../web/wasm-core.mjs';

test('generated fragment program includes typed light and UV operations',()=>{
  assert.match(compileShader(passthrough),/textureSample/);
  const shader = compileShader(lit);
  for (const token of ['dot(', 'clamp(', '.rgb * ', '.a)', 'return r15;'])
    assert.ok(shader.includes(token));
});
test('shader compiler rejects untrusted opcodes and invalid operands',()=>{
  for (const program of [[], Array(65).fill(['uv']), [['bad']], [['uv',1]],
    [['const',NaN]], [['const','injected']], [['sample',0]], [['uv'],['sample',-1]],
    [['uv'],['dot3',0,0]], [['const',0],['uv'],['add',0,1]], [['uv']]])
    assert.throws(()=>compileShader(program));
});
test('lighting oracle checks every channel, including alpha',()=>{
  const original = Uint8Array.of(255,0,0,255,0,0,255,255);
  const result = Uint8Array.of(0,102,0,255,102,102,0,255);
  assert.deepEqual(verifyLighting(original,result),{pixels:2,mismatches:0});
  result[1]--;
  result[7]--;
  assert.equal(verifyLighting(original,result).mismatches,2);
  assert.throws(()=>verifyLighting(original,result.slice(1)));
});
test('standalone reactor initializer runs once per new instance',async()=>{
  // Minimal module exporting a mutable i32 counter incremented by _initialize.
  const bytes = Uint8Array.of(
    0,97,115,109,1,0,0,0, 1,4,1,96,0,0, 3,2,1,0, 6,6,1,127,1,65,0,11,
    7,19,2,11,...new TextEncoder().encode('_initialize'),0,0,1,110,3,0,
    10,11,1,9,0,35,0,65,1,106,36,0,11);
  const a = await instantiateCore(bytes), b = await instantiateCore(bytes);
  assert.equal(a.n.value,1);
  assert.equal(b.n.value,1);
});
