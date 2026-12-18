import {instantiateCore} from './wasm-core.mjs';
import {validateConfig} from './session-config.mjs';
import {createGuestMemory} from './memory.mjs';
import {ReadOnlyVFS} from './vfs.mjs';
import {SERVICE,createServices} from './service-fixture.mjs';
import {FixtureScheduler} from './scheduler-fixture.mjs';
import {createTrace} from './session-trace.mjs';
import {keyboardState,encodePad} from './input-pad.mjs';
import {StereoRing,decodeGuestStereo} from './audio-pcm.mjs';
export async function runIntegration(bytes,settings={}){
  const config=validateConfig(settings),trace=createTrace(config.traceLimit);
  const e = await instantiateCore(bytes);
  if(e.empire_abi_version()!==1)throw new Error('ABI incompatible');
  const mem=createGuestMemory(e);mem.reset();const scheduler=new FixtureScheduler(),services=createServices(mem,()=>BigInt(scheduler.tick));
  const source=new Uint8Array([0x12,0x34,0x56,0x78]);
  const vfs=new ReadOnlyVFS([{path:'fixture/data',blob:new Blob([source])}]);
  const block=await vfs.read('fixture/data',0,4),value=BigInt(new DataView(block.buffer).getUint32(0));
  trace.record('load',0);const checks=[];let stage=0;
  scheduler.add(1,t=>{if(stage++===0){checks.push(services.dispatch(SERVICE.WRITE_WORD,[32n,value]).ok);trace.record('write',t);return {sleep:2};}
    const r=services.dispatch(SERVICE.READ_WORD,[32n]);checks.push(r.ok&&r.value===0x12345678n);trace.record('read',t);return 'done';});
  scheduler.add(2,t=>{const packet=encodePad(keyboardState(new Set(['Space'])));checks.push(packet.length===132&&new DataView(packet.buffer).getUint16(10)===0x40);trace.record('input',t);
    const pcm=new Uint8Array(8),d=new DataView(pcm.buffer);d.setFloat32(0,.25);d.setFloat32(4,-.5);
    const ring=new StereoRing(2);checks.push(ring.push(decodeGuestStereo(pcm)));const out=ring.pull(1);checks.push(out[0]===.25&&out[1]===-.5);trace.record('audio',t);
    const time=services.dispatch(SERVICE.CLOCK,[]);checks.push(time.ok&&time.value===BigInt(t));return 'done';});
  const r=scheduler.run(config.maxSteps);trace.record(r.complete&&!r.faults?'done':'fault',r.tick);
  return {ok:r.complete&&!r.faults&&checks.length===6&&checks.every(Boolean),checksOK:checks.filter(Boolean).length,checksTotal:6,steps:r.steps,tick:r.tick,faults:r.faults,trace:trace.snapshot()};
}
