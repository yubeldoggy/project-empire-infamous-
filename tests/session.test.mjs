import test from 'node:test';
import assert from 'node:assert/strict';
import {services,blockers,SessionLog} from '../web/boot-services.mjs';
import {restore,controls} from '../web/district-session.mjs';
import {VirtualMemory,PAGE} from '../web/virtual-memory.mjs';
import {district,submit} from '../web/phase4.mjs';

test('NID de tiempo y de hilo por biblioteca, con escritura BE de 64 bits',()=>{
  const m=new VirtualMemory();
  m.map(PAGE,PAGE);
  let t=1;
  const kernel=services(m,null,()=>t);
  const library='sysPrxForUser';
  const {invoke,pending}=kernel.link([{library,nid:0x350d454e},{library,nid:0x8461e528},
    {library:'otra',nid:0x350d454e}]);
  assert.deepEqual(pending,['otra / 0x350d454e']);
  const r=new BigUint64Array(32);
  r[3]=BigInt(PAGE);
  assert.equal(invoke(0,r),0n);
  assert.equal(m.read32(PAGE+4),1);
  assert.equal(kernel.syscall(43),0);
  invoke(0,r);
  assert.equal(m.read32(PAGE+4),2);
  t=3.5;
  assert.equal(invoke(1,r),2500n);
  assert.throws(()=>invoke(2,r),/resuelta/);
  r[3]+=1n;
  assert.throws(()=>invoke(0,r),/Puntero/);
});
test('mutex conserva propietario al ceder y rechaza liberación ajena',()=>{
  const {syscall:s}=services(new VirtualMemory());
  assert.equal(s(103,0n),0x80010005);
  assert.equal(s(103,1n),0);
  s(43);
  assert.equal(s(104,1n),0x80010009);
  assert.equal(s(103,1n),0x8001000a);
  s(43);
  assert.equal(s(104,1n),0);
  s(43);
  assert.equal(s(103,1n),0);
  assert.throws(()=>s(404),/LV2/);
});
test('cellFs requiere un montaje explícito',()=>{
  const imports=[{library:'cellFs',nid:0x2cb51f0d}];
  assert.equal(services(null).link(imports).pending.length,1);
  const fs={call:(id,fd)=>{assert.equal(id,804);assert.equal(fd,4);return 0;}};
  const r=new BigUint64Array(32);r[3]=4n;
  assert.equal(services(null,fs).link(imports).invoke(0,r),0n);
});
test('registro acotado separado de nombres de archivos',()=>{
  const log=new SessionLog();
  for(let i=0;i<40;i++)log.record(blockers({count:8,accepted:false,reason:'privado'}));
  assert.equal(log.entries.length,32);
  assert.ok(!log.record([]).includes('privado'));
  assert.deepEqual(blockers({accepted:true,executed:true}),[]);
  assert.deepEqual(blockers({accepted:true,pending:['X']}),['ENTRADA_SIN_TRADUCCION','NID_PENDIENTES']);
});
test('la restauración descarta campos ajenos y rechaza datos inválidos',()=>{
  const s={version:1,angle:-180,shadows:true,texture:'noche'};
  assert.deepEqual(restore(JSON.stringify({...s,path:'local'})),s);
  for(const v of [{angle:181},{version:0},{texture:'otra'},{shadows:1}])
    assert.throws(()=>restore(JSON.stringify({...s,...v})));
});
test('mando respeta zona muerta, botones y prioridad de teclado',()=>{
  const pad={axes:[0.16],buttons:[{pressed:true}]};
  assert.deepEqual(controls(new Set(),pad),{turn:0,shadow:true,pause:false});
  pad.axes[0]=0.8;
  assert.equal(controls(new Set(),pad).turn,0.8);
  assert.equal(controls(new Set(['KeyA']),pad).turn,-1);
  assert.equal(controls(new Set()).turn,0);
});
test('la carga por sectores aumenta la geometría sin exceder el distrito',()=>{
  let count=0;
  for(const n of [0,2,4,6,8]){
    const mesh=district(false,n);
    assert.ok(mesh.indices.length>count);
    assert.ok(submit(mesh).draws.length);
    count=mesh.indices.length;
  }
  assert.equal(count,district(false).indices.length);
  assert.throws(()=>district(true,9),RangeError);
});
