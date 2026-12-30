import {inspectElfFile,bootSummary} from './boot-check.mjs';
import {openArchive} from './psarc.mjs';
const decoder = new TextDecoder('utf-8', {fatal:true});
const fields = ['TITLE_ID', 'VERSION', 'APP_VER', 'CATEGORY'];
const idPattern = /^[A-Z]{4}[0-9]{5}$/;
const revision = /^[0-9]{2}\.[0-9]{2}$/;
export const discPaths = ['PS3_GAME/PARAM.SFO', 'PS3_DISC.SFB', 'PS3_GAME/USRDIR/EBOOT.BIN'];

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function stringAt(bytes, start, end) {
  check(start >= 0 && start < end && end <= bytes.length, 'Campo fuera de rango');
  const field = bytes.subarray(start, end);
  const zero = field.indexOf(0);
  check(zero > 0, 'Texto sin terminador');
  return decoder.decode(field.subarray(0, zero));
}

export function parseSfo(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  check(bytes.length >= 20 && v.getUint32(0) === 0x00505346, 'PARAM.SFO inválido');
  const u32 = p => v.getUint32(p, true);
  const keys = u32(8), data = u32(12), count = u32(16);
  check(count <= 1024 && 20 + count * 16 <= keys && keys < data && data <= bytes.length,
    'Tabla SFO inválida');
  const result = new Map();
  for (let i = 0; i < count; i++) {
    const p = 20 + 16 * i;
    const key = stringAt(bytes, keys + v.getUint16(p, true), data);
    const size = u32(p + 4), capacity = u32(p + 8), start = data + u32(p + 12);
    check(size <= capacity && start + capacity <= bytes.length, 'Tamaño SFO inválido');
    if (!fields.includes(key)) continue;
    check(!result.has(key) && v.getUint16(p + 2, true) === 0x204, 'Campo SFO ambiguo');
    result.set(key, stringAt(bytes, start, start + size));
  }
  const [id, version, app, category] = fields.map(key => result.get(key));
  check(idPattern.test(id) && revision.test(version) && revision.test(app) && category === 'DG',
    'Metadatos de disco incompletos o inválidos');
  return {id, version, app};
}

export function parseSfb(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  check(bytes.length >= 64 && v.getUint32(0) === 0x2e534642, 'PS3_DISC.SFB inválido');
  let id, end = bytes.length;
  for (let p = 32; p + 32 <= end && bytes[p]; p += 32) {
    const key = stringAt(bytes, p, p + 16);
    const start = v.getUint32(p + 16), size = v.getUint32(p + 20);
    check(start >= p + 32 && start + size <= bytes.length, 'Tabla SFB inválida');
    end = Math.min(end, start);
    if (key !== 'TITLE_ID') continue;
    const text = stringAt(bytes, start, start + size);
    check(!id && /^[A-Z]{4}-?[0-9]{5}$/.test(text), 'Identificador SFB inválido');
    id = text.replace('-', '');
  }
  check(id, 'Falta TITLE_ID en SFB');
  return id;
}

async function checkBoot(vfs,path,size,format) {
  if(format==='desconocida')return {accepted:false,reason:'Formato desconocido'};
  const {checkDeclaredLayout}=await import('./ppc-elf.mjs');
  if(format==='ELF')return inspectElfFile(vfs,path);
  check(size>=64,'Cabecera SELF incompleta');
  const sce=new DataView((await vfs.read(path,0,64)).buffer);
  const limit=sce.getBigUint64(16), elf=sce.getBigUint64(48), table=sce.getBigUint64(56);
  check(sce.getUint32(4)===2 && sce.getUint16(10)===1 &&
    limit+sce.getBigUint64(24)===BigInt(size) && limit<=65536n &&
    elf>=112n && table===elf+64n && table<=limit,'Cabecera SELF no admitida');
  const header=await vfs.read(path,Number(elf),64);
  const v=new DataView(header.buffer), count=v.getUint16(56);
  check(v.getBigUint64(32)===64n && v.getUint16(54)===56 && count>0 && count<=32 &&
    table+BigInt(count*56)<=limit,'Tabla SELF fuera de la cabecera');
  const bytes=new Uint8Array(64+count*56);
  bytes.set(header);
  bytes.set(await vfs.read(path,Number(table),count*56),64);
  return {accepted:false,...checkDeclaredLayout(bytes.buffer),
    reason:'Arranque bloqueado. El cargador requiere un ELF directo y recibió SELF.'};
}

export async function inspectDisc(vfs,{checkLoader=false}={}) {
  const files = new Map(vfs.list().map(f => [f.path, f.size]));
  const roots = [...files.keys()].filter(p => p === discPaths[0] || p.endsWith('/' + discPaths[0]));
  check(roots.length === 1, 'Selecciona una sola carpeta con PS3_GAME/PARAM.SFO');
  const root = roots[0].slice(0, -discPaths[0].length);
  const [sfo, sfb, boot] = discPaths.map(p => {
    check(files.has(root + p), 'Falta ' + p + '. Selecciona la carpeta que contiene PS3_GAME.');
    return root + p;
  });
  async function metadata(path) {
    const size = files.get(path);
    check(size > 0 && size <= 65536, 'Tamaño de metadatos no admitido');
    const bytes = new Uint8Array(size);
    for await (const block of vfs.blocks(path, {blockSize:4096})) bytes.set(block.bytes, block.offset);
    return bytes;
  }
  const [a,b,header] = await Promise.all([metadata(sfo), metadata(sfb), vfs.read(boot, 0, 8)]);
  const info = parseSfo(a);
  check(parseSfb(b) === info.id, 'Los identificadores SFO y SFB no coinciden');
  const magic = new DataView(header.buffer, header.byteOffset).getUint32(0);
  const format = magic === 0x53434500 ? 'SCE' : magic === 0x7f454c46 ? 'ELF' : 'desconocida';
  const result={...info, format, editionMatch:info.id === 'BCUS98119',
    referenceMatch:info.id === 'BCUS98119' && info.version === '02.00' &&
      info.app === '01.00' && format === 'SCE'};
  if(checkLoader){
    const resources=[...files.keys()].filter(p=>p.startsWith(root+'PS3_GAME/') && /\.psarc(_s)?$/i.test(p));
    const archives={total:resources.length,checked:0,failed:0};
    for(const path of resources.slice(0,32)){
      try{await openArchive(vfs,path,{cacheBytes:0});archives.checked++;}
      catch{archives.failed++;}
    }
    result.archives=archives;
    try{result.boot=await checkBoot(vfs,boot,files.get(boot),format);}
    catch(error){result.boot={accepted:false,reason:'Comprobación detenida. '+error.message};}
  }
  return result;
}

export function discSummary(r) {
  const status = r.referenceMatch ? 'Coincide con el perfil de referencia' :
    r.editionMatch ? 'Misma edición, perfil diferente' : 'Otra edición';
  return [status, r.id + ' · disco ' + r.version + ' · aplicación ' + r.app,
    'Cabecera de EBOOT.BIN: ' + r.format,
    r.archives?'Índices PSARC verificados: '+r.archives.checked+' de '+r.archives.total+
      ' · rechazados: '+r.archives.failed+' · máximo 32 por consulta':'',
    r.boot?.count ? r.boot.count+' cabeceras · '+r.boot.loads+' segmentos de carga · '+
      r.boot.mapped/1024+' KiB reservados en la prueba · TLS de '+r.boot.tls+' bytes' : '',
    r.boot ? bootSummary(r.boot) : 'Solo se comprobaron los metadatos.'].filter(Boolean).join('\n');
}
