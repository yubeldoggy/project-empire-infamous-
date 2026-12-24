import {PAGE,VirtualMemory} from './virtual-memory.mjs';

// Original import-free Wasm. add() stores four wrapping sums at byte 32.
const body = [
  0, 0x41,0,                         // no locals, destination base
  0x41,0,  0xfd,0,4,0,              // v128.load at 0
  0x41,16, 0xfd,0,4,0,              // v128.load at 16
  0xfd,0xae,1,                       // i32x4.add
  0xfd,11,4,32, 0x0b                 // v128.store offset=32, end
];
const bytes = Uint8Array.of(
  0,97,115,109,1,0,0,0,
  1,4,1,96,0,0, 3,2,1,0, 5,4,1,1,1,1,
  7,13,2,3,109,101,109,2,0,3,97,100,100,0,0,
  10,body.length+2,1,body.length,...body
);

export async function probeSimd(wasm=globalThis.WebAssembly) {
  const supported=Boolean(wasm?.validate(bytes));
  const simd=supported ? (await wasm.instantiate(bytes,{})).instance.exports : null;
  const guest=new VirtualMemory(2*PAGE);
  guest.map(PAGE,2*PAGE);
  const {read32,write32}=guest.wasm32Imports();
  const base=2*PAGE-8; // The first vector spans two guest pages.
  const inputs=[0xffffffff,0x7fffffff,0x80000000,0x01020304,1,1,0xffffffff,0x10203040];
  const expected=[0,0x80000000,0x7fffffff,0x11223344];
  try {
    inputs.forEach((x,i)=>write32(base+4*i,x));
    const words=inputs.map((_,i)=>read32(base+4*i));
    const scalar=expected.map((_,i)=>(words[i]+words[i+4])>>>0);
    if (simd) {
      const view=new DataView(simd.mem.buffer);
      // Guest words are big-endian. Wasm loads each lane little-endian.
      words.forEach((x,i)=>view.setUint32(4*i,x,true));
      simd.add();
      for(let i=0;i<4;i++)write32(base+32+4*i,view.getUint32(32+4*i,true));
    } else scalar.forEach((x,i)=>write32(base+32+4*i,x));
    const result=expected.map((_,i)=>read32(base+32+4*i));
    if(!result.every((x,i)=>x===expected[i] && x===scalar[i]))
      throw Error('Resultado incorrecto en la suma de cuatro componentes');
    return {supported,mode:supported?'i32x4.add':'escalar',result};
  } finally {
    guest.releaseAll();
  }
}
