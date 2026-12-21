// One signal and one payload per round. Only the producer writes.
self.onmessage = async ({data:{buffer,round,action}}) => {
  const words = new Int32Array(buffer);
  const slot = round*2;
  const report = (event,value) => postMessage({round,event,value});
  try {
    if (action === 'publish') {
      Atomics.store(words,slot+1,41+round);
      Atomics.store(words,slot,1);
      report('published',Atomics.notify(words,slot,1));
    } else if (action === 'consume') {
      const wait = Atomics.waitAsync(words,slot,0);
      // The waiter is registered before the producer can receive this event.
      if (wait.async) report('waiting');
      const status = await wait.value;
      if (status !== (round === 0 ? 'not-equal' : 'ok') ||
          Atomics.load(words,slot) !== 1) throw Error();
      report('consumed',Atomics.load(words,slot+1));
    }
  } catch { report('failed'); }
};
