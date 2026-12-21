import {capabilities} from './diagnostics.mjs';

// Two one-shot mailboxes. Each run owns both workers and a fresh buffer.
export async function syncProbe(env=globalThis,timeout=5000) {
  const caps = capabilities(env);
  if (!caps.secure || !caps.isolated) return {status:'isolation'};
  if (!caps.workers || !caps.sharedMemory || typeof env.Atomics?.waitAsync !== 'function')
    return {status:'unsupported'};
  const buffer = new env.SharedArrayBuffer(4*Int32Array.BYTES_PER_ELEMENT);
  const workers = [];
  let timer;
  try {
    for (let i=0;i<2;i++)
      workers.push(new env.Worker(new URL('./sync-worker.mjs',import.meta.url),{type:'module'}));
    const [producer,consumer] = workers;
    return await new Promise(resolve => {
      timer = setTimeout(()=>resolve({status:'timeout'}),timeout);
      const fail = () => resolve({status:'failed'});
      const send = (worker,round,action) => worker.postMessage({buffer,round,action});
      let phase = 'early', woke = false, received = false;
      for (const worker of workers) {
        worker.onerror = worker.onmessageerror = fail;
        worker.onmessage = ({data}) => {
          const {round,event,value} = data ?? {};
          try {
            if (phase === 'early' && worker === producer && round === 0 &&
                event === 'published' && value === 0) {
              phase = 'read';
              send(consumer,0,'consume');
            } else if (phase === 'read' && worker === consumer && round === 0 &&
                       event === 'consumed' && value === 41) {
              phase = 'wait';
              send(consumer,1,'consume');
            } else if (phase === 'wait' && worker === consumer && round === 1 && event === 'waiting') {
              phase = 'late';
              send(producer,1,'publish');
            } else if (phase === 'late' && round === 1) {
              // Independent message ports can deliver these confirmations in either order.
              if (worker === producer && event === 'published' && value === 1 && !woke)
                woke = true;
              else if (worker === consumer && event === 'consumed' && value === 42 && !received)
                received = true;
              else return fail();
              if (woke && received) resolve({status:'ok',rounds:2,bytes:buffer.byteLength});
            } else fail();
          } catch { fail(); }
        };
      }
      send(producer,0,'publish');
    });
  } catch { return {status:'failed'}; }
  finally {
    clearTimeout(timer);
    for (const worker of workers) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
  }
}
