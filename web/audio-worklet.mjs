import {SharedStereo} from './audio-shared.mjs';

class StereoOutput extends AudioWorkletProcessor {
  constructor(options){
    super();
    const {buffer,frames}=options.processorOptions;
    this.ring=new SharedStereo(buffer);
    this.remaining=frames;
  }
  process(inputs,outputs){
    this.remaining-=this.ring.pull(outputs[0][0],outputs[0][1],this.remaining);
    if(this.remaining) return true;
    this.port.postMessage('done');
    return false;
  }
}
registerProcessor('empire-stereo',StereoOutput);
