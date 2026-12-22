import {ReadOnlyVFS,canonicalPath} from './vfs.mjs';
import {loadProgram} from './ppc-elf.mjs';
import {Dispatcher} from './dispatch.mjs';

const ENOENT=0x80010006, EBADF=0x8001002a, EINVAL=0x80010002;
function check(ok,msg){if(!ok)throw Error(msg);}

function mount(memory,vfs,cache){
  const handles=new Map();
  let next=3;
  function call(id,a,b,n,d){
    if(id===801){
      if(b!==0)return EINVAL;
      const bytes=[];
      for(let i=0;i<256;i++){
        const byte=memory.read(a+i,1)[0];
        if(!byte)break;
        bytes.push(byte);
      }
      if(bytes.length===256)return EINVAL;
      let path;
      try{path=canonicalPath(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(bytes)));}
      catch{return EINVAL;}
      if(!cache.has(path))return ENOENT;
      const fd=next++;
      memory.write32(Number(n),fd);
      handles.set(fd,{path,pos:0,size:vfs.stat(path).size});
      return 0;
    }
    const h=handles.get(a);
    if(!h)return EBADF;
    if(id===804){handles.delete(a);return 0;}
    if(id!==802 || n<0n || n>1048576n)return EINVAL;
    const length=Math.min(h.size-h.pos,Number(n));
    const count=new Uint8Array(8);
    new DataView(count.buffer).setBigUint64(0,BigInt(length));
    if(length)memory.write(b,cache.get(h.path).subarray(h.pos,h.pos+length));
    memory.write(d,count);
    h.pos+=length;
    return 0;
  }
  return {call,handles};
}

export async function runFiles(get){
  const path='demo/message.txt';
  const resource=await get('message.txt');
  check(resource.byteLength===7,'Recurso inesperado');
  const elf=await get('file.elf');
  const mod=await WebAssembly.compile(await get('file.wasm'));
  const names=WebAssembly.Module.imports(mod).map(i=>i.module+'.'+i.name).sort();
  check(names.join()==='env.file_op,env.read32','Importaciones VFS inesperadas');
  for(const missing of [false,true]){
    const vfs=new ReadOnlyVFS(missing?[]:[{path,blob:new Blob([resource])}]);
    // Resolve asynchronous Blob reads before entering the synchronous PPU.
    const cache=new Map();
    for(const item of vfs.list())cache.set(item.path,await vfs.read(item.path,0,item.size));
    const {memory:m,thread,entry,code}=loadProgram(elf);
    try{
      const {call,handles}=mount(m,vfs,cache);
      const trace=[];
      const {exports:e}=await WebAssembly.instantiate(mod,{env:{
        file_op(...args){trace.push(args[0]);return call(...args);},
        read32:p=>m.read32(Number(p))
      }});
      e._initialize?.();
      check(entry===0x40000 && entry===code.address && thread.toc===0x60010 &&
        m.read(entry,code.length).every((v,i)=>v===e.code_byte(i)) &&
        e.code_byte(code.length)===256,'Código de archivos distinto');
      const dispatcher=new Dispatcher(m);
      dispatcher.register(entry,({registers:r})=>e.run_file(r[2],r[13],thread.stack)>>>0);
      const result=dispatcher.call(entry,0,thread);
      check(trace.join()==='801,802,804' && !handles.size && !dispatcher.depth,'Cierre incompleto');
      const count=new DataView(m.read(thread.toc+64,8).buffer).getBigUint64(0);
      check(result===(missing?ENOENT:0x454d5049) && count===(missing?0n:4n),'Lectura VFS incorrecta');
      const fd=m.read32(thread.toc+48);
      check(call(802,fd,0,1n,0)===EBADF && call(804,fd)===EBADF,'Descriptor aún activo');
    }finally{m.releaseAll();}
  }
}
