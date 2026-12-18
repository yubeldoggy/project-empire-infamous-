import {request,matchesResponse} from './session-protocol.mjs';
import {beginProbe,finishProbe} from './diagnostics-ui.mjs';
const button=document.querySelector('#integration-run'),out=document.querySelector('#integration-result');let seq=0;
button.addEventListener('click',()=>{const id=++seq,p=beginProbe('integration');button.disabled=true;out.textContent='Ejecutando…';let worker,timer,done=false;
  function finish(state,r={},code=null){if(done)return;done=true;clearTimeout(timer);worker?.terminate();button.disabled=false;out.dataset.state=state==='pass'?'pass':'fail';out.textContent=state==='pass'?`PASS · ${r.checksOK}/${r.checksTotal} comprobaciones · ${r.steps} pasos sintéticos\n${JSON.stringify(r.trace)}`:`No completado: ${code??state}`;finishProbe(p,state,r,code);}
  try{worker=new Worker(new URL('./integration-worker.mjs',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(!matchesResponse(data,id))return finish('fail',{},'unexpected');finish(data.result.ok?'pass':'fail',data.result,data.result.ok?null:'mismatch');};worker.onerror=()=>finish('fail',{},'worker');timer=setTimeout(()=>finish('timeout',{},'timeout'),10000);worker.postMessage(request(id));}catch{finish('fail',{},'exception');}
});
