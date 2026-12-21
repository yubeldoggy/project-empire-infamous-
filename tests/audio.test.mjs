import test from 'node:test';
import {audioBuffer,SharedStereo} from '../web/audio-shared.mjs';
import assert from 'node:assert/strict';
import {StereoRing,decodeGuestStereo,resampleStereo,gainStereo,makeTone,frameTimeUs} from '../web/audio-pcm.mjs';
import {prepareAudioFixture,runAudioProbe} from '../web/audio-fixture.mjs';
import {createDiagnostics,capabilities} from '../web/diagnostics.mjs';

test('PCM compartido conserva ambos canales al envolver y rechaza el exceso',()=>{
  const buffer=audioBuffer(3), tx=new SharedStereo(buffer), rx=new SharedStereo(buffer);
  assert.ok(tx.push(Float32Array.of(1,-1,2,-2)));
  assert.equal(tx.push(Float32Array.of(7,7,8,8)),false);
  assert.equal(rx.pull(new Float32Array(1),new Float32Array(1),4),1);
  assert.ok(tx.push(Float32Array.of(3,-3,4,-4)));
  const left=new Float32Array(4),right=new Float32Array(4);
  assert.equal(rx.pull(left,right,3),3);
  assert.deepEqual([...left],[2,3,4,0]);
  assert.deepEqual([...right],[-2,-3,-4,0]);
  assert.deepEqual(rx.stats(),{frames:4,missing:0,stalls:0});
});

test('un retraso inserta silencio y reanuda sin descartar muestras',()=>{
  const ring=new SharedStereo(audioBuffer(2));
  const l=Float32Array.of(1,1),r=Float32Array.of(1,1);
  assert.equal(ring.pull(l,r,2),0);
  assert.deepEqual([...l,...r],[0,0,0,0]);
  ring.push(Float32Array.of(0.25,-0.25));
  assert.equal(ring.pull(l,r,1),1);
  assert.deepEqual([...l,...r],[0.25,0,-0.25,0]);
  assert.deepEqual(ring.stats(),{frames:1,missing:2,stalls:1});
});
const f=(...v)=>Float32Array.from(v);
test('BE float32 stereo and byte offset',()=>{const bytes=new Uint8Array(20),view=new DataView(bytes.buffer);[0.5,-0.25,1,-1].forEach((x,i)=>view.setFloat32(4+i*4,x,false));assert.deepEqual(decodeGuestStereo(bytes.subarray(4)),f(.5,-.25,1,-1));});
test('reject malformed and nonfinite guest data',()=>{assert.throws(()=>decodeGuestStereo(new Uint8Array(7)));const a=new Uint8Array(8);new DataView(a.buffer).setFloat32(0,Infinity,false);assert.throws(()=>decodeGuestStereo(a));});
test('ring FIFO, wrap, stereo separation',()=>{const r=new StereoRing(3);assert.ok(r.push(f(1,2,3,4)));assert.deepEqual(r.pull(1),f(1,2));assert.ok(r.push(f(5,6,7,8)));assert.deepEqual(r.pull(3),f(3,4,5,6,7,8));assert.equal(r.queued,0);});
test('ring overflow rejects whole block without changing queue',()=>{const r=new StereoRing(2);r.push(f(1,2));assert.equal(r.push(f(3,4,5,6)),false);assert.equal(r.queued,1);assert.deepEqual(r.pull(1),f(1,2));assert.equal(r.stats().rejected,2);});
test('ring underflow zero fills and counts missing frames',()=>{const r=new StereoRing(2);r.push(f(1,-1));assert.deepEqual(r.pull(3),f(1,-1,0,0,0,0));assert.deepEqual(r.stats(),{capacity:2,queued:0,pushed:1,pulled:1,underrun:2,rejected:0});});
test('invalid input leaves queue intact',()=>{const r=new StereoRing(2);r.push(f(1,2));assert.throws(()=>r.push(f(NaN,0)));assert.throws(()=>r.push(f(1)));assert.throws(()=>r.pull(-1));assert.deepEqual(r.pull(1),f(1,2));assert.throws(()=>new StereoRing(0));});
test('deterministic ring differential against array queue',()=>{let s=7;const next=()=>s=(Math.imul(s,1664525)+1013904223)>>>0;const r=new StereoRing(17),q=[];for(let i=0;i<1024;i++){const n=next()%9;if(next()&256){const data=f(...Array.from({length:n*2},()=>next()%1000));const ok=q.length/2+n<=17;assert.equal(r.push(data),ok);if(ok)q.push(...data);}else{const expected=q.splice(0,n*2);while(expected.length<n*2)expected.push(0);assert.deepEqual(r.pull(n),f(...expected));}assert.equal(r.queued,q.length/2);}});
test('resampling known interpolation and end clamp',()=>{assert.deepEqual(resampleStereo(f(0,1,1,0),24000,48000),f(0,1,.5,.5,1,0,1,0));});
test('resampling rate conversion, identity and empty',()=>{const x=makeTone(4800);assert.equal(resampleStereo(x,48000,44100).length,8820);assert.deepEqual(resampleStereo(x,48000,48000),x);assert.deepEqual(resampleStereo(f(),48000,44100),f());assert.throws(()=>resampleStereo(x,0,44100));assert.throws(()=>resampleStereo(new Float32Array(65536*2),8000,192000));});
test('gain clamps and rejects invalid values',()=>{assert.deepEqual(gainStereo(f(4,-4,.5,-.5),.5),f(1,-1,.25,-.25));assert.throws(()=>gainStereo(f(1,1),2));});
test('tone is bounded with separate channels and envelope',()=>{const x=makeTone();assert.equal(x.length,4096);assert.equal(x[0],0);assert.equal(x.at(-1),0);assert.ok(x.every(v=>Math.abs(v)<=.201));assert.notEqual(x[200],x[201]);});
test('frame clock uses rational position without per-block drift',()=>{assert.equal(frameTimeUs(256),5333n);assert.equal(frameTimeUs(256*375),2000000n);assert.throws(()=>frameTimeUs(-1));});
test('fixture preserves all queued frames',()=>{const {pcm,stats}=prepareAudioFixture();assert.deepEqual(pcm,makeTone());assert.equal(stats.pushed,2048);assert.equal(stats.pulled,2048);assert.equal(stats.underrun,0);});
test('offline probe reports unsupported instead of passing',async()=>{await assert.rejects(runAudioProbe({}),/unavailable/);});
test('offline comparison detects mismatch using mocked render output',async()=>{class Offline{constructor(c,n,r){this.n=n;this.r=r;this.destination={};}createBuffer(){const a=[new Float32Array(this.n),new Float32Array(this.n)];return {getChannelData:c=>a[c]};}createBufferSource(){return {connect(){},start(){}};}createGain(){return {gain:{},connect(){}};}async startRendering(){return {sampleRate:this.r,numberOfChannels:2,getChannelData:()=>new Float32Array(this.n)};}}const r=await runAudioProbe({OfflineAudioContext:Offline});assert.equal(r.ok,false);assert.ok(r.samplesOK<r.samplesTotal);});
test('diagnostic audio metrics allowlist and capabilities',()=>{const d=createDiagnostics({env:{},now:()=>1});d.finish(d.begin('audio'),'pass',{samplesOK:4096,maxError:0,private:'secret'});assert.deepEqual(d.report().history[0].metrics,{samplesOK:4096,maxError:0});assert.equal(d.report().version,'0.1.0');assert.equal(capabilities({AudioContext:class{}}).webAudio,true);});
