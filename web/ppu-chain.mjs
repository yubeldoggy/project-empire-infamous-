import {contextImage} from './elf-probe.mjs';
import {loadSyntheticElf} from './elf-loader.mjs';
import {Dispatcher} from './dispatch.mjs';

const targets=[0x10000,0x10020,0x10040];
function check(ok,message){
  if(!ok) throw Error(message);
}

export function chainImage(code,input,tls){
  check(code.length===76,'Longitud de código no válida');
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

export async function runChain(module,code,row,mode='normal'){
  const imports=WebAssembly.Module.imports(module).map(x=>[x.module,x.name,x.kind].join('.'));
  check(imports.sort().join() === 'env.dispatch.function,env.read32.function,env.write32.function',
    'Importaciones no previstas');
  const [input,tls,output,...native]=row;
  const image=loadSyntheticElf(chainImage(code,input,tls));
  const {memory}=image, dispatcher=new Dispatcher(memory,mode==='depth'?2:3);
  const path=[];
  try{
    const context=image.createThread(0);
    const instance=await WebAssembly.instantiate(module,{env:{
      read32:ptr=>memory.read32(address(ptr)),
      write32:(ptr,value)=>memory.write32(address(ptr),value>>>0),
      dispatch:pc=>{dispatcher.call(pc);}
    }});
    const e=instance.exports;
    e._initialize?.();
    check(memory.read(image.code,76).every((v,i)=>v===e.chain_byte(i)),'Código ELF distinto del módulo');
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
