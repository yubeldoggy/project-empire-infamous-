// Local-only diagnostics. Reports contain only allowlisted scalar data, never paths or error text.
export const PROBES = Object.freeze(['wasm','gpu','storage','benchmark','audio','input','integration']);
const STATES = new Set(['pass','fail','unsupported','timeout']);
const ERRORS = new Set(['exception','worker','unexpected','timeout','unavailable','mismatch','global-error','unhandled-rejection']);
const METRICS = Object.freeze({wasm:['abi','guestBytes','linearBytes','ppuOK'],gpu:['samplesOK','samplesTotal','width','height'],storage:['readOK','saveOK','deleteOK','opfs'],benchmark:['iterations','elapsedMs','checksum','linearBytes','guestBytes'],audio:['frames','samplesOK','samplesTotal','maxError','sampleRate','underrun'],input:['checksOK','checksTotal','packetBytes'],integration:['checksOK','checksTotal','steps','tick','faults']});
const nonnegative = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const round = n => Math.round(n*1000)/1000;
export function capabilities(env=globalThis) {
  const n=env.navigator;
  const result={wasm:typeof env.WebAssembly==='object',workers:typeof env.Worker==='function',webgpu:Boolean(n?.gpu),secure:env.isSecureContext===true,isolated:env.crossOriginIsolated===true,sharedMemory:typeof env.SharedArrayBuffer==='function',opfs:typeof n?.storage?.getDirectory==='function',indexedDB:Boolean(env.indexedDB),webAudio:typeof env.AudioContext==='function',offlineAudio:typeof env.OfflineAudioContext==='function',gamepad:typeof n?.getGamepads==='function',storageEstimate:typeof n?.storage?.estimate==='function'};
  return result;
}
export function memorySnapshot(env=globalThis){
  const mem=env.performance?.memory;
  return {jsHeapUsedBytes:nonnegative(mem?.usedJSHeapSize)?mem.usedJSHeapSize:null,jsHeapLimitBytes:nonnegative(mem?.jsHeapSizeLimit)?mem.jsHeapSizeLimit:null};
}
export async function storageSnapshot(env=globalThis){
  try {const s=await env.navigator?.storage?.estimate?.(); return {usageBytes:nonnegative(s?.usage)?s.usage:null,quotaBytes:nonnegative(s?.quota)?s.quota:null};}
  catch {return {usageBytes:null,quotaBytes:null};}
}
export function createDiagnostics({env=globalThis,now=()=>env.performance.now(),limit=50}={}){
  if(!Number.isInteger(limit)||limit<1||limit>200)throw new RangeError('Invalid history limit');
  let sequence=0,history=[],errors=[];
  const active=new Map();
  const push=(list,value)=>{list.push(value);if(list.length>limit)list.shift();};
  function recordError(code){if(!ERRORS.has(code))code='exception';push(errors,{code});}
  return Object.freeze({
    begin(probe){if(!PROBES.includes(probe))throw new RangeError('Unknown probe');const id=++sequence;active.set(id,{probe,start:now()});return id;},
    finish(id,state,metrics={},error=null){
      if(!STATES.has(state))throw new RangeError('Unknown state');
      const a=active.get(id);if(!a)return false;active.delete(id);
      const clean={};for(const key of METRICS[a.probe]){const v=metrics?.[key];if(typeof v==='boolean'||nonnegative(v))clean[key]=v;}
      const ms=now()-a.start;
      const item={id,probe:a.probe,state,durationMs:nonnegative(ms)?round(ms):null,metrics:clean};
      if(error){item.error=ERRORS.has(error)?error:'exception';recordError(item.error);}
      push(history,item);return true;
    },
    recordError,
    clear(){history=[];errors=[];active.clear();},
    report(){return {schema:1,project:'Project Empire',version:'0.1.0',scope:'synthetic-only',capabilities:capabilities(env),memory:memorySnapshot(env),pending:[...active.values()].map(x=>x.probe),history:history.map(x=>({...x,metrics:{...x.metrics}})),errors:errors.map(x=>({...x}))};}
  });
}
