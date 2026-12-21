import {rangeClient} from './range-channel.mjs';
import {probeSession,presentProbe} from './gpu.mjs';
import {sceneFIFO} from './rsx-plan.mjs';
import {textureBank} from './texture-memory.mjs';
import {instantiateCore} from './wasm-core.mjs';
import {createGuestMemory} from './memory.mjs';

function check(ok,message) {
  if (!ok) throw Error(message);
}

async function workerProbe() {
  const response = await fetch('./wasm/empire.wasm');
  check(response.ok,'Falta el núcleo WASM');
  const core = await instantiateCore(await response.arrayBuffer());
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
    const read = client.readGuest(2,4,core,start+1);
    core.memory.grow(1);
    const result = await read;
    check(result.status === 'ok' && result.valid === 2 &&
      guest.read(start,4) === 0xaa1213aan && guest.read(start+4,2) === 0xaaaan,
      'Escritura fuera de rango');
    return 'Worker → WASM · cancelación, crecimiento, lectura parcial y límites verificados';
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
      const {image:result,generation,uploads} = await renderer.draw(sceneFIFO(),
        ()=>{frame.submitted=performance.now();});
      frame.generation = generation;
      if (frame.id === 4)
        check(generation > previousGeneration && uploads === 1,'Recuperación incompleta');
      previousGeneration = generation;
      frame.read = performance.now();
      const image = sample(result);
      check(frame.submitted !== undefined && matches(image.pixels,pattern),'GPU #'+frame.id);
      const status = deliver(canvas,frame,image);
      log({...frame,status});
      check(status === 'ok','Lienzo #'+frame.id);
      frames.push(image);
    }
    // Replay on a separate canvas. A byte comparison alone cannot detect G2.
    const control = document.createElement('canvas');
    presentProbe(control,frames[2]);
    const G2 = deliver(control,{pattern:'A'},null);
    const G3 = deliver(control,{pattern:'black'},frames[0]);
    log({G1:frames.length,G2,G3});
    check(G2 === 'missing-write' && G3 === 'stale-pixels','Control negativo');
  } finally {
    renderer.close();
  }
}

const run = document.querySelector('#run'), report = document.querySelector('#report');
run.onclick = async () => {
  run.disabled = true;
  report.textContent = '';
  const log = item => { report.textContent += JSON.stringify(item)+'\n'; };
  try {
    log(await workerProbe());
    await graphics(document.querySelector('canvas'),log);
    log('OK');
  } catch (error) {
    log({error:error.message});
  } finally { run.disabled = false; }
};
