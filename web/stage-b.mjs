import {rangeClient} from './range-channel.mjs';
import {syncProbe} from './sync-probe.mjs';
import {probeSession,presentProbe} from './gpu.mjs';
import {sceneFIFO} from './rsx-plan.mjs';
import {textureBank} from './texture-memory.mjs';
import {instantiateCore} from './wasm-core.mjs';
import {createGuestMemory} from './memory.mjs';
import {history as slotHistory} from './save-history.mjs';
import {openSaveStore} from './save-store.mjs';

function check(ok,message) {
  if (!ok) throw Error(message);
}

const show = (id,value) => { document.getElementById(id).textContent = value; };
const kib = bytes => (bytes/1024).toLocaleString('es')+' KiB';
const ms = value => value.toLocaleString('es',{minimumFractionDigits:2,maximumFractionDigits:2})+' ms';
const timeline = document.querySelector('#timeline');

function updateFrame(frame,stats) {
  const elapsed = frame.verified-frame.produced;
  show('resident',kib(stats.residentBytes));
  show('textures',frame.textureBytes+' B');
  show('uploads',frame.uploads);
  show('generation',frame.generation);
  show('progress',frame.id+' de 5 cuadros verificados');
  const row = document.createElement('li');
  const bar = document.createElement('meter');
  const label = document.createElement('span');
  label.textContent = ms(elapsed);
  bar.setAttribute('aria-label','Duración del cuadro '+frame.id+' en milisegundos');
  bar.max = Math.max(1,elapsed,timeline.querySelector('meter')?.max ?? 0);
  bar.value = elapsed;
  for (const previous of timeline.querySelectorAll('meter')) previous.max = bar.max;
  row.append('#'+frame.id+' · D'+frame.generation,bar,label);
  timeline.append(row);
}

async function workerProbe() {
  const response = await fetch('./wasm/empire.wasm');
  check(response.ok,'Falta el núcleo WASM');
  const core = await instantiateCore(await response.arrayBuffer());
  const initial = core.memory.buffer.byteLength;
  show('wasm',kib(initial));
  const guest = createGuestMemory(core);
  const start = guest.size-6;
  for (let i=0;i<6;i++) guest.write(start+i,1,170n);
  const worker = new Worker('./range-probe-worker.mjs',{type:'module'});
  const client = rangeClient(m=>worker.postMessage(m),4);
  let signal, timer;
  const wait = expected => new Promise((resolve,reject) => {
    timer = setTimeout(()=>reject(Error('Sin respuesta: '+expected)),5000);
    signal = data => {
      if (data === expected) {
        clearTimeout(timer);
        resolve();
      }
    };
  });
  worker.onmessage = ({data}) => {
    if (typeof data === 'string') signal?.(data);
    else client.receive(data);
  };
  try {
    worker.postMessage('hold');
    const held = wait('held');
    const pending = client.readGuest(0,4,core,start);
    await held;
    const pong = wait('pong');
    worker.postMessage('ping');
    await pong;
    client.cancel();
    check((await pending).status === 'cancelled','No se canceló');
    check((await client.readGuest(0,1,core,start)).status === 'busy','Proveedor sin límite');
    worker.postMessage('release');
    const started = performance.now();
    const read = client.readGuest(2,4,core,start+1);
    core.memory.grow(1);
    const result = await read;
    const elapsed = performance.now()-started;
    check(result.status === 'ok' && result.valid === 2 &&
      guest.read(start,4) === 0xaa1213aan && guest.read(start+4,2) === 0xaaaan,
      'Escritura fuera de rango');
    const capacity = core.memory.buffer.byteLength;
    show('wasm',kib(capacity));
    show('growth','+'+kib(capacity-initial));
    show('valid',result.valid+' B');
    show('latency',ms(elapsed));
    return {worker:'ok',capacity,initial,valid:result.valid,readMs:elapsed};
  } finally {
    clearTimeout(timer);
    client.close();
    worker.terminate();
  }
}

// Sample the four quadrants away from the central depth triangle.
function sample({pixels,width}) {
  const rgba = new Uint8ClampedArray(16);
  for (const [i,[x,y]] of [[20,16],[60,16],[20,48],[60,48]].entries()) {
    const pos = (y*width+x)*4;
    rgba.set(pixels.subarray(pos,pos+4),4*i);
  }
  return {width:2,height:2,pixels:rgba};
}

const expected = {
  A:[255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,255],
  black:[0,0,0,255, 0,0,0,255, 0,0,0,255, 0,0,0,255],
  B:[255,255,255,255, 0,0,255,255, 0,255,0,255, 255,0,0,255]
};
const matches = (bytes,pattern) => expected[pattern].every((v,i)=>bytes[i]===v);

function deliver(canvas,frame,image) {
  if (image) presentProbe(canvas,image,()=>{frame.written=performance.now();});
  const pixels = canvas.getContext('2d').getImageData(0,0,2,2).data;
  if (frame.written === undefined) return 'missing-write';
  if (!matches(pixels,frame.pattern)) return 'stale-pixels';
  frame.verified = performance.now();
  return 'ok';
}

async function graphics(canvas,log) {
  const bank = textureBank(), renderer = probeSession(navigator.gpu,bank);
  const colors = [0xffff0000,0xff00ff00,0xff0000ff,0xffffffff];
  const inputs = {A:colors,black:Array(4).fill(0xff000000),B:[...colors].reverse()};
  const frames = [], session = crypto.randomUUID();
  let previousGeneration = 0;
  try {
    for (const pattern of ['A','black','A','A','B']) {
      const frame = {session,id:frames.length+1,pattern,produced:performance.now()};
      if (frame.id !== 4)
        inputs[pattern].forEach((argb,i)=>bank.memory.write32(bank.base+4*i,argb));
      if (frame.id === 4) await renderer.simulateLoss();
      const {image:result,generation,uploads,textureBytes} = await renderer.draw(sceneFIFO(),
        ()=>{frame.submitted=performance.now();});
      Object.assign(frame,{generation,uploads,textureBytes});
      if (frame.id === 4)
        check(generation > previousGeneration && uploads === 1,'Recuperación incompleta');
      previousGeneration = generation;
      frame.read = performance.now();
      const image = sample(result);
      check(frame.submitted !== undefined && matches(image.pixels,pattern),'GPU #'+frame.id);
      const status = deliver(canvas,frame,image);
      log({...frame,status});
      check(status === 'ok','Lienzo #'+frame.id);
      updateFrame(frame,bank.memory.usage);
      show('peak',kib(bank.memory.usage.peakBytes)+' / '+kib(bank.memory.stats.budgetBytes));
      frames.push(image);
    }
    // Replay on a separate canvas. A byte comparison alone cannot detect G2.
    const control = document.createElement('canvas');
    presentProbe(control,frames[2]);
    const G2 = deliver(control,{pattern:'A'},null);
    const G3 = deliver(control,{pattern:'black'},frames[0]);
    log({G1:frames.length,G2,G3});
    check(G2 === 'missing-write' && G3 === 'stale-pixels','Control negativo');
    return bank.memory.usage.peakBytes;
  } finally {
    renderer.close();
    const {before,after}=bank.memory.releaseAll();
    show('reclaimed',kib(after.reclaimedBytes));
    show('failures',after.budgetFailures);
    show('remaining',kib(after.residentBytes));
    const clean=!(before.watchedPages || after.mappedBytes || after.residentBytes || after.watchedPages);
    show('cleanup',clean?'Cierre verificado · sin páginas ni observadores pendientes':
      'Revisar el cierre · se detectaron recursos pendientes');
    log({before,after});
    check(clean,'Recursos pendientes al cerrar');
  }
}

const save=document.querySelector('#save'), load=document.querySelector('#load');
const slot=document.querySelector('#slot');
let summary=null;
slot.onchange=()=>show('saved','Ranura '+slot.value+' seleccionada');
async function useSlot(writing) {
  const name='monitor-'+slot.value;
  const payload=writing ? new TextEncoder().encode(JSON.stringify(summary)) : undefined;
  load.disabled=save.disabled=slot.disabled=true;
  try {
    check(navigator.locks && crypto.subtle,'El guardado requiere un contexto seguro con Web Locks');
    await navigator.locks.request(name,async()=>{
      const store=await openSaveStore();
      try {
        const record=await slotHistory(store,name,payload);
        if(!record) return show('saved','Ranura vacía');
        const {date,peak,readMs,frames}=JSON.parse(new TextDecoder().decode(record.data));
        const action=writing?'Guardado':record.recovered?'Recuperado desde respaldo':'Recuperado';
        show('saved',action+' · '+store.kind+' · versión '+record.version+' · '+
          new Date(date).toLocaleString('es')+' · lectura '+ms(readMs)+' · pico '+kib(peak)+
          ' · '+frames+' cuadros verificados');
      } finally { store.close(); }
    });
  } catch(error) { show('saved','Operación fallida · '+error.message); }
  finally { load.disabled=slot.disabled=false; save.disabled=!summary; }
}
save.onclick=()=>useSlot(true);
load.onclick=()=>useSlot(false);

const run = document.querySelector('#run'), report = document.querySelector('#report');
run.onclick = async () => {
  run.disabled = true;
  summary=null;
  save.disabled=true;
  show('cleanup','Comprobación pendiente');
  report.textContent = '';
  timeline.replaceChildren();
  document.querySelectorAll('dd').forEach(field=>{field.textContent='—';});
  document.querySelector('canvas').width = 2;
  show('progress','0 de 5 cuadros verificados');
  show('state','Leyendo datos…');
  const log = item => { report.textContent += JSON.stringify(item)+'\n'; };
  try {
    const worker=await workerProbe();
    log(worker);
    show('state','Verificando WebGPU…');
    const peak=await graphics(document.querySelector('canvas'),log);
    summary={date:Date.now(),peak,readMs:worker.readMs,frames:timeline.childElementCount};
    save.disabled=slot.disabled;
    show('state','Diagnóstico completado');
    log('OK');
  } catch (error) {
    show('state','Interrumpido · '+error.message);
    log({error:error.message});
  } finally { run.disabled = false; }
};
run.disabled = false;

const sync = document.querySelector('#sync');
sync.onclick = async () => {
  sync.disabled = true;
  show('sync-result','Comprobando aislamiento y señales…');
  const messages = {
    isolation:'Se necesita un contexto seguro con aislamiento de origen. Usa el servidor local del proyecto.',
    unsupported:'El navegador necesita Workers, SharedArrayBuffer y Atomics.waitAsync.',
    timeout:'Se agotó el plazo de 5 segundos. Puedes repetir la prueba.',
    failed:'Falló la comunicación. Puedes repetir la prueba.'
  };
  try {
    const result = await syncProbe();
    show('sync-result',result.status === 'ok'
      ? 'Aislamiento activo · '+result.rounds+'/2 señales verificadas · '+result.bytes+' B compartidos'
      : messages[result.status]);
  } catch { show('sync-result',messages.failed); }
  finally { sync.disabled = false; }
};
sync.disabled = false;
