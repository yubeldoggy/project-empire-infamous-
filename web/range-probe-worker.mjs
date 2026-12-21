import {rangeProvider} from './range-channel.mjs';
import {ReadOnlyVFS} from './vfs.mjs';

// Hold a real VFS result until the browser explicitly releases it.
const vfs = new ReadOnlyVFS([{path:'sample',blob:new Blob([Uint8Array.of(16,17,18,19)])}]);
let release, hold = false;
const serve = rangeProvider({
  stat: path => vfs.stat(path),
  async read(...args) {
    const bytes = await vfs.read(...args);
    if (hold) {
      hold = false;
      postMessage('held');
      await new Promise(resolve => { release = resolve; });
    }
    return bytes;
  }
},'sample',message => postMessage(message,[message.bytes.buffer]));

self.onmessage = async ({data}) => {
  if (data === 'hold') hold = true;
  else if (data === 'ping') postMessage('pong');
  else if (data === 'release') { release?.(); release = null; }
  else await serve(data);
};
