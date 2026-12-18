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

export async function inspectDisc(vfs) {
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
  return {...info, format, editionMatch:info.id === 'BCUS98119',
    referenceMatch:info.id === 'BCUS98119' && info.version === '02.00' &&
      info.app === '01.00' && format === 'SCE'};
}

export function discSummary(r) {
  const status = r.referenceMatch ? 'Coincide con el perfil de referencia' :
    r.editionMatch ? 'Misma edición, perfil diferente' : 'Otra edición';
  return [status, r.id + ' · disco ' + r.version + ' · aplicación ' + r.app,
    'Cabecera de EBOOT.BIN: ' + r.format,
    'Solo metadatos. El cargador experimental admite únicamente muestras sintéticas.'].join('\n');
}
