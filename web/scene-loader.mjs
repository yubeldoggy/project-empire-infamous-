// Fixed scene layout, target and material per device.
const cache=new WeakMap();
export function pipelineFor(device,key,create){
  if(!cache.has(device))cache.set(device,new Map());
  const entries=cache.get(device);
  if(!entries.has(key)){
    const pending=Promise.resolve().then(create);
    if(entries.size>=8)entries.delete(entries.keys().next().value);
    entries.set(key,pending);
    pending.catch(()=>{if(entries.get(key)===pending)entries.delete(key);});
  }
  return entries.get(key);
}

export async function loadMeshes(jobs,consume,limit=2){
  const queue=jobs.slice(), workers=[];
  try{
    const lanes=Array.from({length:Math.min(queue.length,limit)},async()=>{
      const w=new Worker(new URL('./mesh-worker.mjs',import.meta.url),{type:'module'});
      workers.push(w);
      while(queue.length){
        const job=queue.shift();
        const mesh=await new Promise((resolve,reject)=>{
          w.onmessage=e=>resolve(e.data);
          w.onerror=e=>reject(Error(e.message));
          w.onmessageerror=()=>reject(Error('Invalid mesh message'));
          w.postMessage(job);
        });
        consume(job,mesh);
      }
    });
    await Promise.all(lanes);
  }finally{for(const w of workers)w.terminate();}
}
