import { VirtualMemory, PAGE } from './virtual-memory.mjs';

// Linear guest textures only. The returned snapshot belongs to the caller.
export function readTexture(memory, {address, width, height, pitch = width * 4, format = 'rgba8'}) {
  if (![address,width,height,pitch].every(Number.isSafeInteger) || address < 0 ||
      width < 1 || height < 1 || width > 2048 || height > 2048 ||
      pitch < width * 4 || pitch > 2 ** 32 ||
      (height - 1) * pitch + width * 4 > 2 ** 32 - address)
    throw new RangeError('invalid texture layout');
  if (!['rgba8','argb8'].includes(format)) throw new Error('unsupported texture format');
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = memory.read(address + y * pitch, width * 4);
    const start = y * width * 4;
    if (format === 'rgba8') out.set(row, start);
    else for (let i = 0; i < row.length; i += 4) {
      out[start+i] = row[i+1];
      out[start+i+1] = row[i+2];
      out[start+i+2] = row[i+3];
      out[start+i+3] = row[i];
    }
  }
  return out;
}

export function textureBank() {
  const memory = new VirtualMemory(2 * PAGE);
  const base = 2 * PAGE - 8;
  memory.map(PAGE, 2 * PAGE);
  // Two ARGB8 tiles. Tile zero straddles a page boundary.
  for (const offset of [0,16]) {
    memory.write32(base + offset, 0xffff0000);
    memory.write32(base + offset + 4, 0xff00ff00);
    memory.write32(base + offset + 8, 0xff0000ff);
    memory.write32(base + offset + 12, offset ? 0xffff00ff : 0xffffff00);
  }
  return {memory,base};
}

export function fifoTexture(bank, offset) {
  if (offset !== 0 && offset !== 16) throw new RangeError('unknown texture slot');
  return readTexture(bank.memory, {address:bank.base + offset, width:2, height:2, format:'argb8'});
}
