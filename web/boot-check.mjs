import {loadProgram} from './ppc-elf.mjs';
import {Dispatcher} from './dispatch.mjs';
import {executeWord,vectorOpcode,branch,directTarget} from './ppu-ops.mjs';
import {PAGE} from './virtual-memory.mjs';
import {ReadOnlyVFS} from './vfs.mjs';
import {mount} from './file-run.mjs';
import {services} from './boot-services.mjs';

// Only these exact local builds of memory_demo.s and file_demo.s can run.
const demoHash='a749f3fc46521384e613919670d4fe1452e98920774c865c9eb061989d8f472d';
const fileHash='5d2f244ee30da402959b3eebec87c2ad3a38191f4d526412132d94ef6efe9c6d';
const base=0x10010000;
function requireState(ok,message){if(!ok)throw Error(message);}

// Single allocation contract of the original memory test, not general LV2.
export function memoryCalls(memory){
  let live=false;
  return r=>{
    if(r[11]===348n){
      requireState(!live && r[3]===BigInt(PAGE) && r[4]===512n,'Reserva no admitida');
      memory.map(base,PAGE);
      try{memory.wasm32Imports().write32(r[5],base);}
      catch(error){memory.unmap(base);throw error;}
      live=true;
    }else if(r[11]===349n){
      requireState(live && r[3]===BigInt(base),'Liberación no válida');
      memory.unmap(base);
      live=false;
    }else throw Error('Servicio no admitido');
    r[3]=0n;
  };
}

// Static classification only. Do not walk through branches, data or padding.
export function entryScan({memory,entry,code}){
  const count=Math.min(64,Math.floor((code.address+code.length-entry)/4));
  for(let i=0;i<count;i++){
    const pc=entry+4*i, w=memory.read32(pc), op=w>>>26;
    if(op===16||op===18){
      const target=directTarget(pc,w);
      const inCode=target>=code.address && target+4<=code.address+code.length;
      return {words:i,stop:'control',pc,op,target,inCode,link:Boolean(w&1)};
    }
    if(op===17||op===19)return {words:i,stop:'control',pc,op};
    if(vectorOpcode(w))continue;
    if([14,15,24,25,26,32,34,36,38,40,42,44].includes(op))continue;
    const a=w>>>16&31,d=w>>>21&31;
    if((op===10||op===11) && !(d&2))continue;
    if((op===58||op===62) && !(w&2) && (!(w&1)||(a&&(op===62||a!==d))))continue;
    if(op===31 && [27,539,233,457,489].includes(w>>>1&1023))continue;
    if(op===31 && [266,40,10].includes(w>>>1&511))continue;
    if(op===31 && [678,934].includes(w&2047) && [1,8,9].includes(a|(w>>>11&31)<<5))continue;
    if((op===59||op===63) && !(w&1)){
      const xo=w>>>1&31;
      if((xo===25 && !(w>>>11&31)) || ([18,20,21].includes(xo) && !(w>>>6&31)))continue;
    }
    return {words:i,stop:'sin soporte general',pc,op};
  }
  return {words:count,stop:'fin de ventana'};
}

// Follow direct edges only. Bounds keep untrusted loops and fan-out finite.
export function pendingFunctions({memory,entry,code}){
  const end=code.address+code.length;
  const contains=pc=>pc>=code.address && pc+4<=end;
  const queue=[entry], seen=new Set(), calls=new Map(), indirect=[];
  const unsupported=[];
  let truncated=false;
  while(queue.length){
    const pc=queue.shift();
    if(seen.has(pc)||!contains(pc))continue;
    if(seen.size>=256){truncated=true;break;}
    seen.add(pc);
    const w=memory.read32(pc), op=w>>>26;
    if(op===16||op===18){
      const target=directTarget(pc,w);
      if(w&1)calls.set(target,{target,inCode:contains(target)});
      if(contains(target))queue.push(target);
      if(op===16 || (w&1))queue.push(pc+4);
    }else if(op===19){
      const xo=w>>>1&1023;
      if(xo!==16 && xo!==528){unsupported.push(pc);continue;}
      if(w&1)indirect.push(pc);
      if((w&1) || ((w>>>21&20)!==20))queue.push(pc+4);
    }else if(op!==17 && entryScan({memory,entry:pc,code:{address:pc,length:4}}).words===1){
      queue.push(pc+4);
    }else if(op!==17)unsupported.push(pc);
  }
  return {calls:[...calls.values()],indirect,truncated,visited:seen.size,unsupported};

}

function runDemo({memory,thread,entry,code},files){
  const sys=memoryCalls(memory), calls=[], pcs=new Set();
  const limit=files?38:17;
  const fs=files?mount(memory,new ReadOnlyVFS([
    {path:'demo/message.txt',blob:new Blob(['EMPIRE\n'])},
    {path:'demo/block.bin',blob:new Blob([...Array(128).fill(new Blob([new Uint8Array(PAGE)])),'TAIL'])}
  ])):null;
  const dispatch=new Dispatcher(memory,1,{gprBits:64});
  const kernel=services(memory,fs);
  const sync=[kernel.syscall(103,1n),kernel.syscall(43),kernel.syscall(103,1n),
    kernel.syscall(43),kernel.syscall(104,1n)];
  requireState(sync.join()==='0,0,2147549194,0,0','Fallo de sincronización');
  const fileSlots=[801,802,804,818];
  const linked=kernel.link([0x718bf5f8,0x4d5ff8e2,0x2cb51f0d,0xa397d042]
    .map(nid=>({library:'cellFs',nid})));
  const {read32}=memory.wasm32Imports();
  const functions=new Set([entry]);
  const initial=memory.stats.mappedBytes;
  requireState(entry===(files?4*PAGE:PAGE) && code.length===(files?152:84),'Programa de prueba distinto');
  dispatch.register(entry,frame=>{
    const r=frame.registers;
    requireState(r[1]===BigInt(thread.stack) && r[2]===BigInt(thread.toc) &&
      r[13]===BigInt(thread.tls),'Contexto inicial incorrecto');
    let pc=entry;
    for(let step=0;step<limit;step++){
      memory.executionToken(pc);
      pcs.add(pc);
      const w=memory.read32(pc);
      const op=w>>>26;
      if([16,18,19].includes(op)){
        const next=branch(frame.flags,pc,w);
        if(next===null)return r[3];
        requireState(next>=code.address && next+4<=code.address+code.length,
          'Destino fuera del código de prueba');
        if((w&1) && next!==pc+4)functions.add(next);
        pc=next;
        continue;
      }
      pc+=4;
      switch(w){
        case 0x44000002:
          calls.push(Number(r[11]));
          if(fs){
            const rc=linked.invoke(fileSlots.indexOf(Number(r[11])),r);
            requireState(rc===0n,'Fallo de archivo en servicio '+r[11]);
            r[3]=0n;
          }else sys(r);
          break;
        default:executeWord(frame,w,memory);
      }
    }
    throw Error('Límite de instrucciones alcanzado');
  });
  const status=dispatch.call(entry,0n,thread);
  const value=read32(thread.toc+(files?56:36));
  if(fs)requireState(!fs.handles.size && fs.reads.flat().join()==='8388608,4,0,4' &&
    read32(thread.toc+84)===0x5441494c,'Lecturas o descriptores incorrectos');
  requireState(status===0n && value===(files?0x454d5049:42) && pcs.size===limit &&
    calls.join()===(files?'801,801,818,802,802,804,804':'348,349') &&
    memory.stats.mappedBytes===initial,'Resultado de arranque inesperado');
  requireState(functions.size===(files?1:2),'Recorrido de funciones inesperado');
  return {executed:true,files,instructions:pcs.size,calls,value,functions:[...functions]};
}

export async function inspectElfFile(vfs,path,{allowDemo=false}={}){
  const {size}=vfs.stat(path);
  requireState(size>=64 && size<=32*1024*1024,'ELF fuera del límite local de 32 MiB');
  const bytes=new Uint8Array(size);
  for await(const block of vfs.blocks(path))bytes.set(block.bytes,block.offset);
  let own=false;
  if(allowDemo && [131848,131928].includes(size) && globalThis.crypto?.subtle){
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const digest=Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
    if(digest===demoHash || digest===fileHash)own=digest;
  }
  const image=loadProgram(bytes.buffer,{profile:own?'demo':'ps3',inspectOnly:!own});
  let report;
  try{
    const {pending}=services(image.memory).link(image.imports??[]);
    report={accepted:true,loads:image.segments.length,imports:image.imports?.length??0,pending,
      ...(own?runDemo(image,own===fileHash):{executed:false,scan:entryScan(image),functions:pendingFunctions(image),
        ...(image.biasedToc?{biasedToc:true}:{})})};
  }finally{image.memory.releaseAll();}
  const usage=image.memory.usage;
  requireState(!usage.mappedBytes && !usage.residentBytes && !usage.watchedPages,'Memoria pendiente');
  return {...report,peak:usage.peakBytes,released:true};
}

export function bootSummary(boot){
  if(boot.executed)return (boot.files?'Programa propio de archivos · EMPI y TAIL · 2 archivos cerrados':
    'Programa propio de memoria · resultado '+boot.value)+
    ' · '+boot.instructions+' instrucciones · servicios '+boot.calls.join(' y ')+
    ' · funciones visitadas: '+boot.functions.length+' · pico '+boot.peak/1024+' KiB · memoria liberada';
  if(!boot.accepted)return boot.reason;
  return ['ELF admitido en memoria temporal. Sin traducción registrada para la entrada. No se ejecutó.',
    boot.biasedToc?'TOC desplazado admitido solo para inspección.':'',
    'Análisis estático desde la entrada · '+boot.scan.words+' instrucciones reconocidas · '+boot.scan.stop+
      (boot.scan.pc===undefined?'':' en 0x'+boot.scan.pc.toString(16)+' (opcode '+boot.scan.op+')'),
    boot.scan.target===undefined?'':(boot.scan.link?'Llamada':'Salto')+' a '+formatPc(boot.scan.target),
    'Análisis estático · '+boot.functions.visited+' palabras visitadas · '+
      boot.functions.unsupported.length+' sin soporte'+(boot.functions.truncated?' · parcial':''),
    ...boot.functions.unsupported.slice(0,8).map(pc=>'Sin soporte en '+formatPc(pc)),
    'Destinos de llamada sin traducir: '+boot.functions.calls.length+
      ' · llamadas indirectas: '+boot.functions.indirect.length+(boot.functions.truncated?' · límite de análisis alcanzado':''),
    ...boot.functions.calls.slice(0,8).map(({target,inCode})=>formatPc(target)+
      (inCode?' · sin traducción registrada':' · fuera del segmento de entrada')),
    boot.loads+' segmentos · '+(boot.imports-boot.pending.length)+' NID reconocidos · '+boot.pending.length+' pendientes',
    ...boot.pending.slice(0,12),boot.pending.length>12?'… y '+(boot.pending.length-12)+' más':''].filter(Boolean).join('\n');
}

function formatPc(pc){return (pc<0?'-':'')+'0x'+Math.abs(pc).toString(16);}
