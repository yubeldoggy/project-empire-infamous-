import test from 'node:test';
import assert from 'node:assert/strict';
import {probeSimd} from '../web/simd-probe.mjs';

test('SIMD128 y suma escalar coinciden con acarreo y cruce de páginas',async t=>{
  const fallback=await probeSimd({validate:()=>false});
  assert.equal(fallback.mode,'escalar');
  assert.deepEqual(fallback.result,[0,2147483648,2147483647,287454020]);
  const actual=await probeSimd();
  if (!actual.supported) return t.skip('Motor sin SIMD128');
  assert.equal(actual.mode,'i32x4.add');
  assert.deepEqual(actual.result,fallback.result);
});

test('un fallo tras validar SIMD no se oculta con la ruta escalar',async()=>{
  await assert.rejects(probeSimd({validate:()=>true,instantiate(){throw Error('fallo');}}),/fallo/);
});
