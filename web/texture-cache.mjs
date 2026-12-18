import {readTexture} from './texture-memory.mjs';

// One device and one guest address space. Entries are in least-recently-used order.
export class TextureCache {
  #entries = new Map();
  #device;
  #memory;
  #limit;
  #closed = false;
  #stats = {hits:0, uploads:0, uploadedBytes:0, evictions:0, residentBytes:0};

  constructor(device, memory, limit = 16 * 1024 * 1024) {
    if (!Number.isSafeInteger(limit) || limit < 4) throw RangeError('invalid texture budget');
    this.#device = device;
    this.#memory = memory;
    this.#limit = limit;
    device.lost.then(() => this.close());
  }

  get device() { return this.#device; }
  get stats() { return {...this.#stats, entries:this.#entries.size}; }

  #drop(key) {
    const entry = this.#entries.get(key);
    if (!entry) return;
    entry.watch.release();
    entry.texture.destroy();
    this.#entries.delete(key);
    this.#stats.residentBytes -= entry.size;
  }

  close() {
    this.#closed = true;
    for (const key of this.#entries.keys()) this.#drop(key);
  }

  get(memory, address, width, height, format = 'argb8') {
    if (this.#closed) throw Error('closed texture cache');
    if (memory !== this.#memory) throw Error('different guest memory');
    if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=2048) ||
        !Number.isSafeInteger(address) || !['argb8','rgba8'].includes(format))
      throw RangeError('invalid texture descriptor');
    const size = width * height * 4;
    if (size > this.#limit) throw RangeError('texture exceeds budget');
    const key = [address,width,height,format].join('/');
    const old = this.#entries.get(key);
    if (old && !old.watch.dirty) {
      this.#entries.delete(key);
      this.#entries.set(key,old);
      this.#stats.hits++;
      return old.texture;
    }
    let watch, texture = old?.texture;
    try {
      watch = memory.watch(address,size);
      const pixels = readTexture(memory,{address,width,height,format});
      if (!old) {
        while (this.#stats.residentBytes + size > this.#limit) {
          this.#drop(this.#entries.keys().next().value);
          this.#stats.evictions++;
        }
        texture = this.#device.createTexture({size:[width,height,1],format:'rgba8unorm',
          usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
      }
      this.#device.queue.writeTexture({texture},pixels,
        {bytesPerRow:width*4,rowsPerImage:height},[width,height,1]);
    } catch (error) {
      watch?.release();
      if (old) this.#drop(key);
      else texture?.destroy();
      throw error;
    }
    if (!old) this.#stats.residentBytes += size;
    this.#stats.uploads++;
    this.#stats.uploadedBytes += size;
    this.#entries.delete(key);
    this.#entries.set(key,{texture,watch,size});
    return texture;
  }
}
