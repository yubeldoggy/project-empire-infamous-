import {contextImage} from './elf-probe.mjs';
import {loadSyntheticElf} from './elf-loader.mjs';
import {Dispatcher} from './dispatch.mjs';
import {createServices,SERVICE} from './service-fixture.mjs';
import {FixtureScheduler} from './scheduler-fixture.mjs';

const targets=[0x10000,0x10020,0x10040];
function check(ok,message){
  if(!ok) throw Error(message);
}

export function chainImage(code,input,tls){
  check([76,172].includes(code.length),'Longitud de código no válida');
  const bytes=contextImage(), view=new DataView(bytes.buffer);
  view.setBigUint64(64+32,BigInt(code.length)); // PT_LOAD p_filesz, keep p_memsz page-aligned
  bytes.set(code,256);
  view.setUint32(0x210,input);
  view.setUint32(0x220,tls);
  return bytes;
}

function address(value){
  if(value<0n || value>0xfffffffcn || value%4n) throw RangeError('Dirección PPU no válida');
  return Number(value);
}

function verifyImports(module){
  const imports=WebAssembly.Module.imports(module).map(x=>[x.module,x.name,x.kind].join('.'));
  check(imports.sort().join() === 'env.dispatch.function,env.read32.function,env.service.function,env.write32.function',
    'Importaciones no previstas');
}

export async function runChain(module,code,row,mode='normal'){
  verifyImports(module);
  const [input,tls,output,...native]=row;
  const image=loadSyntheticElf(chainImage(code,input,tls));
  const {memory}=image, dispatcher=new Dispatcher(memory,mode==='depth'?2:3);
  const path=[];
  try{
    const context=image.createThread(0);
    const instance=await WebAssembly.instantiate(module,{env:{
      service:()=>{throw Error('Servicio inesperado');},
      read32:ptr=>memory.read32(address(ptr)),
      write32:(ptr,value)=>memory.write32(address(ptr),value>>>0),
      dispatch:pc=>{dispatcher.call(pc);}
    }});
    const e=instance.exports;
    e._initialize?.();
    check(memory.read(image.code,code.length).every((v,i)=>v===e.chain_byte(i)),'Código ELF distinto del módulo');
    for(const pc of targets){
      if(mode==='missing' && pc===targets[2]) continue;
      dispatcher.register(pc,frame=>{
        path.push(pc);
        if(pc===image.code) e.chain_init(frame.registers[2],frame.registers[13]);
        else check(e.chain_reg(32)===(pc===targets[1]?0x1000cn:0x10028n),'Enlace incorrecto');
        const value=e.chain_call(pc)>>>0;
        check(dispatcher.current===frame,'Marco de llamada incorrecto');
        return value;
      });
    }
    if(mode==='stale'){
      memory.protect(image.code,'r');
      memory.protect(image.code,'rx');
    }
    if(mode==='readonly') memory.protect(0x20000,'r');
    const expectedError={missing:/missing or stale/,stale:/missing or stale/,
      depth:/depth exceeded/,readonly:/permission denied/}[mode];
    let result;
    try{
      result=dispatcher.call(image.code,0,context);
    }catch(error){
      if(!expectedError?.test(error.message)) throw error;
      check(dispatcher.depth===0 && memory.read32(context.toc+4)===0,'Fallo con estado pendiente');
      return {mode,rejected:true,path};
    }
    check(!expectedError && dispatcher.depth===0 && path.join()===targets.join(),'Cadena incorrecta');
    const sum=BigInt(input)+BigInt(tls)+1n;
    const expected=Array(33).fill(0n);
    expected[2]=BigInt(context.toc); expected[3]=sum; expected[4]=BigInt(tls);
    expected[10]=expected[32]=0x11040n; expected[11]=0x1000cn; expected[13]=BigInt(context.tls);
    check(native.length===33 && expected.every((v,i)=>e.chain_reg(i)===v && BigInt(native[i])===v),
      'Registros distintos');
    check(result===Number(BigInt.asUintN(32,sum)) && result===output &&
      memory.read32(context.toc+4)===output && memory.read32(context.toc)===input &&
      memory.read32(context.tls)===tls,'Memoria distinta');
    return {mode,result,path};
  }finally{memory.releaseAll();}
}

export async function runIndirect(module,code,calls){
  verifyImports(module);
  check(code.length===172,'ELF incompleto');
  const bytes=chainImage(code,41,1), entry=0x10060, allowed=[0x10080,0x100a0];
  new DataView(bytes.buffer).setUint32(0x200,entry);
  const image=loadSyntheticElf(bytes), {memory}=image;
  try{
    const context=image.createThread(0), slot=context.toc+4;
    const peer=image.createThread(1), fragment=0x10090, bridge=0x10050, resume=0x10070;
    const ids=new Map([[context.tls,7],[peer.tls,8]]);
    const dispatcher=new Dispatcher(memory,2);
    const services=createServices({
      read:p=>BigInt(memory.read32(p)),
      write:(p,n,v)=>memory.write32(p,Number(v))
    },()=>1234n);
    let pending=false, count=0;
    function service(id,ptr,value){
      const frame=dispatcher.current;
      check(dispatcher.depth===2 && [allowed[0],fragment].includes(frame.pc),'Servicio fuera de contexto');
      const tls=frame.registers[13];
      check(ids.has(tls) && e.chain_reg(13)===BigInt(tls),'Hilo incorrecto');
      count++;
      if(id===4) return ids.get(tls);
      if(id===5){pending=true;return 0;}
      if(id===6){
        if(!pending)return -3;
        pending=false;
        return 0;
      }
      const args=[];
      if(id===SERVICE.READ_WORD || id===SERVICE.WRITE_WORD){
        if((ptr>>>0)!==slot)return -2;
        args.push(BigInt(slot));
        if(id===SERVICE.WRITE_WORD)args.push(BigInt(value>>>0));
      }
      const result=services.dispatch(id,args);
      if(!result.ok && result.code==='unsupported')return -1;
      check(result.ok,'Fallo de servicio');
      return Number(result.value);
    }
    const {exports:e}=await WebAssembly.instantiate(module,{env:{
      service,read32:p=>memory.read32(address(p)),
      write32:()=>{throw Error('Escritura inesperada');},
      dispatch:pc=>{
        const deferred=((pc===bridge && e.chain_reg(34)===1n) ||
          (pc===fragment && e.chain_reg(34)===2n)) && e.chain_reg(33)===BigInt(allowed[1]);
        check(deferred || allowed.includes(pc),'Destino indirecto denegado');
        check([entry,resume].includes(dispatcher.current.pc) && e.chain_reg(32)===0x10070n,'Enlace indirecto incorrecto');
        dispatcher.call(pc);
      }
    }});
    e._initialize?.();
    check(image.code===entry && memory.read(targets[0],code.length).every((v,i)=>v===e.chain_byte(i)),
      'Código ELF distinto del módulo');
    for(const pc of [entry,...allowed,bridge,fragment])dispatcher.register(pc,()=>e.chain_call(pc)>>>0);
    dispatcher.register(resume,frame=>e.chain_resume(frame.registers[13],Number(pending))>>>0);
    function invoke(target,id,bad=false,thread=context){
      memory.write32(context.toc+8,target);
      e.chain_init(thread.toc,thread.tls);
      e.chain_request(id,slot+Number(bad),bad?0:0xdeadbeef);
      return dispatcher.call(entry,0,thread);
    }
    const word=0xdeadbeef;
    const vectors=[[1,1234],[4,7],[3,0],[2,word],[6,-3],[5,0],[6,0],[6,-3],[99,-1],[3,-2,true],[2,word]];
    check(calls.length===vectors.length,'Referencia indirecta incompleta');
    for(const [i,[id,expected,bad]] of vectors.entries()){
      const target=allowed[i%2], result=invoke(target,id,bad);
      check(result===(expected>>>0) && result===calls[i][0] && count===i+1 &&
        memory.read32(slot)===calls[i][1] && calls[i][1]===(i<2?0:word),'Servicio distinto en caso '+i);
      check(dispatcher.depth===0 && e.chain_reg(34)===BigInt(2*(i%2)) && e.chain_reg(9)===BigInt(42*(i%2)) &&
        e.chain_reg(32)===0x11040n && e.chain_reg(33)===BigInt(target) &&
        e.chain_reg(11)===BigInt(1+i%2) && e.chain_reg(2)===BigInt(context.toc) &&
        e.chain_reg(13)===BigInt(context.tls),'Contexto indirecto incorrecto');
    }
    for(const target of [entry,0x10081,slot,fragment,bridge,resume]){
      try{invoke(target,3);throw Error('Destino aceptado');}
      catch(error){if(error.message!=='Destino indirecto denegado')throw error;}
      check(!dispatcher.depth && count===vectors.length && memory.read32(slot)===word,'Efecto inesperado');
    }
    // Alternate only at completed PPU calls. Each job owns a TLS page.
    const scheduler=new FixtureScheduler();
    memory.write32(slot,0);
    function schedule(thread,steps){
      const id=ids.get(thread.tls);
      memory.write32(thread.tls,id);
      let index=0;
      scheduler.add(id,()=>{
        const [request,expected]=steps[index++];
        const result=invoke(allowed[1],request,false,thread);
        check(result===(expected>>>0) && e.chain_reg(34)===2n && e.chain_reg(32)===0x11040n &&
          dispatcher.depth===0 && memory.read32(thread.tls)===id,'Fallo al alternar hilos');
        return index===steps.length?'done':'yield';
      });
    }
    schedule(context,[[4,7],[3,0],[5,0]]);
    schedule(peer,[[4,8],[6,-3],[6,0],[2,word],[6,-3]]);
    const run=scheduler.run(8);
    check(run.complete && !run.faults && run.steps===8 && count===vectors.length+8,'Fallo de sincronización');
    check(e.chain_cycle()===1 && e.chain_reg(34)===2n,'Ciclo sin límite');
    memory.write32(slot,0);
    const before=count;
    const wake=thread=>dispatcher.call(resume,0,thread);
    check(!pending && invoke(allowed[1],7,false,peer)===0xfffffffd &&
      e.chain_reg(34)===1n && count===before,'Suspensión incorrecta');
    const saved=Array.from({length:34},(_,i)=>e.chain_reg(i));
    check(wake(peer)===0xffffffff && count===before,'Reanudación prematura');
    check(invoke(allowed[0],3)===0 && invoke(allowed[0],5)===0 && pending &&
      wake(context)===0xffffffff && pending,'Señal de otro hilo');
    check(wake(peer)===0 && !pending && e.chain_reg(34)===2n &&
      saved.every((v,i)=>e.chain_reg(i)===(i===3?0n:i===8?6n:v)) &&
      memory.read32(slot)===word && memory.read32(peer.tls)===8,'Contexto perdido');
    check(invoke(allowed[0],5)===0 && wake(peer)===0xffffffff && pending &&
      invoke(allowed[0],6)===0 && count===before+5 && !dispatcher.depth,'Reanudación duplicada');
    return vectors.length;
  }finally{memory.releaseAll();}
}
