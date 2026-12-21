import test from 'node:test';
import assert from 'node:assert/strict';
import {BUTTONS,DEFAULT_KEYS,validateBindings,neutral,stick,axisByte,keyboardState,gamepadState,selectGamepad,encodePad,runInputProbe} from '../web/input-pad.mjs';
import {createDiagnostics,capabilities} from '../web/diagnostics.mjs';

test('el Worker entrega paquetes nuevos y distingue conexión, cambio y desconexión',async()=>{
  const replies=[];
  globalThis.self={};
  globalThis.postMessage=(msg,transfer)=>replies.push(structuredClone(msg,{transfer}));
  try{
    await import('../web/input-worker.mjs');
    for(const port of [null,0,0,1,null,1]){
      const state=port===null?neutral():gamepadState(mock([1,0,0,0],{0:1}));
      self.onmessage({data:{port,state}});
      const reply=replies.at(-1);
      assert.equal(reply.sequence,replies.length);
      assert.deepEqual(reply.bytes,encodePad(state));
    }
    assert.deepEqual(replies.map(r=>r.change),['','conectado','','cambio de mando','desconectado','conectado']);
  }finally{
    delete globalThis.self;
    delete globalThis.postMessage;
  }
});
const mock=(axes=[0,0,0,0],pressed={})=>({mapping:'standard',connected:true,axes,buttons:Array.from({length:17},(_,i)=>({value:pressed[i]??0,pressed:(pressed[i]??0)>=.5}))});
test('all 16 button bits are unique and exhaustive',()=>{assert.equal(new Set(Object.values(BUTTONS)).size,16);assert.equal(Object.values(BUTTONS).reduce((a,b)=>a|b,0),65535);});
test('axis boundaries and invalid input',()=>{assert.deepEqual([-2,-1,0,1,2,NaN,Infinity].map(axisByte),[0,0,128,255,255,128,128]);});
test('axis monotonicity and quantization error',()=>{let prev=-1;for(let i=-1024;i<=1024;i++){const x=i/1024,b=axisByte(x);assert.ok(b>=prev);assert.ok(Math.abs(b-(128+x*(x<0?128:127)))<=.5);prev=b;}});
test('radial deadzone and full-range rescaling',()=>{assert.deepEqual(stick(.05,.05,.15),[0,0]);assert.deepEqual(stick(1,0,.15),[1,0]);assert.ok(Math.abs(stick(.575,0,.15)[0]-.5)<1e-12);assert.throws(()=>stick(1,0,1));});
test('diagonal normalization and invalid axes',()=>{const [x,y]=stick(1,1,0);assert.ok(Math.abs(Math.hypot(x,y)-1)<1e-12);assert.deepEqual(stick(NaN,Infinity),[0,0]);});
test('keyboard digital and analog independent',()=>{const s=keyboardState(['KeyW','ArrowRight','Space']);assert.equal(s.ly,-1);assert.equal(s.lx,0);assert.equal(s.mask,BUTTONS.right|BUTTONS.cross);});
test('opposite keys cancel and release returns neutral',()=>{assert.deepEqual(keyboardState(['KeyW','KeyS','KeyA','KeyD']),neutral());assert.deepEqual(keyboardState([]),neutral());});
test('custom mappings validated and immutable',()=>{const bindings=validateBindings({KeyJ:'cross',KeyK:'rx+'});assert.equal(keyboardState(['KeyJ','KeyK'],bindings).rx,1);assert.equal(keyboardState(['Space'],bindings).mask,0);assert.throws(()=>validateBindings({KeyZ:'unknown'}));assert.throws(()=>validateBindings({'bad key':'cross'}));assert.ok(Object.isFrozen(bindings));assert.equal(DEFAULT_KEYS.Space,'cross');});
test('mouse transient motion and triggers',()=>{const s=keyboardState([],DEFAULT_KEYS,{dx:20,dy:-20,mouseButtons:3,sensitivity:.025});assert.equal(s.rx,.5);assert.equal(s.ry,-.5);assert.equal(s.mask,BUTTONS.l2|BUTTONS.r2);assert.equal(s.r2,1);assert.equal(s.l2,1);assert.deepEqual(keyboardState([]),neutral());assert.throws(()=>keyboardState([],DEFAULT_KEYS,{sensitivity:-1}));});
test('standard mapping of all digital buttons',()=>{const expected=['cross','circle','square','triangle','l1','r1','l2','r2','select','start','l3','r3','up','down','left','right'];expected.forEach((n,i)=>assert.equal(gamepadState(mock(undefined,{[i]:1})).mask,BUTTONS[n]));});
test('analog triggers retain values and threshold',()=>{const s=gamepadState(mock(undefined,{6:.14,7:.15}));assert.equal(s.mask,BUTTONS.r2);assert.equal(s.l2,.14);assert.equal(s.r2,.15);assert.throws(()=>gamepadState(mock(),{triggerThreshold:0}));});
test('disconnected and unknown gamepad mappings rejected',()=>{assert.equal(gamepadState(null),null);assert.equal(gamepadState({...mock(),connected:false}),null);assert.equal(gamepadState({...mock(),mapping:''}),null);const p=mock();assert.equal(selectGamepad([null,{...p,mapping:''},p]),p);});
test('standard gamepad axes map left then right',()=>{const s=gamepadState(mock([-1,0,0,1]),{deadzone:0});assert.deepEqual([s.lx,s.ly,s.rx,s.ry],[-1,0,0,1]);});
test('packet byte layout and zeroed reserved tail',()=>{const b=encodePad({...neutral(),mask:0xa55a,lx:-1,ly:1,rx:.5,ry:-.5});assert.equal(b.length,132);assert.deepEqual([...b.slice(0,20)],[0,0,0,8,0,0,0,116,0,90,0,165,0,192,0,64,0,0,0,255]);assert.ok(b.slice(20).every(x=>x===0));assert.throws(()=>encodePad({...neutral(),mask:65536}));});
test('all masks roundtrip into BE packet digital words',()=>{for(let i=0;i<65536;i++){const v=new DataView(encodePad({...neutral(),mask:i}).buffer);assert.equal(v.getUint16(8)|(v.getUint16(10)<<8),i);}});
test('synthetic input probe and diagnostics privacy',()=>{const r=runInputProbe();assert.deepEqual(r,{ok:true,checksOK:10,checksTotal:10,packetBytes:132});const d=createDiagnostics({env:{},now:()=>0});d.finish(d.begin('input'),'pass',{...r,deviceId:'secret',key:'KeyW',mask:1});assert.deepEqual(d.report().history[0].metrics,{checksOK:10,checksTotal:10,packetBytes:132});assert.equal(capabilities({navigator:{getGamepads(){}}}).gamepad,true);});
