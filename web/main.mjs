import './input-ui.mjs';
import {beginProbe,finishProbe} from './diagnostics-ui.mjs';
import {ReadOnlyVFS} from './vfs.mjs';
import {runStorageProbe} from './storage-fixture.mjs';
import { renderProbe, presentProbe } from './gpu.mjs';
const dl=document.querySelector('#capabilities');
for(const [name,ok] of Object.entries({'WebAssembly':typeof WebAssembly==='object','Web Workers':typeof Worker==='function','WebGPU':Boolean(navigator.gpu),'Gamepad API':typeof navigator.getGamepads==='function','Web Audio':typeof AudioContext==='function','Audio offline':typeof OfflineAudioContext==='function','Contexto seguro':isSecureContext,'Aislamiento cross-origin':crossOriginIsolated,'SharedArrayBuffer':typeof SharedArrayBuffer==='function','OPFS':typeof navigator.storage?.getDirectory==='function','IndexedDB':Boolean(globalThis.indexedDB)})){
  const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=ok?'Disponible':'No disponible';dl.append(dt,dd);
}
const button=document.querySelector('#run'),out=document.querySelector('#result');
button.addEventListener('click',()=>{
  button.disabled=true;out.textContent='Ejecutando…';out.dataset.state='running';
  const id=beginProbe('wasm');
  let worker,timer,done=false;
  const finish=(message,ok,metrics={},code=null,state=ok?'pass':'fail')=>{if(done)return;done=true;clearTimeout(timer);worker?.terminate();out.textContent=message;out.dataset.state=ok?'pass':'fail';button.disabled=false;finishProbe(id,state,metrics,code);};
  try{
    worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.type==='error')return finish(data.message,false,{},'worker');
      if(data.type!=='result')return finish('Respuesta inesperada',false,{},'unexpected');
      const r=data.result;finish(`${r.ok?'PASS':'FAIL'} · ABI ${r.abi} · Worker + WASM\nBytes big-endian: ${r.byteOrder} · Límites: ${r.bounds?'OK':'ERROR'}\nMemoria sintética: ${r.memoryBytes} bytes · 64 bits: ${r.wide?'OK':'ERROR'}\nFixture PPU: ${r.ppu.ok?'OK':'ERROR'} · r6=${r.ppu.result} · CIA=0x${r.ppu.cia}`,r.ok,{abi:r.abi,guestBytes:r.memoryBytes,linearBytes:r.linearBytes,ppuOK:r.ppu.ok},r.ok?null:'mismatch');
    };
    worker.onerror=(e)=>finish(e.message||'Error Worker',false,{},'worker');
    timer=setTimeout(()=>finish('Tiempo de prueba agotado',false,{},'timeout','timeout'),10000);
    worker.postMessage({type:'smoke'});
  }catch(e){finish(String(e),false,{},'exception');}
});
const gpu=document.querySelector('#gpu'),gpuOut=document.querySelector('#gpu-result');
gpu.addEventListener('click',async()=>{
  const id=beginProbe('gpu');
  gpu.disabled=true;gpuOut.textContent='Ejecutando…';gpuOut.dataset.state='running';
  try{
    const r=await renderProbe();
    presentProbe(document.querySelector('#canvas'),r);
    gpuOut.textContent=`${r.ok?'PASS':'FAIL'} · ${r.samples.filter(s=>s.ok).length}/${r.samples.length} píxeles verificados · ${r.width}×${r.height} RGBA8\n`+r.samples.map(s=>`${s.ok?'OK':'ERROR'} · ${s.name}: [${s.actual}] esperado [${s.expected}]`).join('\n');
    gpuOut.dataset.state=r.ok?'pass':'fail';
    finishProbe(id,r.ok?'pass':'fail',{samplesOK:r.samples.filter(s=>s.ok).length,samplesTotal:r.samples.length,width:r.width,height:r.height},r.ok?null:'mismatch');
  }catch(e){gpuOut.textContent=`No completado: ${e.message}`;gpuOut.dataset.state='fail';finishProbe(id,navigator.gpu?'fail':'unsupported',{},navigator.gpu?'exception':'unavailable');}
  finally{gpu.disabled=false;}
});

import { inspectDisc, discSummary } from './disc.mjs';
import {blockers,SessionLog} from './boot-services.mjs';
const log=new SessionLog();
function record(codes){
  document.querySelector('#blockers').textContent=log.record(codes)||'Sin bloqueos registrados.';
}
const files=document.querySelector('#local-files'),folder=document.querySelector('#local-folder'),fileOut=document.querySelector('#file-result');
let mounted=null, mountVersion=0;
function inspectSelection(file){
  const worker=new Worker(new URL('./boot-worker.mjs',import.meta.url),{type:'module'});
  let timer;
  return new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('Tiempo de carga agotado')),10000);
    worker.onerror=worker.onmessageerror=()=>reject(Error('Fallo del diagnóstico ELF'));
    worker.onmessage=({data})=>data.boot?resolve(data.boot):reject(Error(data.error));
    worker.postMessage(file);
  }).finally(()=>{clearTimeout(timer);worker.terminate();});
}
async function mount(input,other){
  const version=++mountVersion;
  mounted=null;other.value='';fileOut.dataset.state='running';fileOut.textContent='Inspeccionando…';
  try{
    const vfs=ReadOnlyVFS.fromFiles(input.files),list=vfs.list();
    if(!list.length){fileOut.textContent='Sin archivos.';return;}
    if(input===files && list.length===1 && /\.elf$/i.test(list[0].path)){
      const {bootSummary}=await import('./boot-check.mjs');
      if(version!==mountVersion)return;
      const boot=await inspectSelection(input.files[0]);
      if(version!==mountVersion)return;
      fileOut.textContent=bootSummary(boot);
      record(blockers(boot));
      fileOut.dataset.state=boot.executed?'pass':'other';
      return;
    }
    if (input === folder && list.some(({path}) => /(^|\/)(PS3_DISC\.SFB$|PS3_GAME\/)/.test(path))) {
      const result = await inspectDisc(vfs,{checkLoader:true});
      if (version !== mountVersion) return;
      mounted = vfs;
      fileOut.textContent = discSummary(result);
      const codes=blockers(result.boot);
      if(result.archives.failed)codes.push('INDICE_NO_VERIFICADO');
      if(!result.editionMatch)codes.push('OTRA_EDICION');
      record(codes);
      fileOut.dataset.state = codes.length ? 'other' : 'pass';
      return;
    }
    if (input === files && list.length === 1 && /\.psarc(_s)?$/i.test(list[0].path)) {
      const {openArchive} = await import('./psarc.mjs');
      const archive = await openArchive(vfs, list[0].path);
      if (version !== mountVersion) return;
      mounted = vfs;
      fileOut.textContent = 'PSARC · ' + archive.codec + ' · ' + archive.count +
        ' entradas · ' + archive.blocks + ' bloques · índice y cabecera: ' + archive.toc +
        ' bytes. Solo se comprobó la estructura.';
      fileOut.dataset.state = 'pass';
      return;
    }
    const first=list[0],length=Math.min(first.size,65536);
    const hash=await vfs.hashRange(first.path,0,length);
    if(version!==mountVersion)return;
    mounted=vfs;
    fileOut.textContent=`${list.length} archivos montados · solo lectura\n`+list.slice(0,10).map(x=>`${x.path} · ${x.size} bytes`).join('\n')+`\nSHA-256 de los primeros ${length} bytes de ${first.path}: ${hash}`;
    fileOut.dataset.state='pass';
  }catch(e){if(version===mountVersion){record(['ERROR_DE_LECTURA_O_FORMATO']);fileOut.textContent=`No completado: ${e.message}`;fileOut.dataset.state='fail';}}
}
files.addEventListener('change',()=>mount(files,folder));folder.addEventListener('change',()=>mount(folder,files));
document.querySelector('#unmount').addEventListener('click',()=>{++mountVersion;mounted=null;files.value='';folder.value='';fileOut.textContent='Sin archivos.';delete fileOut.dataset.state;});
const storageButton=document.querySelector('#storage-run'),storageOut=document.querySelector('#storage-result');
storageButton.addEventListener('click',async()=>{
  const id=beginProbe('storage');
  storageButton.disabled=true;storageOut.dataset.state='running';storageOut.textContent='Ejecutando…';
  try{const r=await runStorageProbe(document.querySelector('#save-backend').value);storageOut.textContent=`${r.ok?'PASS':'FAIL'} · ${r.kind} · lectura parcial: ${r.readOK} · reapertura: ${r.saveOK} · eliminación: ${r.deleteOK}`;storageOut.dataset.state=r.ok?'pass':'fail';finishProbe(id,r.ok?'pass':'fail',{readOK:r.readOK,saveOK:r.saveOK,deleteOK:r.deleteOK,opfs:r.kind==='OPFS'},r.ok?null:'mismatch');}
  catch(e){storageOut.textContent=`No completado: ${e.message}`;storageOut.dataset.state='fail';finishProbe(id,'fail',{},'exception');}
  finally{storageButton.disabled=false;}
});

const bench=document.querySelector('#benchmark-run'),benchOut=document.querySelector('#benchmark-result');
bench.addEventListener('click',()=>{
  const id=beginProbe('benchmark');bench.disabled=true;benchOut.textContent='Ejecutando…';benchOut.dataset.state='running';
  let worker,timer,done=false;
  function finish(state,metrics={},code=null){if(done)return;done=true;clearTimeout(timer);worker?.terminate();bench.disabled=false;benchOut.dataset.state=state==='pass'?'pass':'fail';benchOut.textContent=state==='pass'?`PASS · ${metrics.iterations} pares lectura/escritura · ${metrics.elapsedMs.toFixed(3)} ms · ${metrics.linearBytes} bytes WASM lineales`:`No completado: ${code??state}`;finishProbe(id,state,metrics,code);}
  try{worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(data?.type==='result'&&data.result)finish(data.result.ok?'pass':'fail',data.result,data.result.ok?null:'mismatch');else finish('fail',{},'worker');};worker.onerror=()=>finish('fail',{},'worker');timer=setTimeout(()=>finish('timeout',{},'timeout'),10000);worker.postMessage({type:'benchmark'});}catch{finish('fail',{},'exception');}
});

// Audio fixture: offline sample comparison and optional audible synthetic tone.
const audioButton=document.querySelector('#audio-run'),audioPlay=document.querySelector('#audio-play'),audioOut=document.querySelector('#audio-result');
import {runAudioProbe,playAudioTone} from './audio-fixture.mjs';
audioButton.addEventListener('click',async()=>{const id=beginProbe('audio');audioButton.disabled=true;audioOut.dataset.state='running';audioOut.textContent='Ejecutando…';let timer;
  try{const r=await Promise.race([runAudioProbe(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),10000);})]);audioOut.textContent=`${r.ok?'PASS':'FAIL'} · ${r.samplesOK}/${r.samplesTotal} muestras · ${r.sampleRate} Hz · error máximo ${r.maxError}`;audioOut.dataset.state=r.ok?'pass':'fail';finishProbe(id,r.ok?'pass':'fail',r,r.ok?null:'mismatch');}
  catch(e){const unsupported=typeof globalThis.OfflineAudioContext!=='function',timeout=e.message==='timeout';audioOut.textContent=`No completado: ${e.message}`;audioOut.dataset.state='fail';finishProbe(id,unsupported?'unsupported':timeout?'timeout':'fail',{},unsupported?'unavailable':timeout?'timeout':'exception');}
  finally{clearTimeout(timer);audioButton.disabled=false;}
});
audioPlay.addEventListener('click',async()=>{audioPlay.disabled=true;const out=document.querySelector('#audio-play-result');out.textContent='Reproduciendo tono…';try{const r=await playAudioTone();out.textContent=`Tono finalizado · dispositivo ${r.sampleRate} Hz (audibilidad por confirmar).`;}catch(e){out.textContent=`No completado: ${e.message}`;}finally{audioPlay.disabled=false;}});

import './integration-ui.mjs';
