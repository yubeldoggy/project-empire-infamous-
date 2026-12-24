import test from 'node:test';
import assert from 'node:assert/strict';
import {loadProgram} from '../web/ppc-elf.mjs';
import {Dispatcher} from '../web/dispatch.mjs';

function sample(){
  const v=new DataView(new ArrayBuffer(0x400));
  const w=(p,x)=>v.setUint32(p,x);
  const q=(p,x)=>v.setBigUint64(p,BigInt(x));
  w(0,0x7f454c46); w(4,0x02020100); w(16,0x20015); w(20,1);
  q(24,0x20008); q(32,64); w(52,0x400038);
  const rows=[
    [1,0x400005,0x200,0x10000,256,256],
    [1,0x600006,0x300,0x20000,256,512],
    [1,0x6600006,0x400,0,0,0],
    [7,4,0x310,0x20010,4,16],
    [0x60000001,0,0x220,0x10020,32,32],
    [0x60000002,0,0x240,0x10040,40,40]
  ];
  v.setUint16(56,rows.length);
  rows.forEach(([type,flags,offset,address,length,size],i)=>{
    const p=64+i*56;
    w(p,type); w(p+4,flags); q(p+8,offset); q(p+16,address);
    q(p+32,length); q(p+40,size); q(p+48,4);
  });
  w(0x308,0x10000); w(0x30c,0x20100); w(0x310,0x01020304);
  w(0x220,32); w(0x224,0x13bcc5f6); w(0x240,40); w(0x244,0x1b434cec);
  w(0x258,0x10070); w(0x25c,0x10090);
  v.setUint8(0x270,32); v.setUint16(0x276,1);
  w(0x280,0x10090); w(0x284,0x100a0); w(0x288,0x100b0);
  w(0x290,0x44656d6f); w(0x2a0,42); w(0x2a4,42); w(0x2b0,0x20020);
  return v;
}
const load=v=>loadProgram(v.buffer,{profile:'ps3'});
test('OPD propio entrega pila, TOC y TLS al contexto de 64 bits',()=>{
  const {memory,entry,thread}=load(sample());
  try{
    const d=new Dispatcher(memory,4,{gprBits:64});
    d.register(entry,({registers:r})=>{
      assert.deepEqual([r[1],r[2],r[13]],[thread.stack,thread.toc,thread.tls].map(BigInt));
      return r[3]+BigInt(memory.read32(Number(r[13])));
    });
    assert.equal(d.call(entry,1n<<48n,thread),0x1000001020304n);
  }finally{memory.releaseAll();}
});
test('ELF propio con OPD, TLS y enlace explícito por NID',()=>{
  const v=sample();
  assert.throws(()=>loadProgram(v.buffer));
  const {memory,entry,entryOPD,thread,imports,segments}=load(v);
  try{
    assert.deepEqual([segments.length,entryOPD,entry,thread.toc],[2,0x20008,0x10000,0x20100]);
    assert.deepEqual([...memory.read(thread.tls,8)],[1,2,3,4,0,0,0,0]);
    assert.deepEqual(imports,[{library:'Demo',nid:42,stub:0x20020}]);
    const d=new Dispatcher(memory);
    assert.throws(()=>d.link(imports),/missing imports/);
    d.register(entry,f=>f.registers[3]+1);
    d.exportFunction('Demo',42,entry);
    assert.equal(d.link(imports)(0,6),7);
  }finally{memory.releaseAll();}
});
test('rechaza descriptores, parámetros, TLS e importaciones inconsistentes',()=>{
  for(const [p,value,reason] of [
    [0x308,0x20000,/Entrada/],[0x30c,0x20200,/TOC/],[0x224,0,/Parámetros/],
    [0x244,0,/Parámetros/],[0x25c,0x10080,/Importación/],
    [0x284,0x20100,/Referencia/],[0x274,2,/duplicado/],[0x278,1,/Importación/],
    [64+3*56+12,0x314,/Plantilla/],[64+3*56+44,65537,/TLS/]
  ]){
    const v=sample();
    v.setUint32(p,value);
    assert.throws(()=>load(v),reason);
  }
});
