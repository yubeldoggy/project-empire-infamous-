import {contextImage,importImage} from '../web/elf-probe.mjs';
import {loadSyntheticElf} from '../web/elf-loader.mjs';

export function inputs(){return [contextImage(),importImage()];}

function allowed(action){
  try{action();return true;}
  catch(error){if(error.message==='permission denied')return false;throw error;}
}
export function compare(reference){
  const rows=inputs().map(bytes=>{
    const image=loadSyntheticElf(bytes), {entry,memory:m,segments}=image;
    try{
      const row=[entry];
      for(const {address:a,size,fileSize} of segments){
        const value=m.read32(a);
        const flags=4+2*allowed(()=>m.write32(a,value))+Number(allowed(()=>m.executionToken(a)));
        row.push(a,size,fileSize,flags,value);
      }
      row.push(m.read32(segments[1].address+segments[1].size-4));
      if(image.createThread){
        const {toc,tls}=image.createThread(0);
        row.push(image.code,toc,tls,m.read32(toc),m.read32(tls),m.read32(tls+12));
      }else{
        if(image.imports.length!==1)throw Error('Tabla PET3 inesperada');
        row.push(image.imports[0].library,image.imports[0].nid);
      }
      return row;
    }finally{m.releaseAll();}
  });
  if(JSON.stringify(reference)!==JSON.stringify(rows))throw Error('Diferencia ELF entre GCC y JS');
  return rows.map(row=>row.length);
}
