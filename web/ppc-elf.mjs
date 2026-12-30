// Bounded ELF64-BE loader for locally built, ahead-of-time translated demos.
import {VirtualMemory,PAGE} from './virtual-memory.mjs';
function requireField(ok,message){if(!ok)throw Error(message);}

const PROC=0x60000001, PRX=0x60000002, TLS=7;
const modes=new Map([[4,'r'],[5,'rx'],[6,'rw']]);
const extraModes=new Map([[0x400005,'rx'],[0x600006,'rw']]);

// Only initialized bytes may supply pointers or descriptors.
function processInfo(v,segments,extra,opd,inspectOnly){
  const at=(address,length,mode)=>{
    const s=segments.find(s=>(!mode || mode===s.mode) && address>=s.address &&
      address+length<=s.address+s.length);
    requireField(s,'Referencia fuera de segmento');
    return s.offset+address-s.address;
  };
  const u=p=>v.getUint32(p);
  requireField(opd%4===0,'OPD desalineado');
  const descriptor=at(opd,8,'rw');
  const entry=u(descriptor), toc=u(descriptor+4);
  const direct=segments.some(s=>s.mode==='rw' && toc>=s.address && toc+8<=s.address+s.size);
  // A biased TOC is a register origin, not permission to read beyond the mapping.
  const biased=inspectOnly && segments.some(s=>s.mode==='rw' && toc-0x8000>=s.address &&
    toc-0x8000+8<=s.address+s.length);
  requireField(toc%8===0 && (direct||biased),'TOC inválido');
  for(const [type,s] of extra){
    const tls=type===TLS;
    if(!s.length && s.size && tls){
      requireField(s.size<=PAGE && s.align<=PAGE && segments.some(parent=>parent.mode==='rw' &&
        s.address>=parent.address && s.address+s.size<=parent.address+parent.size &&
        s.address-parent.address===s.offset-parent.offset),'TLS vacío fuera de datos');
      continue;
    }
    requireField(s.length && s.offset===at(s.address,s.length,tls?'rw':undefined),
      'Plantilla fuera de segmento');
    if(tls){
      requireField(s.size<=PAGE && s.align<=PAGE,'TLS excesivo');
      requireField(segments.some(parent=>parent.mode==='rw' && s.address>=parent.address &&
        s.address+s.size<=parent.address+parent.size),'TLS fuera de datos');
    }else{
      requireField(s.address%4===0 && s.length===s.size && s.length>=32 &&
        (u(s.offset)===s.length || (type===PROC && s.length===40 && u(s.offset)===36 &&
          u(s.offset+36)===0)) && u(s.offset+4)===(type===PROC?0x13bcc5f6:0x1b434cec),
        'Parámetros inválidos');
    }
  }
  const imports=[], seen=new Set();
  const info={entry,entryOPD:opd,toc,biasedToc:!direct,imports,parameters:extra};
  if(!extra.has(PRX))return info;
  const header=extra.get(PRX).offset;
  let cursor=u(header+24);
  const end=u(header+28);
  requireField(cursor%4===0 && cursor<=end && end-cursor<=65536,'Tabla PRX inválida');
  while(cursor<end){
    const p=at(cursor,28), size=v.getUint8(p), count=v.getUint16(p+6);
    requireField(size>=28 && size%4===0 && cursor+size<=end && count &&
      imports.length+count<=4096 && !u(p+8),'Importación no soportada');
    at(cursor,size);
    const name=u(p+16), ids=u(p+20), slots=u(p+24);
    let library='';
    for(let i=0;i<16;i++){
      const c=v.getUint8(at(name+i,1));
      if(!c)break;
      library+=String.fromCharCode(c);
    }
    requireField(/^[A-Za-z_][A-Za-z0-9_]{0,14}$/.test(library) &&
      ids%4===0 && slots%4===0,'Biblioteca o tabla inválida');
    const a=at(ids,count*4), b=at(slots,count*4);
    for(let i=0;i<count;i++){
      const nid=u(a+i*4), key=library+'#'+nid;
      requireField(!seen.has(key),'NID duplicado');
      seen.add(key);
      // Stub values are opaque metadata, never executable targets.
      imports.push({library,nid,stub:u(b+i*4)});
    }
    cursor+=size;
  }
  return info;
}

function layout(buffer,ps3,headersOnly=false){
  const extra=new Map();
  const v=new DataView(buffer);
  const word=p=>v.getUint32(p);
  const wide=p=>{
    const value=v.getBigUint64(p);
    requireField(value<=0xffffffffn,'Campo ELF fuera de rango');
    return Number(value);
  };
  requireField(buffer.byteLength>=64 && word(0)===0x7f454c46 && word(4)>>>8===0x020201 &&
    word(16)===0x20015 && word(20)===1 && v.getUint16(52)===64 && v.getUint16(54)===56,
    'Formato ELF inválido');
  const start=wide(24), table=wide(32), count=v.getUint16(56);
  requireField(count>0 && count<=32 && table>=64 && table+count*56<=buffer.byteLength,'Tabla inválida');
  const segments=[];
  let total=0;
  for(let i=0;i<count;i++){
    const p=table+i*56, type=word(p);
    if(type===0)continue;
    const flags=word(p+4), mode=modes.get(flags) || (ps3 && extraModes.get(flags));
    const offset=wide(p+8), address=wide(p+16), length=wide(p+32), size=wide(p+40), align=wide(p+48);
    if(ps3 && type===1 && !size && !length && !address &&
        (mode || flags===0x6600006))continue;
    if(ps3 && [TLS,PROC,PRX].includes(type)){
      if(type===PROC && !flags && !length && !size && !offset && !address)continue;
      requireField(!extra.has(type) && length<=size && (headersOnly || offset+length<=buffer.byteLength) &&
        (align<=1 || (!(align&(align-1)) && offset%align===address%align)) &&
        flags===(type===TLS?4:0),'Cabecera adicional inválida');
      extra.set(type,{address,offset,length,size,align});
      continue;
    }
    requireField(type===1 && mode && size && length<=size && (headersOnly || offset+length<=buffer.byteLength) &&
      address+size<=0x10000000 && address>=PAGE && address%PAGE===0 &&
      (align<=1 || (!(align&(align-1)) && offset%align===address%align)),'Segmento inválido');
    const mapped=Math.ceil(size/PAGE)*PAGE;
    total+=mapped;
    requireField(total<=16*1024*1024 && !segments.some(s=>address<s.address+s.mapped &&
      s.address<address+mapped),'Solapamiento o presupuesto excedido');
    segments.push({address,offset,length,size,mapped,mode});
  }
  return {v,word,segments,extra,start,count,total};
}

// Validate only the declared address space. Never supply SELF bytes to loadProgram.
export function checkDeclaredLayout(headers){
  const {segments,extra,start,count,total}=layout(headers,true,true);
  const memory=new VirtualMemory();
  try{
    for(const s of segments)memory.map(s.address,s.mapped,s.mode);
    requireField(start%4===0 && segments.some(s=>s.mode==='rw' &&
      start>=s.address && start+8<=s.address+s.length),'Entrada fuera de datos inicializados');
    for(const [type,h] of extra){
      requireField(segments.some(s=>h.address>=s.address &&
        h.address+h.length<=s.address+s.length && h.address+h.size<=s.address+s.size &&
        h.address-s.address===h.offset-s.offset && (type!==TLS || s.mode==='rw')),
        'Metadatos fuera de los segmentos');
    }
    return {count,loads:segments.length,mapped:total,tls:extra.get(TLS)?.size??0};
  }finally{memory.releaseAll();}
}

export function loadProgram(buffer,{profile='demo',inspectOnly=false}={}){
  const ps3=profile==='ps3';
  requireField(ps3 || profile==='demo','Perfil inválido');
  const {v,word,segments,extra,start}=layout(buffer,ps3);
  const info=ps3?processInfo(v,segments,extra,start,inspectOnly):undefined;
  const entry=info?.entry ?? start;
  const code=segments.find(s=>s.mode==='rx' && entry>=s.address && entry+4<=s.address+s.length);
  requireField(code && entry%4===0,'Entrada inválida');
  // Demo convention: the first word in the lowest writable segment supplies r2.
  const data=ps3?segments.find(s=>s.mode==='rw' && start>=s.address && start<s.address+s.length):segments.filter(s=>s.mode==='rw').sort((a,b)=>a.address-b.address)[0];
  requireField(data && data.length>=4,'Datos ausentes');
  const toc=info?.toc ?? word(data.offset);
  if(!ps3)requireField(toc%8===0 && toc>=data.address && toc+8<=data.address+data.size,'TOC inválido');
  const memory=new VirtualMemory();
  try{
    for(const s of segments){
      memory.map(s.address,s.mapped);
      if(s.length)memory.write(s.address,new Uint8Array(buffer,s.offset,s.length));
      for(let n=0;n<s.size;n+=PAGE)
        memory.sealPage(s.address+n,[{start:0,end:Math.min(PAGE,s.size-n),mode:s.mode}]);
    }
    const thread={toc,tls:0x10f00000,stack:0x30000000+PAGE-128};
    memory.map(thread.tls,PAGE,'rw','tls');
    memory.map(0x30000000,PAGE);
    const tls=extra.get(TLS);
    if(tls?.length)memory.write(thread.tls,new Uint8Array(buffer,tls.offset,tls.length));
    return {...info,entry,memory,thread,segments,code,data};
  }catch(error){memory.releaseAll();throw error;}
}
