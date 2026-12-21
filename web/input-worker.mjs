import {encodePad} from './input-pad.mjs';

let previous=null, sequence=0;
self.onmessage=({data:{state,port}})=>{
  const bytes=encodePad(state);
  const change=port===previous?'':port===null?'desconectado':
    previous===null?'conectado':'cambio de mando';
  previous=port;
  postMessage({bytes,change,sequence:++sequence},[bytes.buffer]);
};
