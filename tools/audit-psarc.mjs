import { openAsBlob } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ReadOnlyVFS, MAX_READ } from '../web/vfs.mjs';
import { openArchive } from '../web/psarc.mjs';

async function audit(file) {
  const blob = await openAsBlob(file);
  const header = new DataView(await blob.slice(0,32).arrayBuffer());
  if (header.byteLength !== 32 || header.getUint32(0) !== 0x50534152) throw Error('invalid header');
  const limit = header.getUint32(12);
  if (limit < 32 || limit > 8 * MAX_READ || limit > blob.size) throw Error('invalid index length');
  // Give the parser access only to the index, while retaining the file size for range checks.
  const index = new ReadOnlyVFS([{path:'index',blob:blob.slice(0,limit)}]);
  const result = await openArchive({
    stat: () => ({size:blob.size}),
    read: index.read.bind(index),
    blocks: index.blocks.bind(index),
  },'index');
  const {version,codec,count,blocks,toc} = result;
  return {version:version.toString(16),codec,count,blocks,toc};
}

async function scan(dir) {
  for (const item of await readdir(dir,{withFileTypes:true})) {
    if (item.isSymbolicLink()) continue;
    const file = join(dir,item.name);
    if (item.isDirectory()) await scan(file);
    else if (item.isFile() && /\.psarc(_s)?$/i.test(item.name)) {
      try {
        const r = await audit(file);
        console.log(item.name,r.version,r.codec,r.count,r.blocks,r.toc);
        totals.ok++;
        totals.entries += r.count;
        totals.indexBytes += r.toc;
      } catch(e) {
        totals.failed++;
        console.error(item.name,e.code || e.message);
      }
    }
  }
}
const totals = {ok:0,failed:0,entries:0,indexBytes:0};
if (process.argv.length !== 3) throw Error('Usage: node tools/audit-psarc.mjs <directory>');
await scan(process.argv[2]);
console.log(totals);
if (!totals.ok || totals.failed) process.exitCode = 1;
