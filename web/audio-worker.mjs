import {SharedStereo} from './audio-shared.mjs';
import {makeTone,BLOCK_FRAMES} from './audio-pcm.mjs';

self.onmessage=({data:{buffer,frames}})=>{
  const ring=new SharedStereo(buffer), tone=makeTone(frames);
  let cursor=0,ready=false;
  while(cursor<frames){
    const end=Math.min(frames,cursor+BLOCK_FRAMES);
    if(ring.push(tone.subarray(cursor*2,end*2))){
      cursor=end;
    }else{
      if(!ready){
        postMessage({ready:ring.queued});
        ready=true;
      }
      ring.waitForSpace(end-cursor);
    }
  }
  if(!ready)postMessage({ready:ring.queued});
};
