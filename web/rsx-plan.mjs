// Already-decoded synthetic method/value pairs. Not a FIFO parser.
const BEGIN_END = 0x1808, DRAW_INDEX = 0x1824, TRIANGLES = 5;

export function indexedPlan(commands, indexCount) {
  const draws = [];
  let active = false;
  if (!Number.isSafeInteger(indexCount) || indexCount < 0) throw Error('invalid index count');
  for (const [method, word] of commands) {
    if (!Number.isInteger(word) || word < 0 || word > 0xffffffff) throw Error('invalid word');
    if (method === BEGIN_END) {
      if (!active && word === TRIANGLES) active = true;
      else if (active && word === 0) active = false;
      else throw Error('invalid primitive transition');
    } else if (method === DRAW_INDEX && active) {
      const first = word & 0xffffff;
      const count = (word >>> 24) + 1;
      if (count % 3 || first + count > indexCount) throw Error('invalid triangle range');
      draws.push({ first, count });
    } else throw Error('unsupported command or state');
  }
  if (active || !draws.length) throw Error('incomplete stream');
  return draws;
}

export function sceneCommands() {
  return [[BEGIN_END, TRIANGLES], [DRAW_INDEX, 0x02000000],
    [DRAW_INDEX, 0x05000003], [BEGIN_END, 0]];
}

// Single-pass laboratory subset. State is set before the first primitive.
export function fifoPlan(bytes, vertices, indices) {
  if (!(bytes instanceof Uint8Array) || bytes.length % 4 || bytes.length > 16384)
    throw Error('invalid FIFO length');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const draws = [];
  let active = false, depth = true, texture = 0, color = 0xff000000, clear;
  let horizontal,vertical,depthWrite=true,compare='less',writeMask=15;
  for (let p = 0; p < bytes.length;) {
    const h = v.getUint32(p);
    p += 4;
    const type = h >>> 29, words = (h >>> 18) & 2047;
    if ((type !== 0 && type !== 2) || (h & 0x3e003) || !words || p + words * 4 > bytes.length)
      throw Error('invalid FIFO packet');
    for (let i = 0; i < words; i++, p += 4) {
      const method = (h & 0x1ffc) + (type === 0 ? i * 4 : 0);
      const word = v.getUint32(p);
      if (method === BEGIN_END) {
        if (!active && word === TRIANGLES) active = true;
        else if (active && word === 0) active = false;
        else throw Error('invalid primitive transition');
      } else if (active && (method === DRAW_INDEX || method === 0x1814)) {
        const indexed = method === DRAW_INDEX;
        const first = word & 0xffffff, count = (word >>> 24) + 1;
        if (count % 3 || first + count > (indexed ? indices : vertices))
          throw Error('invalid triangle range');
        draws.push({first,count,indexed});
      } else if (active || draws.length) throw Error('unexpected draw state');
      else if(method===0xa6c && word>=512 && word<=519)
        compare=['never','less','equal','less-equal','greater','not-equal','greater-equal','always'][word-512];
      else if(method===0x324 && !(word&0xfefefefe))
        writeMask=((word>>>16)&1)|((word>>>7)&2)|((word&1)<<2)|((word>>>21)&8);
      else if (method === 0x1d90) color = word;
      else if (method === 0x1d94 && word === 0xf1 && !clear)
        clear = [16,8,0,24].map(shift => ((color >>> shift) & 255) / 255);
      else if (method === 0xa74 && word <= 1) depth = Boolean(word);
      else if (method === 0xa70 && word <= 1) depthWrite = Boolean(word);
      else if (method === 0x8c0 || method === 0x8c4) {
        const start=word&65535, size=word>>>16;
        if (!size || start+size>65536) throw Error('invalid scissor range');
        if (method===0x8c0) horizontal=[start,size];
        else vertical=[start,size];
      }
      else if (method === 0x1a00 && (word === 0 || word === 16)) texture = word;
      else throw Error('unsupported FIFO method or value');
    }
  }
  if (active || !draws.length || !clear) throw Error('incomplete FIFO');
  if(Boolean(horizontal)!==Boolean(vertical))throw Error('incomplete scissor');
  const scissor=horizontal?[horizontal[0],vertical[0],horizontal[1],vertical[1]]:null;
  return {draws, depth, texture, clear,depthWrite,scissor,compare,writeMask};
}

export function sceneFIFO(alternate = false) {
  const words = [
    0x81d90, alternate ? 0xff204060 : 0xff000000, 0xf1,
    0x40a74, alternate ? 0 : 1,
    0x41a00, alternate ? 16 : 0,
    0x41808, TRIANGLES,
    0x41814, 0x02000000,
    0x40041824, 0x05000003,
    0x41808, 0
  ];
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  words.forEach((word,i) => view.setUint32(i * 4,word));
  return bytes;
}
