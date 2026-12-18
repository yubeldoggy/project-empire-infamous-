// Original, isolated stereo PCM fixture. Frames are interleaved L/R.
export const GUEST_RATE=48000, BLOCK_FRAMES=256, MAX_FRAMES=65536;
function count(n,max=MAX_FRAMES){if(!Number.isInteger(n)||n<0||n>max)throw new RangeError('Invalid frame count');return n;}
function rate(n){if(!Number.isInteger(n)||n<8000||n>192000)throw new RangeError('Invalid sample rate');return n;}
function stereo(x){if(!(x instanceof Float32Array)||x.length%2)throw new TypeError('Expected stereo Float32Array');count(x.length/2);for(const v of x)if(!Number.isFinite(v))throw new RangeError('Nonfinite PCM');return x.length/2;}
export function decodeGuestStereo(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength%8)throw new TypeError('Expected interleaved BE float32 stereo bytes');
  const n=count(bytes.byteLength/8),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Float32Array(n*2);
  for(let i=0;i<out.length;i++){const v=view.getFloat32(i*4,false);if(!Number.isFinite(v))throw new RangeError('Nonfinite guest PCM');out[i]=v;}
  return out;
}
export class StereoRing {
  #data; #read=0; #write=0; #used=0; #pushed=0; #pulled=0; #underrun=0; #rejected=0;
  constructor(capacity=4096){count(capacity);if(!capacity)throw new RangeError('Empty ring');this.#data=new Float32Array(capacity*2);}
  get capacity(){return this.#data.length/2;}
  get queued(){return this.#used;}
  push(samples){const n=stereo(samples);if(n>this.capacity-this.#used){this.#rejected+=n;return false;}
    for(let i=0;i<n;i++){this.#data[this.#write*2]=samples[i*2];this.#data[this.#write*2+1]=samples[i*2+1];this.#write=(this.#write+1)%this.capacity;}
    this.#used+=n;this.#pushed+=n;return true;
  }
  pull(frames){count(frames);const out=new Float32Array(frames*2),n=Math.min(frames,this.#used);
    for(let i=0;i<n;i++){out[i*2]=this.#data[this.#read*2];out[i*2+1]=this.#data[this.#read*2+1];this.#read=(this.#read+1)%this.capacity;}
    this.#used-=n;this.#pulled+=n;this.#underrun+=frames-n;return out;
  }
  stats(){return {capacity:this.capacity,queued:this.#used,pushed:this.#pushed,pulled:this.#pulled,underrun:this.#underrun,rejected:this.#rejected};}
}
// Finite-buffer reference only. Not a streaming resampler or anti-alias filter.
export function resampleStereo(samples,from,to){const n=stereo(samples);rate(from);rate(to);const m=count(Math.round(n*to/from));const out=new Float32Array(m*2);
  for(let i=0;i<m;i++){const pos=Math.min(i*from/to,n-1),a=Math.floor(pos),b=Math.min(a+1,n-1),f=pos-a;for(let c=0;c<2;c++)out[i*2+c]=samples[a*2+c]*(1-f)+samples[b*2+c]*f;}
  return out;
}
export function gainStereo(samples,gain){stereo(samples);if(typeof gain!=='number'||!Number.isFinite(gain)||gain<0||gain>1)throw new RangeError('Invalid gain');return Float32Array.from(samples,v=>Math.max(-1,Math.min(1,v*gain)));}
// Deterministic reference signal, not game audio. Distinct channels.
export function makeTone(frames=BLOCK_FRAMES*8){count(frames);const out=new Float32Array(frames*2);for(let i=0;i<frames;i++){const envelope=Math.min(1,i/128,(frames-1-i)/128);out[i*2]=0.2*envelope*Math.sin(2*Math.PI*440*i/GUEST_RATE);out[i*2+1]=0.2*envelope*Math.sin(2*Math.PI*660*i/GUEST_RATE);}return out;}
export function frameTimeUs(frames, sampleRate=GUEST_RATE){if(!Number.isSafeInteger(frames)||frames<0)throw new RangeError('Invalid frame position');rate(sampleRate);return BigInt(frames)*1000000n/BigInt(sampleRate);}
