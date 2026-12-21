import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {syncProbe} from '../web/sync-probe.mjs';

// Adapt Node's message port to the same module used by the browser.
if (!isMainThread) {
  globalThis.self = globalThis;
  globalThis.postMessage = data => parentPort.postMessage(data);
  await import(workerData);
  parentPort.on('message',data=>self.onmessage({data}));
} else {
  const env = {isSecureContext:true,crossOriginIsolated:true,SharedArrayBuffer,Atomics};
  test('sin aislamiento o sin waitAsync no se crean hilos',async () => {
    let started = 0;
    class Unexpected { constructor(){started++;} }
    const base = {...env,Worker:Unexpected};
    assert.equal((await syncProbe({...base,crossOriginIsolated:false})).status,'isolation');
    assert.equal((await syncProbe({...base,Atomics:{}})).status,'unsupported');
    assert.equal(started,0);
  });

  test('un bloqueo cierra ambos hilos y permite repetir con memoria nueva',async () => {
    const buffers = new Set();
    let closed = 0;
    class Silent {
      postMessage({buffer}) { buffers.add(buffer); }
      terminate() { closed++; }
    }
    assert.equal((await syncProbe({...env,Worker:Silent},20)).status,'timeout');
    assert.equal(closed,2);
    class Thread extends Silent {
      constructor(url) {
        super();
        this.thread = new Worker(new URL(import.meta.url),{workerData:url.href});
        this.thread.on('message',data=>this.onmessage?.({data}));
        this.thread.on('error',()=>this.onerror?.());
      }
      postMessage(msg) { super.postMessage(msg); this.thread.postMessage(msg); }
      terminate() { super.terminate(); this.thread.terminate(); }
    }
    assert.deepEqual(await syncProbe({...env,Worker:Thread}),{status:'ok',rounds:2,bytes:16});
    assert.equal(buffers.size,2);
    assert.equal(closed,4);
  });

  test('una señal incorrecta falla sin consumir el resto del plazo',async () => {
    let closed = 0;
    class Invalid {
      postMessage() { this.onmessage({data:{round:0,event:'published',value:1}}); }
      terminate() { closed++; }
    }
    assert.equal((await syncProbe({...env,Worker:Invalid})).status,'failed');
    assert.equal(closed,2);
  });
}
