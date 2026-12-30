import test from 'node:test';
import assert from 'node:assert/strict';
import {district,decodeBC1,material,submit} from '../web/phase4.mjs';
import {fifoPlan,sceneFIFO} from '../web/rsx-plan.mjs';
import {compileShader} from '../web/shader-ir.mjs';

test('BC1 expande RGB565, respeta orden de selectores y recorta el borde',()=>{
  const block=Uint8Array.of(0,248,31,0,0xe4,0,0,0);
  assert.deepEqual([...decodeBC1(block,4,1)],[255,0,0,255,0,0,255,255,170,0,85,255,85,0,170,255]);
  const data=new Uint8Array(17);
  data.set(block,1);
  data.set([0,0,255,255,3,0,0,0],9);
  assert.deepEqual([...decodeBC1(data.subarray(1),5,1).slice(16)],[0,0,0,0]);
});
test('BC1 rechaza bloques truncados, sobrantes y presupuestos inválidos',()=>{
  for(const n of [0,7,9])assert.throws(()=>decodeBC1(new Uint8Array(n),4,4),RangeError);
  for(const n of [0,-1,1.2,4097])assert.throws(()=>decodeBC1(new Uint8Array(8),n,1),RangeError);
});
test('geometría indexada completa con y sin proyección de sombras',()=>{
  for(const enabled of [false,true]){
    const mesh=district(enabled), plan=submit(mesh);
    assert.equal(mesh.indices.length,enabled?1206:960);
    for(let i=0;i<mesh.vertices.length;i+=12){
      assert.ok(Math.abs(mesh.vertices[i])<=5 && Math.abs(mesh.vertices[i+2])<=4);
    }
    assert.ok(mesh.vertices.every(Number.isFinite));
    assert.deepEqual(plan.scissor,[16,16,608,368]);
    assert.ok(plan.depthWrite && plan.depth);
    let next=0;
    for(const draw of plan.draws){
      assert.ok(draw.indexed && draw.count<=255);
      assert.equal(draw.first,next);
      next+=draw.count;
    }
    assert.equal(next,mesh.indices.length);
    mesh.indices[0]=65535;
    assert.throws(()=>submit(mesh),/Geometría/);
  }
});
test('FIFO rechaza recortes parciales, vacíos y desbordados',()=>{
  function packet(method,arg){
    const data=sceneFIFO(),v=new DataView(data.buffer);
    v.setUint32(12,0x40000+method);
    v.setUint32(16,arg);
    return fifoPlan(data,7,9);
  }
  for(const arg of [0,1,65536,0x2ffff])assert.throws(()=>packet(0x8c0,arg),/scissor/);
  assert.equal(packet(0xa70,0).depthWrite,false);
  assert.throws(()=>packet(0xa70,2),/unsupported/);
});
test('WGSL espacial valida formas, registros y entradas',()=>{
  assert.match(material(),/normalize\(r4\)/);
  assert.match(material(),/mix\(r10, r11, r9\)/);
  assert.throws(()=>compileShader([['normal']]),/spatial/);
  assert.throws(()=>compileShader([['uv'],['unit3',0]]),/type/);
  assert.throws(()=>compileShader([['uv'],['const',1],['mix',0,1,1]]),/type/);
});
