import { probePpu } from './ppu-fixture.mjs';
import { createGuestMemory } from './memory.mjs';
export async function inspectWasm(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e=instance.exports;
  if(e.empire_abi_version()!==1) throw new Error('ABI incompatible');
  const selfTest=e.empire_self_test()===1;
  e.empire_reset();
  const write=e.empire_write_be32(4,0x89abcdef)===1;
  const view=new Uint8Array(e.memory.buffer,e.empire_memory_ptr()>>>0,e.empire_memory_size()>>>0);
  const byteOrder=[...view.slice(4,8)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const readback=e.empire_read_be32(4)>>>0;
  const mem=createGuestMemory(e);
  mem.write(16,8,0xfedcba9876543210n,true);
  const wide=mem.read(16,8,true)===0xfedcba9876543210n;
  const bounds=e.empire_write_be32(mem.size-3,1)===0 && e.empire_range_ok(-1)===0;
  e.empire_reset();
  const ppu=probePpu(e);
  return {ppu,ok:ppu.ok&&selfTest&&write&&byteOrder==='89abcdef'&&readback===0x89abcdef&&bounds&&wide,abi:1,selfTest,byteOrder,readback,bounds,wide,memoryBytes:mem.size,linearBytes:e.memory.buffer.byteLength};
}

// Microbenchmark of the existing synthetic arena, not a PS3 or game performance test.
export async function benchmarkWasm(bytes, now=()=>performance.now()){
  const {instance}=await WebAssembly.instantiate(bytes,{}),e=instance.exports;
  if(e.empire_abi_version()!==1)throw new Error('ABI incompatible');
  const mem=createGuestMemory(e),iterations=8192;
  if(mem.size<iterations*4)throw new Error('Arena too small');
  let checksum=0,allMatch=true;const start=now();
  for(let i=0;i<iterations;i++){
    const value=(Math.imul(i,2654435761)>>>0);
    if(e.empire_write_be32(i*4,value)!==1)throw new Error('Write fault');
    const actual=e.empire_read_be32(i*4)>>>0;
    if(actual!==value)allMatch=false;
    checksum=(checksum+actual)>>>0;
  }
  const elapsedMs=now()-start;
  let expected=0;for(let i=0;i<iterations;i++)expected=(expected+(Math.imul(i,2654435761)>>>0))>>>0;
  return {ok:allMatch&&checksum===expected,iterations,elapsedMs,checksum,guestBytes:mem.size,linearBytes:e.memory.buffer.byteLength};
}
