// Single producer, single consumer. Counters are bounded by one finite clip.
const WRITE=0, READ=1, MISSING=2, STALLS=3, HEADER=16;
export function audioBuffer(capacity) {
  if (!Number.isInteger(capacity) || capacity<1 || capacity>65536) throw RangeError('capacity');
  return new SharedArrayBuffer(HEADER+capacity*8);
}

export class SharedStereo {
  constructor(buffer) {
    this.state=new Int32Array(buffer,0,4);
    this.data=new Float32Array(buffer,HEADER);
    this.capacity=this.data.length/2;
  }
  get queued() {
    return Atomics.load(this.state,WRITE)-Atomics.load(this.state,READ);
  }
  // Producer Worker only. A concurrent read makes wait return immediately.
  waitForSpace(frames) {
    const read=Atomics.load(this.state,READ);
    if(this.capacity-(Atomics.load(this.state,WRITE)-read)<frames)
      Atomics.wait(this.state,READ,read,250);
  }
  push(pcm) {
    if (!(pcm instanceof Float32Array) || pcm.length%2) throw TypeError('PCM');
    const start=Atomics.load(this.state,WRITE), count=pcm.length/2;
    if (count>this.capacity-this.queued) return false;
    for(let i=0;i<count;i++){
      const p=((start+i)%this.capacity)*2;
      this.data[p]=pcm[i*2];
      this.data[p+1]=pcm[i*2+1];
    }
    Atomics.store(this.state,WRITE,start+count);
    return true;
  }
  // Render directly into the worklet output. Never wait or allocate here.
  pull(left,right,remaining) {
    const start=Atomics.load(this.state,READ);
    const needed=Math.min(remaining,left.length);
    const count=Math.min(needed,Atomics.load(this.state,WRITE)-start);
    for(let i=0;i<count;i++){
      const p=((start+i)%this.capacity)*2;
      left[i]=this.data[p];
      right[i]=this.data[p+1];
    }
    left.fill(0,count);
    right.fill(0,count);
    if(count<needed){
      Atomics.add(this.state,MISSING,needed-count);
      Atomics.add(this.state,STALLS,1);
    }
    Atomics.store(this.state,READ,start+count);
    if(count) Atomics.notify(this.state,READ,1);
    return count;
  }
  stats(){
    return {frames:Atomics.load(this.state,READ),missing:Atomics.load(this.state,MISSING),
      stalls:Atomics.load(this.state,STALLS)};
  }
}
