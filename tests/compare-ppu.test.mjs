import test from 'node:test';
import assert from 'node:assert/strict';
import {wasmTrace,compare} from '../tools/compare-ppu.mjs';

const trace=await wasmTrace();
const record=38*8+65536;

test('la traza WASM incluye los fallos previstos sin alterar el estado',()=>{
  assert.equal(trace.length,12*record);
  assert.equal(trace.readBigUInt64BE(10*record),2n);
  assert.equal(trace.readBigUInt64BE(11*record),1n);
  for(const i of [10,11])
    assert.deepEqual(trace.subarray(i*record+8,(i+1)*record),trace.subarray(9*record+8,10*record));
  assert.equal(compare(trace,Buffer.from(trace)),12);
});

test('el comparador localiza diferencias de estado, registros y memoria',()=>{
  for(const [offset,expected] of [[0,/estado/],[8*8,/r7 /],[33*8,/cia/],[38*8+512,/memoria 0x200/]]){
    const copy=Buffer.from(trace);
    copy[record*3+offset]^=1;
    assert.throws(()=>compare(copy,trace),expected);
  }
  assert.throws(()=>compare(trace.subarray(1),trace),/Longitud/);
});
