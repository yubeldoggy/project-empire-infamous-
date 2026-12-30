import {PAGE,VirtualMemory} from './virtual-memory.mjs';
import {Dispatcher} from './dispatch.mjs';
import {executeWord,vector,vectorOp} from './ppu-ops.mjs';

const ops=[
  ['vadduwm',[0xae,1],(a,b)=>a+b],
  ['vsubuwm',[0xb1,1],(a,b)=>a-b],
  ['vxor',[0x51],(a,b)=>a^b],
  ['vand',[0x4e],(a,b)=>a&b],
  ['vor',[0x50],(a,b)=>a|b]
];

// Original import-free Wasm. Keep each result in a separate vector.
const body = [
  1,2,0x7b, // two v128 locals shared across the five operations
  0x41,0, 0xfd,0,4,0, 0x21,0,
  0x41,16,0xfd,0,4,0, 0x21,1,
  ...ops.flatMap(([,opcode],i)=>[
  0x41,0, 0x20,0, 0x20,1,
  0xfd,...opcode,
  0xfd,11,4,32+16*i
  ]),0x0b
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
  guest.map(3*PAGE,PAGE,'rx');
  const {read32,write32}=guest.wasm32Imports();
  const base=2*PAGE-8; // The first vector spans two guest pages.
  const inputs=[0xffffffff,0x7fffffff,0x80000000,0x01020304,1,1,0xffffffff,0x10203040];
  const expected=[0,0x80000000,0x7fffffff,0x11223344];
  try {
    const high=2**32-PAGE;
    guest.map(high,PAGE);
    write32(-4,-1);
    let rejected=false;
    try{write32(0x1fffffffcn,0);}catch(e){rejected=e instanceof RangeError;}
    if(!rejected || read32(0xfffffffcn)!==0xffffffff)throw Error('Límite Wasm32 incorrecto');
    guest.unmap(high);
    inputs.forEach((x,i)=>write32(base+4*i,x));
    const words=inputs.map((_,i)=>read32(base+4*i));
    let view;
    if (simd) {
      view=new DataView(simd.mem.buffer);
      // Guest words are big-endian. Wasm loads each lane little-endian.
      words.forEach((x,i)=>view.setUint32(4*i,x,true));
      simd.add();
    }
    const dispatcher=new Dispatcher(guest,2,{gprBits:64});
    const results={};
    dispatcher.register(3*PAGE,frame=>{
      frame.vmx.set(guest.read(base,32));
      ops.forEach(([name,,scalar],j)=>{
        vectorOp(frame,name,31,0,1);
        const dest=32+j*16;
        for(let i=0;i<4;i++){
          const ref=scalar(words[i],words[i+4])>>>0;
          const offset=dest+4*i;
          write32(base+offset,view?view.getUint32(offset,true):ref);
          if(read32(base+offset)!==ref || vector(frame,31).getUint32(4*i)!==ref)
            throw Error('Diferencia en '+name);
        }
        results[name]=expected.map((_,i)=>read32(base+dest+4*i));
      });
      // addi r3,0,-1 and addi r3,r3,2 wrap to 1.
      executeWord(frame,0x3860ffff);
      executeWord(frame,0x38630002);
      frame.fpr[1]=1.5;
      frame.fpr[2]=2.25;
      executeWord(frame,0xfc61102a); // fadd f3,f1,f2
      if(frame.fpr[3]!==3.75)throw Error('Fallo FPR');
      return frame.registers[3];
    });
    if(dispatcher.call(3*PAGE)!==1n || expected.some((x,i)=>results.vadduwm[i]!==x))
      throw Error('Fallo de cálculo PPU');
    return {supported,mode:supported?'i32x4.add':'escalar',result:results.vadduwm,results,wasm32Limit:true};
  } finally {
    guest.releaseAll();
  }
}
