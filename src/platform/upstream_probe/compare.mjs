import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [wasm,native]=process.argv.slice(2);
const {instance}=await WebAssembly.instantiate(await readFile(wasm),{});
const fn=instance.exports.empire_upstream_probe;
const seeds=[0n,1n,0x12345678n,0xffffffffn,0x80000000n];
const expected=(i,s)=>{const w=(s<<32n)|(s^0xffffffffn);switch(i){
  case 0:return s&255n;
  case 1:return ((s&65535n)<<16n)|(s&65535n);
  case 2:case 4:return (s<<32n)|s;
  case 3:case 5:case 8:return w;
  case 6:return 2n;
  case 7:return 0n;
  default:throw Error('unknown case');
}};
const lines=(await readFile(native,'utf8')).trim().split(/\r?\n/);
assert.equal(lines.length,seeds.length*9);
let n=0;
for(const s of seeds) for(let i=0;i<9;i++){
  const [seed,index,result]=lines[n++].split(' ');
  assert.equal(BigInt('0x'+seed),s);assert.equal(Number(index),i);
  const want=expected(i,s);
  assert.equal(BigInt('0x'+result),want,`native case ${i}`);
  assert.equal(BigInt.asUintN(64,fn(i,Number(s))),want,`WASM case ${i}`);
}
assert.throws(()=>fn(9,0),WebAssembly.RuntimeError);
console.log(JSON.stringify({native_wasm_expected_matches:n,wasm_unsupported_slow_path_traps:true,scope:'upstream-generated-header-only'}));
