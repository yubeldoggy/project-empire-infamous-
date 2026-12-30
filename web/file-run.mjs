import {ReadOnlyVFS,canonicalPath} from './vfs.mjs';
import {loadProgram} from './ppc-elf.mjs';
import {Dispatcher} from './dispatch.mjs';

const ENOENT=0x80010006, EBADF=0x8001002a, EINVAL=0x80010002;
function check(ok,msg){if(!ok)throw Error(msg);}

export function mount(memory,vfs){
  const reader=new FileReaderSync();
  const files=new Map(vfs.list().map(f=>[f.path,f.size]));
  const reads=[];
  const handles=new Map();
  let next=3;
  function call(id,a,b,n,d){
    if(id===801){
      if(b!==0n)return EINVAL;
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
      if(!files.has(path))return ENOENT;
      const fd=next++;
      memory.write32(Number(n),fd);
      handles.set(fd,{path,pos:0,size:vfs.stat(path).size});
      return 0;
    }
    const h=handles.get(a);
    if(!h)return EBADF;
    if(id===804){handles.delete(a);return 0;}
    if(id===818){
      const origin=[0,h.pos,h.size][Number(n)];
      if(origin===undefined)return EINVAL;
      const pos=BigInt(origin)+BigInt.asIntN(64,b);
      if(pos<0n || pos>BigInt(h.size))return EINVAL;
      const bytes=new Uint8Array(8);
      new DataView(bytes.buffer).setBigUint64(0,pos);
      memory.write(d,bytes);
      h.pos=Number(pos);
      return 0;
    }
    if(id!==802 || n<0n || n>1048576n)return EINVAL;
    const length=Math.min(h.size-h.pos,Number(n));
    const count=new Uint8Array(8);
    new DataView(count.buffer).setBigUint64(0,BigInt(length));
    for(let done=0;done<length;){
      const size=Math.min(65536,length-done);
      const piece=vfs.slice(h.path,h.pos+done,size);
      const bytes=new Uint8Array(reader.readAsArrayBuffer(piece));
      check(bytes.length===size,'Lectura incompleta');
      memory.write(Number(b)+done,bytes);
      reads.push([h.pos+done,size]);
      done+=size;
    }
    memory.write(d,count);
    h.pos+=length;
    return 0;
  }
  return {call,handles,reads};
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
    const block=new Blob([new Uint8Array(65536)]);
    const large=new Blob([...Array(128).fill(block),'TAIL']);
    const vfs=new ReadOnlyVFS(missing?[]:[{path,blob:new Blob([resource])},
      {path:'demo/block.bin',blob:large}]);
    const {memory:m,thread,entry,code}=loadProgram(elf);
    try{
      const {call,handles,reads}=mount(m,vfs);
      const trace=[];
      const {exports:e}=await WebAssembly.instantiate(mod,{env:{
        file_op(...args){trace.push(args[0]);return call(...args);},
        read32:m.wasm32Imports().read32
      }});
      e._initialize?.();
      check(entry===0x40000 && entry===code.address && thread.toc===0x60010 &&
        m.read(entry,code.length).every((v,i)=>v===e.code_byte(i)) &&
        e.code_byte(code.length)===256,'Código de archivos distinto');
      const dispatcher=new Dispatcher(m);
      dispatcher.register(entry,({registers:r})=>e.run_file(r[2],r[13],thread.stack)>>>0);
      const result=dispatcher.call(entry,0,thread);
      check(trace.join()==='801,801,818,802,802,804,804' && !handles.size && !dispatcher.depth,'Cierre incompleto');
      if(!missing){
        const u64=p=>new DataView(m.read(thread.toc+p,8).buffer).getBigUint64(0);
        check(u64(72)===8388608n && u64(88)===4n && m.read32(thread.toc+84)===0x5441494c &&
          reads.flat().join()==='8388608,4,0,4','Posición o lectura parcial incorrecta');
        check(call(801,thread.toc+96,0n,BigInt(thread.toc+80))===0,'Apertura fallida');
        const other=m.read32(thread.toc+80);
        const seek=(off,origin)=>call(818,other,off,origin,thread.toc+72);
        check(seek(8n,0n)===0 && seek(-9n,1n)===EINVAL && seek(4n,1n)===0 &&
          u64(72)===12n && seek(0n,2n)===0 && call(802,other,0n,4n,thread.toc+88)===0 &&
          u64(88)===0n,'Error de posicionamiento');
        const buffer=0x80000;
        m.map(buffer,131072);
        check(seek(-65540n,2n)===0 && call(802,other,BigInt(buffer),65540n,thread.toc+88)===0 &&
          reads.slice(-2).map(r=>r[1]).join()==='65536,4' && u64(88)===65540n &&
          m.read32(buffer+65536)===0x5441494c && call(804,other)===0 && !handles.size,'Error entre bloques');
        m.unmap(buffer);
        m.unmap(buffer+65536);
      }
      const count=new DataView(m.read(thread.toc+64,8).buffer).getBigUint64(0);
      check(result===(missing?ENOENT:0x454d5049) && count===(missing?0n:4n),'Lectura VFS incorrecta');
      const fd=m.read32(thread.toc+48);
      check(call(802,fd,0,1n,0)===EBADF && call(804,fd)===EBADF,'Descriptor aún activo');
    }finally{m.releaseAll();}
  }
}

if(typeof DedicatedWorkerGlobalScope!=='undefined' && self instanceof DedicatedWorkerGlobalScope &&
    self.location.pathname.endsWith('/file-run.mjs')){
  self.onmessage=()=>runFiles(async name=>(await fetch(name,{cache:'no-store'})).arrayBuffer())
    .then(()=>postMessage({ok:true}),error=>postMessage({error:error.message}));
}
