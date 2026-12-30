// Local diagnostic subset. Each session owns two cooperative threads and one mutex.
const files=new Map([[0x718bf5f8,801],[0x4d5ff8e2,802],[0x2cb51f0d,804],[0xa397d042,818]]);
export function services(memory,fs=null,clock=()=>performance.now()){
  const started=clock();
  let current=1, owner=0, permits=0;
  function syscall(id,arg,count){
    // Diagnostic semaphore 1, capacity two. No blocking or host threads.
    if(id===93 || id===94){
      if(arg!==1n)return 0x80010005;
      if(id===93){
        if(!permits)return 0x8001000a;
        permits--;
      }else{
        if(typeof count!=='bigint'||count<1n)return 0x80010002;
        if(count>BigInt(2-permits))return 0x8001000a;
        permits+=Number(count);
      }
      return 0;
    }
    if(id===43){current=3-current;return 0;}
    if(id!==103 && id!==104)throw Error('Servicio LV2 sin implementar');
    if(arg!==1n)return 0x80010005;
    if(id===103){
      if(owner)return 0x8001000a;
      owner=current;
    }else{
      if(owner!==current)return 0x80010009;
      owner=0;
    }
    return 0;
  }
  function resolve({library,nid}){
    if(library==='sysPrxForUser'){
      if(nid===0x8461e528)return ()=>BigInt(Math.floor((clock()-started)*1000));
      if(nid===0x350d454e)return r=>{
        if(typeof r[3]!=='bigint'||r[3]<0n||r[3]>0xfffffff8n||r[3]%8n)throw RangeError('Puntero de hilo inválido');
        const data=new Uint8Array(8);
        new DataView(data.buffer).setBigUint64(0,BigInt(current));
        memory.write(Number(r[3]),data);
        return 0n;
      };
    }
    if(library==='cellFs' && fs && files.has(nid))return r=>
      BigInt(fs.call(files.get(nid),Number(r[3]),r[4],r[5],Number(r[6])));
    return null;
  }
  function link(imports){
    const bindings=imports.map(resolve);
    const pending=imports.flatMap(({library,nid},i)=>bindings[i]?[]:
      [library+' / 0x'+nid.toString(16).padStart(8,'0')]);
    return {pending,invoke(slot,r){
      if(!Number.isInteger(slot)||!bindings[slot])throw Error('Importación no resuelta');
      return bindings[slot](r);
    }};
  }
  return {syscall,link};
}

export function blockers(boot){
  if(!boot)return ['SIN_ENTRADA'];
  if(!boot.accepted)return [boot.count?'SELF_SIN_ELF':'FORMATO_INCOMPATIBLE'];
  const codes=[];
  if(!boot.executed)codes.push('ENTRADA_SIN_TRADUCCION');
  if(boot.pending?.length)codes.push('NID_PENDIENTES');
  if(boot.scan?.stop==='sin soporte general')codes.push('OPCODE_PENDIENTE');
  return codes;
}

export class SessionLog {
  entries=[];
  record(codes){
    for(const code of codes)this.entries.push({code,time:new Date().toISOString()});
    this.entries=this.entries.slice(-32);
    return this.entries.map(x=>x.time.slice(11,19)+' UTC · '+x.code).reverse().join('\n');
  }
}
