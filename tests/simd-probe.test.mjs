import test from 'node:test';
import assert from 'node:assert/strict';
import {probeSimd} from '../web/simd-probe.mjs';
import {Dispatcher} from '../web/dispatch.mjs';
import {VirtualMemory,PAGE} from '../web/virtual-memory.mjs';
import {executeWord,vector,vectorOp} from '../web/ppu-ops.mjs';
import {coherenceProbe} from '../web/coherence.mjs';

test('SIMD128 y suma escalar coinciden con acarreo y cruce de páginas',async t=>{
  const fallback=await probeSimd({validate:()=>false});
  assert.equal(fallback.mode,'escalar');
  assert.deepEqual(fallback.result,[0,2147483648,2147483647,287454020]);
  const actual=await probeSimd();
  if (!actual.supported) return t.skip('Motor sin SIMD128');
  assert.equal(actual.mode,'i32x4.add');
  assert.deepEqual(actual.result,fallback.result);
  assert.deepEqual(actual.results,fallback.results);
  assert.equal(actual.wasm32Limit,true);
  assert.deepEqual(Object.keys(actual.results),['vadduwm','vsubuwm','vxor','vand','vor']);
  assert.deepEqual(Object.values(actual.results).map(v=>v[0]),[0,0xfffffffe,0xfffffffe,1,0xffffffff]);
});

function cpu(){
  const memory=new VirtualMemory();
  memory.map(PAGE,PAGE,'rx');
  return new Dispatcher(memory,4,{gprBits:64});
}

test('PPU suma, resta, inmediatos con signo y operaciones lógicas',()=>{
  const d=cpu();
  d.register(PAGE,frame=>{
    const r=frame.registers;
    r[0]=77n;
    r[7]=0x1000000000000001n;
    executeWord(frame,0x64e88001); // oris r8,r7,0x8001
    assert.equal(r[8],0x1000000080010001n);
    executeWord(frame,0x3c60ffff); // addis r3,0,-1
    assert.equal(r[3],0xffffffffffff0000n);
    executeWord(frame,0x6064ffff); // ori r4,r3,65535
    executeWord(frame,0x688500ff); // xori r5,r4,255
    assert.equal(r[5],0xffffffffffffff00n);
    executeWord(frame,0x38600002);
    executeWord(frame,0x7cc32214); // add r6,r3,r4
    assert.equal(r[6],1n);
    executeWord(frame,0x7cc32050); // subf r6,r3,r4
    assert.equal(r[6],0xfffffffffffffffdn);
    executeWord(frame,0x7ce32215); // add. r7,r3,r4 updates CR0
    assert.equal(r[7],1n);
    assert.equal(frame.flags.cr>>>28,4);
    assert.throws(()=>executeWord(frame,0),/no admitida/);
    return r[6];
  });
  assert.equal(d.call(PAGE),0xfffffffffffffffdn);
});

test('stdu guarda la pila anterior en big-endian y solo actualiza tras escribir',()=>{
  const d=cpu(), m=new VirtualMemory();
  m.map(2*PAGE,PAGE);
  d.register(PAGE,frame=>{
    const r=frame.registers;
    r[1]=BigInt(2*PAGE+16);
    executeWord(frame,0xf821fff1,m);
    assert.equal(r[1],BigInt(2*PAGE));
    assert.equal(new DataView(m.read(2*PAGE,8).buffer).getBigUint64(0),BigInt(2*PAGE+16));
    assert.throws(()=>executeWord(frame,0xf821fff1,m),/unmapped/);
    assert.equal(r[1],BigInt(2*PAGE));
    executeWord(frame,0xf8210008,m);
    assert.equal(m.read32(2*PAGE+12),2*PAGE);
    assert.equal(r[1],BigInt(2*PAGE));
    return 0;
  });
  d.call(PAGE);
});

test('FPR simple y doble, redondeo, ceros y operaciones no admitidas',()=>{
  const d=cpu();
  d.register(PAGE,frame=>{
    const f=frame.fpr;
    for(const op of [59,63]){
      const base=op*2**26+0x610000;
      f[1]=7; f[2]=2;
      for(const [bits,value] of [[0x102a,9],[0x1028,5],[0xb2,14],[0x1024,3.5]]){
        executeWord(frame,base+bits);
        assert.equal(f[3],value);
      }
      f[1]=2**24; f[2]=1;
      executeWord(frame,base+0x102a);
      assert.equal(f[3],op===59?2**24:2**24+1);
      f[2]=-0;
      executeWord(frame,base+0x1024);
      assert.equal(f[3],-Infinity);
      f[1]=0;
      executeWord(frame,base+0x1024);
      assert.ok(Number.isNaN(f[3]));
      assert.throws(()=>executeWord(frame,base+0x102b),/no admitida/);
      assert.throws(()=>executeWord(frame,base+0x10b2),/no admitida/);
    }
    return 0;
  });
  d.call(PAGE);
});

test('VMX conserva orden de bytes y aísla FPR y vectores entre llamadas',()=>{
  const d=cpu();
  d.register(PAGE+4,frame=>{
    assert.equal(frame.fpr[31],-1.5);
    assert.equal(vector(frame,31).getUint32(0),0x01020304);
    frame.fpr[31]=0;
    vectorOp(frame,'vxor',31,31,31);
    return vector(frame,31).getUint32(0);
  });
  d.register(PAGE,frame=>{
    frame.fpr[31]=-1.5;
    vector(frame,31).setUint32(0,0x01020304);
    assert.equal(d.call(PAGE+4),0n);
    assert.deepEqual([...frame.vmx.slice(496,500)],[1,2,3,4]);
    assert.equal(frame.fpr[31],-1.5);
    assert.throws(()=>vector(frame,32),RangeError);
    assert.throws(()=>vectorOp(frame,'otro',0,0,0),RangeError);
    return 0;
  });
  d.call(PAGE);
});

test('sin aislamiento el diagnóstico indica que la concurrencia no se ejecutó',async()=>{
  assert.deepEqual(await coherenceProbe(),{status:'sin aislamiento'});
});

test('un fallo tras validar SIMD no se oculta con la ruta escalar',async()=>{
  await assert.rejects(probeSimd({validate:()=>true,instantiate(){throw Error('fallo');}}),/fallo/);
});
