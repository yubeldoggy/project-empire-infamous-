import { openAsBlob } from 'node:fs';
import { join } from 'node:path';
import { ReadOnlyVFS } from '../web/vfs.mjs';
import { discPaths, discSummary, inspectDisc } from '../web/disc.mjs';

try {
  if (process.argv.length !== 3) throw Error('Uso: node tools/disc.mjs <carpeta del disco>');
  const entries = await Promise.all(discPaths.map(async path => {
    try { return {path, blob:await openAsBlob(join(process.argv[2], path))}; }
    catch { throw Error('Falta o no se puede abrir ' + path); }
  }));
  const result = await inspectDisc(new ReadOnlyVFS(entries));
  console.log(discSummary(result));
  if (!result.referenceMatch) process.exitCode = 2;
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
