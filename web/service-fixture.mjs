// Private synthetic protocol. IDs are NOT LV2 syscall numbers or PS3 error codes.
export const SERVICE=Object.freeze({CLOCK:1,READ_WORD:2,WRITE_WORD:3});
const fault=code=>({ok:false,code});
export function createServices(memory,clock){
  if(!memory||typeof clock!=='function')throw new TypeError('Missing dependencies');
  return Object.freeze({dispatch(id,args){
    if(!Number.isInteger(id)||!Array.isArray(args)||args.some(x=>typeof x!=='bigint'))return fault('bad-request');
    if(!Object.values(SERVICE).includes(id))return fault('unsupported');
    if(args.length!==({1:0,2:1,3:2}[id]))return fault('bad-request');
    if(id===SERVICE.CLOCK){const value=clock();if(typeof value!=='bigint'||value<0n||value>0xffffffffffffffffn)return fault('clock-fault');return {ok:true,value};}
    if(args[0]<0n||args[0]>0xffffffffn)return fault('address-fault');
    const offset=Number(args[0]);
    try {if(id===SERVICE.READ_WORD)return {ok:true,value:memory.read(offset,4,true)};
      if(args[1]<0n||args[1]>0xffffffffn)return fault('bad-request');
      memory.write(offset,4,args[1],true);return {ok:true,value:0n};
    }catch(e){if(e instanceof RangeError)return fault('address-fault');throw e;}
  }});
}
