// Shared mailbox: sequence, two acknowledgements, input at 16, output at 48.
function waitFor(a,index,id,deadline){
  for(;;){
    const seen=Atomics.load(a,index);
    if(seen===id)return;
    if(seen!==id-1)throw Error('Secuencia incorrecta');
    const left=deadline-performance.now();
    if(left<=0)throw Error('Tiempo agotado en señal '+index);
    Atomics.wait(a,index,seen,left);
  }
}
function publish(a,index,id){
  Atomics.store(a,index,id);
  Atomics.notify(a,index);
}
async function run({buffer,slot,module,rounds,timeout}){
  const a=new Int32Array(buffer);
  if(slot!==0){
    const {exports:e}=await WebAssembly.instantiate(module,{});
    e._initialize?.();
    const input=new Int32Array(e.memory.buffer,e.job_buffer(),14);
    const offset=(slot-1)*12;
    postMessage('ready');
    for(let id=1;id<=rounds;id++){
      waitFor(a,0,id,performance.now()+5000);
      input.set(a.subarray(16+offset,28+offset));
      input.set(a.subarray(40,42),12);
      const ptr=e.run_half(id);
      if(!ptr)throw Error('Trabajo SPU rechazado');
      a.set(new Int32Array(e.memory.buffer,ptr,12),48+offset);
      publish(a,slot,id);
    }
    return;
  }
  const {loadProgram}=await import('./ppc-elf.mjs');
  const {entry,code,memory:m,thread}=loadProgram(await (await fetch('cube.elf')).arrayBuffer());
  try{
    const io={read32:p=>m.read32(Number(p)),write32:(p,v)=>m.write32(Number(p),v>>>0)};
    const {exports:e}=await WebAssembly.instantiate(module,{env:{...io,geometry(id,src,dst){
      const words=new Int32Array(e.memory.buffer);
      a.set(words.subarray(src/4,src/4+26),16);
      const deadline=performance.now()+timeout;
      publish(a,0,id);
      waitFor(a,1,id,deadline);
      waitFor(a,2,id,deadline);
      words.set(a.subarray(48,72),dst/4);
      return id;
    }}});
    e._initialize?.();
    if(entry!==code.address || entry!==0x80000 || !m.read(entry,code.length).every((v,i)=>v===e.code_byte(i)) ||
      e.code_byte(code.length)!==256)throw Error('ELF distinto');
    const sync=await WebAssembly.compile(await (await fetch('cube.wasm')).arrayBuffer());
    const {exports:reference}=await WebAssembly.instantiate(sync,{env:io});
    reference._initialize?.();
    const {toc,tls,stack}=thread;
    const execute=program=>{
      const result=new Int32Array(rounds*24);
      const start=performance.now();
      for(let id=1;id<=rounds;id++){
        m.write32(toc+96,id);
        m.write32(toc+100,(-id)>>>0);
        program.cube(toc,tls,stack);
        if(m.read32(toc+168)!==id)throw Error('Acuse PPU incorrecto');
        for(let i=0;i<24;i++)result[24*(id-1)+i]=m.read32(toc+176+4*i);
      }
      return {result,ms:performance.now()-start};
    };
    const parallel=execute(e);
    m.write(toc,new Uint8Array(308));
    const serial=execute(reference);
    if(!serial.result.every((v,i)=>parallel.result[i]===v))throw Error('Coordenadas distintas');
    postMessage({ms:parallel.ms,serial:serial.ms,count:serial.result.length});
  }finally{m.releaseAll();}
}
self.onmessage=({data})=>run(data).catch(err=>postMessage({error:err.message}));
