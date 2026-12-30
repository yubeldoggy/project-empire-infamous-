export async function coherenceProbe(){
  if(!globalThis.crossOriginIsolated || typeof SharedArrayBuffer==='undefined')
    return {status:'sin aislamiento'};
  const rounds=256, buffer=new SharedArrayBuffer(256);
  const line=new Uint8Array(buffer,128);
  line.fill(0xa5,4);
  const workers=[];
  let timer;
  try{
    const jobs=['PPU','SPU'].map(role=>new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./coherence-worker.mjs',import.meta.url),{type:'module'});
      workers.push(worker);
      worker.onerror=worker.onmessageerror=()=>reject(Error('Fallo de Worker '+role));
      worker.onmessage=({data})=>resolve(data);
      worker.postMessage({role,rounds,buffer});
    }));
    const agents=await Promise.race([Promise.all(jobs),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Tiempo de concurrencia agotado')),9000);
    })]);
    const value=new DataView(buffer).getUint32(128);
    const retries=agents.reduce((sum,a)=>sum+a.retries,0);
    if(value!==rounds*3 || agents.some(a=>a.completed!==rounds) || retries<1 ||
      Atomics.load(new Int32Array(buffer),0)!==rounds*4 || !line.subarray(4).every(x=>x===0xa5))
      throw Error('Se perdió una actualización o cambió la línea compartida');
    return {status:'ok',value,retries,agents};
  }finally{
    clearTimeout(timer);
    for(const worker of workers)worker.terminate();
  }
}
