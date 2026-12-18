// Structured clone envelope for the isolated integration probe. Not a PS3 IPC protocol.
export const PROTOCOL=1;
export function request(id,config={}){if(!Number.isSafeInteger(id)||id<1)throw new RangeError('Invalid request ID');return {protocol:PROTOCOL,id,type:'integration',config};}
export function parseRequest(x){if(!x||x.protocol!==PROTOCOL||x.type!=='integration'||!Number.isSafeInteger(x.id)||x.id<1)throw new TypeError('Invalid envelope');return {id:x.id,config:x.config};}
export function response(id,result){return {protocol:PROTOCOL,id,type:'integration-result',result};}
export function matchesResponse(x,id){return x?.protocol===PROTOCOL&&x.id===id&&x.type==='integration-result'&&typeof x.result?.ok==='boolean';}
