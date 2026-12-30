import {inspectElfFile} from './boot-check.mjs';
import {ReadOnlyVFS} from './vfs.mjs';

self.onmessage=async ({data:file})=>{
  try{
    const vfs=new ReadOnlyVFS([{path:'input.elf',blob:file}]);
    const boot=await inspectElfFile(vfs,'input.elf',{allowDemo:true});
    self.postMessage({boot});
  }catch(error){self.postMessage({error:error.message});}
};
