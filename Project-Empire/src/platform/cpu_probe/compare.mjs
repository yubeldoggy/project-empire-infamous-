import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [native,...wasms]=process.argv.slice(2);
const mask=0xffffffffffffffffn, m32=0xffffffffn;
const u64=x=>BigInt.asUintN(64,x), u32=x=>BigInt.asUintN(32,x), s64=x=>BigInt.asIntN(64,x);
const cmp=(a,b)=>a<b?8n:a>b?4n:2n;
function ppu(op,a,b){switch(op){
 case 0:return u64(a+b);case 1:return u64(b-a);case 2:return a^b;case 3:return a+b>mask?1n:0n;
 case 4:return cmp(s64(a),s64(b))<<16n;case 5:return cmp(a,b);
 case 6:return (cmp(s64(a),s64(b))|1n)<<28n;case 7:return mask;case 8:return a&b;
 default:throw Error('invalid op');}}
function spu(op,l,a,b){const x=Array.from({length:4},(_,i)=>u32(a+BigInt(i)*0x1020304n));const y=u32(b+BigInt(l)*7n), v=x[l];switch(op){
 case 0:return u32(v+y);case 1:return u32(y-v);case 2:return v^y;case 3:return v===y?m32:0n;case 4:return (v+y)>>32n;
 case 5:return BigInt(Math.clz32(Number(v)));case 6:return (y&63n)>31n?0n:u32(v<<(y&63n));
 case 7:{const s=y&31n;return u32((v<<s)|(v>>(32n-s)));}
 case 8:{const bytes=x.flatMap(w=>[24n,16n,8n,0n].map(s=>Number((w>>s)&255n)));let r=0n;for(let i=0;i<4;i++)r=(r<<8n)|BigInt(bytes[(l*4+i+Number(b&15n))%16]);return r;}
 case 9:return v&y;default:throw Error('invalid op');}}
const pairs=[[0n,0n],[1n,1n],[mask,1n],[mask,mask],[1n<<63n,0n],[(1n<<63n)-1n,1n<<63n],[0x123456789abcdef0n,0xfedcba9876543210n],[0xffffffffn,1n],[0n,32n],[0xffffffffn,31n],[0x1020304n,15n]];
let seed=0x7123ab91n;function rng(){seed=u64(seed^(seed<<13n));seed^=seed>>7n;seed=u64(seed^(seed<<17n));return seed;}
for(let i=0;i<64;i++)pairs.push([rng(),rng()]);
const cases=[];
for(const [a,b] of pairs){for(let op=0;op<9;op++)cases.push([0,op,0,a,b,ppu(op,a,b)]);for(let op=0;op<10;op++)for(let l=0;l<4;l++)cases.push([1,op,l,u32(a),u32(b),spu(op,l,u32(a),u32(b))]);}
const input=cases.map(([k,o,l,a,b])=>`${k} ${o} ${l} ${a.toString(16)} ${b.toString(16)}`).join('\n')+'\n';
const proc=spawnSync(native,{input,encoding:'utf8',maxBuffer:2**22});if(proc.error)throw proc.error;assert.equal(proc.status,0,proc.stderr);
const results=proc.stdout.trim().split(/\r?\n/);assert.equal(results.length,cases.length);
const instances=await Promise.all(wasms.map(async path=>{const bytes=await readFile(path);const mod=await WebAssembly.compile(bytes);assert.deepEqual(WebAssembly.Module.imports(mod),[]);return WebAssembly.instantiate(mod,{});}));
for(const [i,[k,o,l,a,b,want]] of cases.entries()){
 assert.equal(BigInt('0x'+results[i]),want,`native ${i}`);
 for(const instance of instances){const e=instance.exports;const got=k===0?u64(e.empire_ppu(o,a,b)):BigInt(e.empire_spu(o,l,Number(a),Number(b))>>>0);assert.equal(got,want,`WASM ${i}`);}
}
for(const {exports:e} of instances){assert.throws(()=>e.empire_ppu(99,0n,0n),WebAssembly.RuntimeError);assert.throws(()=>e.empire_spu(0,4,0,0),WebAssembly.RuntimeError);assert.throws(()=>e.empire_spu(99,0,0,0),WebAssembly.RuntimeError);}
console.log(JSON.stringify({input_pairs:pairs.length,ppu_cases:pairs.length*9,spu_lane_cases:pairs.length*40,native_wasm_expected_matches:cases.length,wasm_variants:instances.length,scope:'selected upstream CPU integer helpers; no dispatch, threads or game'}));
