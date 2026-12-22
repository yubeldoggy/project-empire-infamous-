// Bounded ELF64-BE loader for locally built, ahead-of-time translated demos.
import {VirtualMemory,PAGE} from './virtual-memory.mjs';
function requireField(ok,message){if(!ok)throw Error(message);}

export function loadProgram(buffer){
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
  const entry=wide(24), table=wide(32), count=v.getUint16(56);
  requireField(count>0 && count<=32 && table>=64 && table+count*56<=buffer.byteLength,'Tabla inválida');
  const segments=[];
  let total=0;
  for(let i=0;i<count;i++){
    const p=table+i*56, type=word(p);
    if(type===0)continue;
    const mode=new Map([[4,'r'],[5,'rx'],[6,'rw']]).get(word(p+4));
    const offset=wide(p+8), address=wide(p+16), length=wide(p+32), size=wide(p+40), align=wide(p+48);
    requireField(type===1 && mode && size && length<=size && offset+length<=buffer.byteLength &&
      address+size<=0x10000000 && address>=PAGE && address%PAGE===0 &&
      (align<=1 || (!(align&(align-1)) && offset%align===address%align)),'Segmento inválido');
    const mapped=Math.ceil(size/PAGE)*PAGE;
    total+=mapped;
    requireField(total<=16*1024*1024 && !segments.some(s=>address<s.address+s.mapped &&
      s.address<address+mapped),'Solapamiento o presupuesto excedido');
    segments.push({address,offset,length,size,mapped,mode});
  }
  const code=segments.find(s=>s.mode==='rx' && entry>=s.address && entry+4<=s.address+s.length);
  requireField(code && entry%4===0,'Entrada inválida');
  // Demo convention: the first word in the lowest writable segment supplies r2.
  const data=segments.filter(s=>s.mode==='rw').sort((a,b)=>a.address-b.address)[0];
  requireField(data && data.length>=4,'Datos ausentes');
  const toc=word(data.offset);
  requireField(toc%8===0 && toc>=data.address && toc+8<=data.address+data.size,'TOC inválido');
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
    return {entry,memory,thread,segments,code,data};
  }catch(error){memory.releaseAll();throw error;}
}
