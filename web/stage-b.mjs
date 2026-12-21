import {rangeClient} from './range-channel.mjs';
import {renderProbe,presentProbe} from './gpu.mjs';
import {sceneFIFO} from './rsx-plan.mjs';
import {textureBank} from './texture-memory.mjs';
import {TextureCache} from './texture-cache.mjs';

function check(ok,message) {
  if (!ok) throw Error(message);
}

async function workerProbe() {
  const worker = new Worker('./range-probe-worker.mjs',{type:'module'});
  const client = rangeClient(m=>worker.postMessage(m),4);
  const out = new Uint8Array(6).fill(170);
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
    const pending = client.read(0,4,out);
    await held;
    const pong = wait('pong');
    worker.postMessage('ping');
    await pong;
    client.cancel();
    check((await pending).status === 'cancelled','No se canceló');
    check((await client.read(0,1,out)).status === 'busy','Proveedor sin límite');
    worker.postMessage('release');
    const result = await client.read(2,4,out.subarray(1));
    check(result.status === 'ok' && result.valid === 2 &&
      out.join() === '170,18,19,170,170,170','Escritura fuera de rango');
    return 'L2/L4 · Worker respondió durante la espera, canceló y volvió a leer';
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
  const adapter = await navigator.gpu?.requestAdapter();
  check(adapter,'WebGPU bloqueado o sin adaptador');
  const device = await adapter.requestDevice();
  const bank = textureBank(), cache = new TextureCache(device,bank.memory,32);
  const colors = [0xffff0000,0xff00ff00,0xff0000ff,0xffffffff];
  const inputs = {A:colors,black:Array(4).fill(0xff000000),B:[...colors].reverse()};
  const frames = [], session = crypto.randomUUID();
  try {
    for (const pattern of ['A','black','A','A','B']) {
      const frame = {session,id:frames.length+1,pattern,produced:performance.now()};
      inputs[pattern].forEach((argb,i)=>bank.memory.write32(bank.base+4*i,argb));
      const result = await renderProbe(navigator.gpu,sceneFIFO(),bank,null,cache,
        ()=>{frame.submitted=performance.now();});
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
    cache.close();
    device.destroy();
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
