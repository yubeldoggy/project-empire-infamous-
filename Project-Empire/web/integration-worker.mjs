import {parseRequest,response} from './session-protocol.mjs';
import {runIntegration} from './integration-fixture.mjs';
self.addEventListener('message',async ({data})=>{
  let req;try{req=parseRequest(data);}catch{return;}
  try{const r=await fetch(new URL('./wasm/empire.wasm',import.meta.url));if(!r.ok)throw new Error('WASM unavailable');self.postMessage(response(req.id,await runIntegration(await r.arrayBuffer(),req.config)));}
  catch{self.postMessage(response(req.id,{ok:false,code:'exception'}));}
});
