const EVENTS=new Set(['load','write','read','input','audio','done','fault']);
export function createTrace(limit=64){if(!Number.isInteger(limit)||limit<1||limit>256)throw new RangeError('Invalid trace limit');const entries=[];let dropped=0;
  return Object.freeze({record(event,tick){if(!EVENTS.has(event)||!Number.isSafeInteger(tick)||tick<0)throw new TypeError('Invalid trace event');if(entries.length===limit){entries.shift();dropped++;}entries.push({event,tick});},snapshot(){return {dropped,entries:entries.map(e=>({...e}))};}});
}
