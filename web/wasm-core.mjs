export async function instantiateCore(bytes) {
  const {instance} = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  if (typeof e._initialize === 'function') e._initialize();
  return e;
}
