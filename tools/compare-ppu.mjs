import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {instantiateCore} from '../web/wasm-core.mjs';
import {OPS, CTRL} from '../web/ppu-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const fields=['estado',...Array.from({length:32},(_,i)=>'r'+i),...Object.keys(CTRL)];
const header=fields.length*8, size=header+65536;
// Reuse the fixed PE-008 case and include a full-width value and two rejected steps.
const steps=[
  ['addi',3,0,0,42],['addi',4,3,0,-2],['add',5,3,4,0],
  ['stw',5,0,0,512],['lwz',6,0,0,512],['bl',0,0,0,16],['blr',0,0,0,0],
  ['addi',7,0,0,-1],['std',7,0,0,520],['cmpd',2,7,6,0],
  ['lwz',8,0,0,513],['addi',9,0,0,32768]
];
export const vector=steps.map(([op,...args])=>[OPS[op],...args]);
const input=vector.map(a=>a.join(' ')).join('\n')+'\n';

export async function wasmTrace(){
  const e=await instantiateCore(await readFile(join(root,'web/wasm/empire.wasm')));
  if(e.empire_ppu_fixture_version()!==1 || e.empire_memory_size()!==65536)
    throw Error('ABI del banco PPU incompatible');
  e.empire_reset();
  e.empire_ppu_reset();
  if(!e.empire_ppu_set_control(CTRL.cia,0x100n)) throw Error('CIA inicial inválida');
  const trace=Buffer.alloc(size*steps.length);
  for(const [index,args] of vector.entries()){
    const start=index*size;
    const status=e.empire_ppu_step(...args);
    const values=[BigInt(status),...Array.from({length:32},(_,i)=>e.empire_ppu_get_gpr(i)),
      ...Object.values(CTRL).map(i=>e.empire_ppu_get_control(i))];
    values.forEach((v,i)=>trace.writeBigUInt64BE(BigInt.asUintN(64,v),start+i*8));
    trace.set(new Uint8Array(e.memory.buffer,e.empire_memory_ptr(),65536),start+header);
    if(status!==(index===10?2:index===11?1:0)) throw Error('Estado inesperado en paso '+(index+1));
    if(index===6 && (values[7]!==82n || values[33]!==0x118n || values[34]!==0x118n ||
       trace.readUInt32BE(start+header+512)!==82))
      throw Error('Resultado PE-008 inesperado');
  }
  return trace;
}

export function compare(native,wasm){
  if(native.length!==size*steps.length || wasm.length!==native.length)
    throw Error('Longitud de traza incorrecta');
  for(let i=0;i<native.length;i++){
    if(native[i]===wasm[i]) continue;
    const step=Math.floor(i/size), offset=i%size;
    const field=offset<header?fields[Math.floor(offset/8)]:'memoria 0x'+(offset-header).toString(16);
    const read=buf=>offset<header?buf.readBigUInt64BE(i-offset%8):buf[i];
    throw Error('Paso '+(step+1)+' '+steps[step][0]+' · '+field+
      ' · nativo 0x'+read(native).toString(16)+' · WASM 0x'+read(wasm).toString(16));
  }
  return steps.length;
}

async function nativeTrace(){
  if(process.platform!=='linux') throw Error('Se requiere Linux para la referencia nativa');
  const folder=await mkdtemp(join(tmpdir(),'empire-ppu-'));
  const exe=join(folder,'snapshot');
  try{
    execFileSync('cc',['-std=c17','-O2','src/core/empire.c','src/ppu/fixture.c',
      'src/platform/ppu_snapshot.c','-o',exe],{cwd:root,timeout:60000});
    return execFileSync(exe,[],{cwd:folder,input,
      timeout:10000,maxBuffer:size*steps.length+1});
  }finally{
    await rm(folder,{recursive:true,force:true});
  }
}

// Keep the Linux executable in a private temporary directory. Transfer raw bytes.
export function wslTrace(){
  const script=`import subprocess, tempfile, sys
with tempfile.TemporaryDirectory(prefix="empire-ppu-") as folder:
    exe = folder + "/snapshot"
    subprocess.run(["/usr/bin/cc", "-std=c17", "-O2", "src/core/empire.c",
                    "src/ppu/fixture.c", "src/platform/ppu_snapshot.c", "-o", exe],
                   check=True, timeout=60, stdout=sys.stderr)
    subprocess.run([exe], cwd=folder, check=True, timeout=10)
`;
  return execFileSync('wsl.exe',['-d','Ubuntu-24.04','-u','nobody','--exec',
    '/usr/bin/python3','-I','-c',script],{cwd:root,input,timeout:90000,maxBuffer:size*steps.length+1});
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(args.length>1 || (args.length && !['--native','--wsl'].includes(args[0]))) throw Error('Opción no válida');
  const wasm=await wasmTrace();
  if(args.length) console.log(compare(args[0]==='--wsl'?wslTrace():await nativeTrace(),wasm),
    'pasos coincidentes del banco propio ·',wasm.length,'bytes por traza');
  else console.log(steps.length,'pasos WASM registrados. Comparación nativa pendiente.');
}
