import test from 'node:test';
import assert from 'node:assert/strict';
import {branch,executeWord} from '../web/ppu-ops.mjs';
import {Dispatcher} from '../web/dispatch.mjs';
import {PAGE,VirtualMemory} from '../web/virtual-memory.mjs';
import {entryScan,pendingFunctions} from '../web/boot-check.mjs';

function checkProgram(check){
  const m=new VirtualMemory();
  m.map(PAGE,PAGE,'rx');
  const d=new Dispatcher(m,3,{gprBits:64});
  d.register(PAGE,f=>{check(f,m,d);return 0n;});
  d.call(PAGE);
}

test('bl, blr, bctr y límites de invitado',()=>checkProgram(({flags:s})=>{
  assert.equal(branch(s,PAGE,0x48000025),PAGE+36);
  assert.equal(s.lr,BigInt(PAGE+4));
  assert.equal(branch(s,PAGE+36,0x4e800020),PAGE+4);
  assert.equal(branch(s,PAGE,0x4bfffffc),PAGE-4);
  assert.equal(branch(s,PAGE,0x48000082),128);
  s.ctr=0x20003n;
  assert.equal(branch(s,PAGE,0x4e800420),2*PAGE);
  s.ctr=0x100000000n;
  assert.throws(()=>branch(s,PAGE,0x4e800420),/rango/);
  assert.throws(()=>branch(s,0,0x4bfffffc),/rango/);
  assert.throws(()=>branch(s,PAGE,0x4c000420),/admitido/);
}));

test('cmpwi, cmplwi, beq, bne y bucle bdnz',()=>checkProgram(f=>{
  const s=f.flags;
  f.registers[3]=0xffffffffn;
  executeWord(f,0x2c03ffff);
  assert.equal(s.cr>>>28,2);
  assert.equal(branch(s,PAGE,0x41820010),PAGE+16);
  assert.equal(branch(s,PAGE,0x40820010),PAGE+4);
  executeWord(f,0x28830001);
  assert.equal(s.cr,0x24000000);
  s.ctr=2n;
  assert.equal(branch(s,PAGE,0x4200fffc),PAGE-4);
  assert.equal(branch(s,PAGE,0x4200fffc),PAGE+4);
  assert.equal(s.ctr,0n);
}));

test('addc. y addo. distinguen acarreo, desbordamiento y SO persistente',()=>checkProgram((f,m,d)=>{
  const r=f.registers;
  r[3]=0xffffffffffffffffn;r[4]=1n;
  executeWord(f,0x7cc32015);
  assert.equal(r[6],0n);
  assert.equal(f.flags.xer,0x20000000);
  assert.equal(f.flags.cr>>>28,2);
  r[3]=0x7fffffffffffffffn;
  executeWord(f,0x7cc32615);
  assert.equal(f.flags.xer,0xe0000000);
  assert.equal(f.flags.cr>>>28,9);
  r[3]=0n;
  executeWord(f,0x7cc32615);
  assert.equal(f.flags.xer,0xa0000000);
  assert.equal(f.flags.cr>>>28,5);
  d.register(PAGE+4,child=>{
    assert.deepEqual(child.flags,f.flags);
    child.flags.xer=0;
    return 0n;
  });
  d.call(PAGE+4);
  assert.equal(f.flags.xer,0xa0000000);
}));

test('lbz, stb, lhz, lha, sth, ld y ldu respetan permisos y orden BE',()=>checkProgram((f,m)=>{
  const r=f.registers;
  m.map(2*PAGE,2*PAGE);
  r[3]=BigInt(3*PAGE-4);r[4]=0x8001n;
  executeWord(f,0xb0830000,m);
  executeWord(f,0x88a30000,m);
  assert.equal(r[5],128n);
  executeWord(f,0xa0a30000,m);
  assert.equal(r[5],0x8001n);
  executeWord(f,0xa8a30000,m);
  assert.equal(r[5],0xffffffffffff8001n);
  executeWord(f,0x98830000,m);
  assert.equal(m.read32(3*PAGE-4),0x01010000);
  r[4]=0x0123456789abcdefn;
  executeWord(f,0xf8830000,m);
  executeWord(f,0xe8a30000,m);
  assert.equal(r[5],r[4]);
  m.protect(3*PAGE,'r');
  assert.throws(()=>executeWord(f,0xf8830000,m),/permission/);
  r[3]-=4n;
  executeWord(f,0xe8a30005,m);
  assert.equal(r[3],BigInt(3*PAGE-4));
  assert.throws(()=>executeWord(f,0xe8630005,m),/admitida/);
}));

test('el análisis informa destinos directos sin leer la función llamada',()=>{
  const memory=new VirtualMemory();
  memory.map(PAGE,PAGE);
  const scan=()=>entryScan({memory,entry:PAGE,code:{address:PAGE,length:64}});
  memory.write32(PAGE,0x48000021);
  assert.deepEqual(scan(),{words:0,stop:'control',op:18,pc:PAGE,target:PAGE+32,inCode:true,link:true});
  memory.write32(PAGE,0x48000041);
  assert.equal(scan().inCode,false);
});

test('diagnóstico acotado de llamadas repetidas, indirectas, externas y bucles',()=>{
  const memory=new VirtualMemory();
  memory.map(PAGE,PAGE);
  const scan=()=>pendingFunctions({memory,entry:PAGE,code:{address:PAGE,length:2048}});
  [0x48000021,0x4800001d,0x4e800421,0x48000000].forEach((w,i)=>memory.write32(PAGE+i*4,w));
  memory.write32(PAGE+32,0x48001001);
  assert.deepEqual(scan(),{calls:[{target:PAGE+32,inCode:true},{target:PAGE+4128,inCode:false}],
    indirect:[PAGE+8],truncated:false,visited:6,unsupported:[PAGE+36]});
  for(let i=0;i<257;i++)memory.write32(PAGE+4*i,0x60000000);
  assert.ok(scan().truncated);
});
