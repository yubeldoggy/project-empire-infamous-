import { inspectWasm, benchmarkWasm } from './runtime.mjs';
self.addEventListener('message',async ({data})=>{
  if(!['smoke','benchmark'].includes(data?.type))return;
  try{
    const response=await fetch(new URL('./wasm/empire.wasm',import.meta.url));
    if(!response.ok)throw new Error(`HTTP ${response.status}`);
    const bytes=await response.arrayBuffer();
    self.postMessage({type:'result',result:await (data.type==='smoke'?inspectWasm(bytes):benchmarkWasm(bytes))});
  }catch(error){self.postMessage({type:'error',message:String(error)});}
});
