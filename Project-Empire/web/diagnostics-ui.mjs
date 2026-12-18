import {createDiagnostics,storageSnapshot} from './diagnostics.mjs';
export const diagnostics=createDiagnostics();
const reportOut=document.querySelector('#diagnostic-report');
export function refreshDiagnostics(){
  const r=diagnostics.report();
  const latest=r.history.slice(-10).reverse();
  const heap=r.memory.jsHeapUsedBytes;
  reportOut.textContent=`Sesión: ${r.history.length} resultados (máximo 50) · ${r.pending.length} pendientes · ${r.errors.length} errores\nHeap JS: ${heap===null?'No disponible':`${heap} bytes (estimación)`}\n`+latest.map(x=>`${x.probe}: ${x.state.toUpperCase()} · ${x.durationMs??'N/D'} ms · ${JSON.stringify(x.metrics)}`).join('\n');
}
export function beginProbe(probe){const id=diagnostics.begin(probe);refreshDiagnostics();return id;}
export function finishProbe(id,state,metrics={},error=null){diagnostics.finish(id,state,metrics,error);refreshDiagnostics();}
window.addEventListener('error',()=>{diagnostics.recordError('global-error');refreshDiagnostics();});
window.addEventListener('unhandledrejection',()=>{diagnostics.recordError('unhandled-rejection');refreshDiagnostics();});
document.querySelector('#diag-refresh').addEventListener('click',refreshDiagnostics);
document.querySelector('#diag-clear').addEventListener('click',()=>{diagnostics.clear();refreshDiagnostics();});
document.querySelector('#diag-export').addEventListener('click',async()=>{
  const b=document.querySelector('#diag-export');b.disabled=true;
  try {
    const r=diagnostics.report();r.storage=await storageSnapshot();
    const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='project-empire-diagnostics.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{diagnostics.recordError('exception');refreshDiagnostics();}finally{b.disabled=false;}
});
refreshDiagnostics();
