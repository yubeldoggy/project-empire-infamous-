import {executeWord,vector,vectorOp} from './ppu-ops.mjs';

// One shared 128-byte line. Version is even when readable and odd while writing.
self.onmessage=({data:{buffer,role,rounds}})=>{
  const control=new Int32Array(buffer,0,2);
  const bytes=new Uint8Array(buffer,128,128);
  const local=new Uint8Array(128), word=new DataView(local.buffer);
  const frame={registers:new BigUint64Array(32),fpr:new Float64Array(32),vmx:new Uint8Array(512)};
  const deadline=performance.now()+6000;
  let retries=0, completed=0;
  while(completed<rounds){
    if(performance.now()>deadline)throw Error('Tiempo de reserva agotado');
    const version=Atomics.load(control,0);
    if(version&1){Atomics.wait(control,0,version,20);continue;}
    for(let i=0;i<local.length;i++)local[i]=Atomics.load(bytes,i);
    if(version!==Atomics.load(control,0)){retries++;continue;}
    // Both agents must first reserve the same version, forcing one failed commit.
    if(!completed && !retries){
      Atomics.add(control,1,1);
      Atomics.notify(control,1);
      if(Atomics.wait(control,1,1,4000)==='timed-out')throw Error('Barrera incompleta');
    }
    if(role==='PPU'){
      frame.registers[3]=BigInt(word.getUint32(0));
      executeWord(frame,0x38630001);
      word.setUint32(0,Number(frame.registers[3]));
    }else{
      frame.vmx.set(local.subarray(0,16));
      vector(frame,1).setUint32(0,2);
      vectorOp(frame,'vadduwm',0,0,1);
      local.set(frame.vmx.subarray(0,16));
    }
    if(Atomics.compareExchange(control,0,version,version+1)!==version){
      retries++;
      continue;
    }
    for(let i=0;i<local.length;i++)Atomics.store(bytes,i,local[i]);
    Atomics.store(control,0,version+2);
    Atomics.notify(control,0);
    completed++;
  }
  self.postMessage({role,completed,retries});
};
