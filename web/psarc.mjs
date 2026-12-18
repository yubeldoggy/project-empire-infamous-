import { MAX_READ } from './vfs.mjs';

const BLOCK = 65536;
function check(ok, reason) {
  if (!ok) throw new Error(reason);
}
function u40(view, p) {
  return view.getUint8(p) * 2 ** 32 + view.getUint32(p + 1);
}

async function inflate(bytes, expected) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader();
  const output = new Uint8Array(expected);
  let used = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      check(value.length <= expected - used, 'oversized block');
      output.set(value, used);
      used += value.length;
    }
  } finally { await reader.cancel().catch(() => {}); }
  check(used === expected, 'short block');
  return output;
}

// Restricted unencrypted PSARC subset. Index by entry number, never by a host path.
export async function openArchive(vfs, path) {
  const size = vfs.stat(path).size;
  check(size >= 32, 'short header');
  const header = await vfs.read(path, 0, 32);
  const h = new DataView(header.buffer, header.byteOffset, 32);
  const version = h.getUint32(4), toc = h.getUint32(12), count = h.getUint32(20);
  check(h.getUint32(0) === 0x50534152, 'bad PSAR signature');
  check([0x10003, 0x10004].includes(version), 'unsupported version');
  check(h.getUint32(8) === 0x7a6c6962, 'unsupported codec');
  check(h.getUint32(16) === 30 && h.getUint32(24) === BLOCK && h.getUint32(28) <= 3,
    'unsupported layout or flags');
  const table = 32 + count * 30;
  check(count > 0 && count <= 100000 && toc >= table && toc <= size &&
    toc <= 8 * MAX_READ && (toc - table) % 2 === 0, 'invalid TOC');
  const index = new Uint8Array(toc - 32);
  for await (const part of vfs.blocks(path, {offset:32, length:index.length}))
    index.set(part.bytes, part.offset - 32);
  const v = new DataView(index.buffer);
  const blocks = (toc - table) / 2;
  // Prefix sums allow seeking directly to a compressed block.
  const prefix = new Float64Array(blocks + 1);
  for (let i = 0; i < blocks; i++)
    prefix[i+1] = prefix[i] + (v.getUint16(table - 32 + i * 2) || BLOCK);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const p = i * 30 + 16;
    const first = v.getUint32(p), length = u40(v,p+4), offset = u40(v,p+9);
    const end = first + Math.ceil(length / BLOCK);
    check(end <= blocks && offset >= toc && offset <= size, 'invalid entry');
    const stored = prefix[end] - prefix[first];
    check(stored <= size - offset, 'truncated payload');
    if (length % BLOCK) check(prefix[end] - prefix[end-1] <= length % BLOCK, 'invalid final block');
    entries.push(Object.freeze({first, length, offset, stored}));
  }
  function stat(id) {
    check(Number.isInteger(id) && id >= 0 && id < count, 'unknown entry');
    return entries[id];
  }
  async function read(id, start, length) {
    const entry = stat(id);
    check(Number.isSafeInteger(start) && start >= 0 && Number.isInteger(length) &&
      length >= 0 && length <= MAX_READ && length <= entry.length - start, 'invalid archive range');
    const output = new Uint8Array(length);
    for (let pos = 0; pos < length;) {
      const at = start + pos, local = Math.floor(at / BLOCK), skip = at % BLOCK;
      const i = entry.first + local;
      const offset = entry.offset + (prefix[i] - prefix[entry.first]);
      const stored = prefix[i+1] - prefix[i];
      const expected = Math.min(BLOCK, entry.length - local * BLOCK);
      const take = Math.min(length - pos, expected - skip);
      if (stored === expected) output.set(await vfs.read(path, offset + skip, take), pos);
      else {
        const bytes = await inflate(await vfs.read(path, offset, stored), expected);
        output.set(bytes.subarray(skip, skip + take), pos);
      }
      pos += take;
    }
    return output;
  }
  return Object.freeze({version, codec:'zlib', count, blocks, toc, stat, read});
}
