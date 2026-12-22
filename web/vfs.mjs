// Original, read-only fixture. A mounted File/Blob is never written or uploaded.
export const MAX_READ = 1024 * 1024;
export const MAX_FILES = 20000;
export function canonicalPath(path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 4096 || /[\\:\x00-\x1f\x7f]/u.test(path)) throw new TypeError('Invalid path');
  const parts = path.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || p.length > 255)) throw new TypeError('Invalid path segment');
  return parts.join('/');
}
export class ReadOnlyVFS {
  #files = new Map();
  constructor(entries) {
    for (const {path, blob} of entries) {
      const key = canonicalPath(path);
      if (!(blob instanceof Blob) || !Number.isSafeInteger(blob.size)) throw new TypeError('Invalid file');
      if (this.#files.has(key)) throw new Error('Duplicate path');
      if (this.#files.size >= MAX_FILES) throw new RangeError('File count limit');
      this.#files.set(key, blob);
    }
  }
  static fromFiles(files) {
    return new ReadOnlyVFS(Array.from(files, blob => ({path:blob.webkitRelativePath || blob.name, blob})));
  }
  list() { return [...this.#files].map(([path, blob]) => ({path, size:blob.size})).sort((a,b)=>a.path < b.path ? -1 : a.path > b.path ? 1 : 0); }
  #get(path) {
    const blob = this.#files.get(canonicalPath(path));
    if (!blob) throw new Error('File not found');
    return blob;
  }
  stat(path) { return {path:canonicalPath(path), size:this.#get(path).size}; }
  slice(path, offset, length) {
    const blob = this.#get(path);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || length > MAX_READ || offset > blob.size || length > blob.size - offset) throw new RangeError('Invalid read range');
    return blob.slice(offset, offset + length);
  }
  async read(path, offset, length) {
    const bytes = new Uint8Array(await this.slice(path,offset,length).arrayBuffer());
    if (bytes.length !== length) throw new Error('Short read');
    return bytes;
  }
  // Pull one slice at a time. No prefetch or 32-bit truncation of file offsets.
  async *blocks(path, {offset = 0, length, blockSize = 65536, signal} = {}) {
    const size = this.#get(path).size;
    if (length === undefined) length = size - offset;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > size ||
        !Number.isSafeInteger(length) || length < 0 || length > size - offset ||
        !Number.isSafeInteger(blockSize) || blockSize < 1 || blockSize > MAX_READ)
      throw new RangeError('Invalid block range');
    const end = offset + length;
    while (offset < end) {
      signal?.throwIfAborted();
      const bytes = await this.read(path, offset, Math.min(blockSize, end - offset));
      signal?.throwIfAborted();
      const next = offset + bytes.length;
      yield {offset, bytes};
      offset = next;
    }
  }
  // Hash one bounded range, never imply this represents the entire file.
  async hashRange(path, offset, length, subtle = globalThis.crypto?.subtle) {
    if (!subtle) throw new Error('SHA-256 unavailable');
    const bytes = await this.read(path, offset, length);
    return Array.from(new Uint8Array(await subtle.digest('SHA-256', bytes)), n=>n.toString(16).padStart(2,'0')).join('');
  }
}
