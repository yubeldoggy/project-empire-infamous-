// Test adapter only. No game binaries or instruction decoding.
export const OPS=Object.freeze({addi:1,addis:2,ori:3,add:4,xor:5,lwz:6,stw:7,ld:8,std:9,b:10,bl:11,blr:12,cmpd:13});
export const CTRL=Object.freeze({cia:0,lr:1,ctr:2,cr:3,xer:4});
export function createPpuFixture(e) {
  if(e.empire_ppu_fixture_version?.()!==1) throw new Error('PPU fixture ABI incompatible');
  const index=(r,max)=>{if(!Number.isInteger(r)||r<0||r>=max)throw new RangeError('Invalid register');return r;};
  const u64=v=>{if(typeof v!=='bigint'||v<0n||v>0xffffffffffffffffn)throw new RangeError('Expected unsigned 64-bit BigInt');return v;};
  const read=v=>BigInt.asUintN(64,v);
  const control=n=>{if(!Object.hasOwn(CTRL,n))throw new RangeError('Invalid control');return CTRL[n];};
  return Object.freeze({
    reset:()=>e.empire_ppu_reset(),
    get:r=>read(e.empire_ppu_get_gpr(index(r,32))),
    set(r,v){if(!e.empire_ppu_set_gpr(index(r,32),u64(v)))throw new RangeError('Invalid GPR');},
    getControl:n=>read(e.empire_ppu_get_control(control(n))),
    setControl(n,v){if(!e.empire_ppu_set_control(control(n),u64(v)))throw new RangeError('Invalid control value');},
    step(op,d=0,a=0,b=0,imm=0){
      if(!Object.hasOwn(OPS,op)||!Number.isInteger(imm)||imm< -2147483648||imm>2147483647)throw new RangeError('Invalid operation');
      const status=e.empire_ppu_step(OPS[op],index(d,32),index(a,32),index(b,32),imm);
      if(status!==0)throw new RangeError(status===2?'Synthetic memory fault':'Invalid operand');
    }
  });
}
// A fixed hand-authored semantic fixture, not a guest program.
export function probePpu(e){
  const p=createPpuFixture(e); p.reset(); e.empire_reset();
  p.setControl('cia',0x100n);
  p.step('addi',3,0,0,42); p.step('addi',4,3,0,-2);
  p.step('add',5,3,4); p.step('stw',5,0,0,0x200); p.step('lwz',6,0,0,0x200);
  p.step('bl',0,0,0,16); p.step('blr');
  const r={result:p.get(6).toString(),cia:p.getControl('cia').toString(16),lr:p.getControl('lr').toString(16)};
  const ok=r.result==='82'&&r.cia==='118'&&r.lr==='118';
  p.reset();e.empire_reset();return {ok,...r};
}
