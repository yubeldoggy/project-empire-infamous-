import {SharedStereo,audioBuffer} from './audio-shared.mjs';
import {GUEST_RATE} from './audio-pcm.mjs';

const play=document.querySelector('#stream-play'), result=document.querySelector('#stream-result');
const volume=document.querySelector('#stream-volume'), size=document.querySelector('#stream-size');
play.onclick=async()=>{
  let context,worker,node,timer;
  if(!globalThis.crossOriginIsolated || typeof SharedArrayBuffer!=='function'){
    result.textContent='Se necesita aislamiento de origen. Usa el servidor local de Empire.';
    return;
  }
  play.disabled=size.disabled=true;
  result.textContent='Preparando audio…';
  try{
    const frames=GUEST_RATE, buffer=audioBuffer(Number(size.value)), ring=new SharedStereo(buffer);
    context=new AudioContext({sampleRate:GUEST_RATE,latencyHint:'interactive'});
    const gain=context.createGain();
    gain.gain.value=Number(volume.value)/100;
    volume.oninput=()=>gain.gain.setTargetAtTime(Number(volume.value)/100,context.currentTime,0.01);
    gain.connect(context.destination);
    const deadline=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Tiempo agotado')),6000);
    });
    await Promise.race([deadline,Promise.all([context.resume(),
      context.audioWorklet.addModule(new URL('./audio-worklet.mjs',import.meta.url))])]);
    node=new AudioWorkletNode(context,'empire-stereo',{numberOfInputs:0,numberOfOutputs:1,
      outputChannelCount:[2],processorOptions:{buffer,frames}});
    worker=new Worker(new URL('./audio-worker.mjs',import.meta.url),{type:'module'});
    const started=performance.now();
    let startMs,queueMs;
    await Promise.race([deadline,new Promise((resolve,reject)=>{
      worker.onerror=node.onprocessorerror=()=>reject(Error('Fallo del transporte'));
      node.port.onmessage=({data})=>{if(data==='done') resolve();};
      worker.onmessage=({data})=>{
        startMs=performance.now()-started;
        queueMs=data.ready*1000/GUEST_RATE;
        result.textContent='Reproduciendo · cola inicial '+queueMs.toFixed(1)+' ms';
        node.connect(gain);
      };
      worker.postMessage({buffer,frames});
    })]);
    const stats=ring.stats();
    if(stats.frames!==frames) throw Error('Entrega incompleta');
    result.textContent=stats.frames+' cuadros estéreo · preparación '+startMs.toFixed(1)+
      ' ms · cola inicial '+queueMs.toFixed(1)+' ms · bloques con faltantes '+stats.stalls+
      ' · silencio añadido '+(stats.missing*1000/GUEST_RATE).toFixed(2)+' ms';
    result.dataset.state=stats.missing?'fail':'pass';
  }catch(error){
    result.textContent='Audio compartido no completado · '+error.message;
    result.dataset.state='fail';
  }finally{
    clearTimeout(timer);
    volume.oninput=null;
    worker?.terminate();
    node?.disconnect();
    node?.port.close();
    await context?.close().catch(()=>{});
    play.disabled=size.disabled=false;
  }
};
