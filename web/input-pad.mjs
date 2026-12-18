// Independent host-input fixture; cellPad packet subset, not a guest HLE.
export const BUTTONS=Object.freeze(Object.fromEntries(['select','l3','r3','start','up','right','down','left','l2','r2','l1','r1','triangle','circle','cross','square'].map((n,i)=>[n,1<<i])));
export const DEFAULT_KEYS=Object.freeze({KeyW:'ly-',KeyS:'ly+',KeyA:'lx-',KeyD:'lx+',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Space:'cross',KeyE:'circle',KeyF:'square',KeyR:'triangle',KeyQ:'l1',KeyT:'r1',Digit1:'l2',Digit2:'r2',Enter:'start',Backspace:'select',ShiftLeft:'l3',KeyC:'r3'});
const axisActions=['lx-','lx+','ly-','ly+','rx-','rx+','ry-','ry+'];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:0;
export function neutral(){return {mask:0,lx:0,ly:0,rx:0,ry:0,l2:0,r2:0};}
export function validateBindings(bindings=DEFAULT_KEYS){
  const result=Object.create(null);
  for(const [key,action] of Object.entries(bindings)){
    if(!/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(key)||(!own(BUTTONS,action)&&!axisActions.includes(action)))throw new RangeError('Invalid binding');
    result[key]=action;
  }return Object.freeze(result);
}
export function stick(x,y,deadzone=.15){
  if(!Number.isFinite(deadzone)||deadzone<0||deadzone>=1)throw new RangeError('Invalid deadzone');
  x=clamp(finite(x),-1,1);y=clamp(finite(y),-1,1);const magnitude=Math.hypot(x,y);
  if(magnitude<=deadzone)return [0,0];const scale=(Math.min(1,magnitude)-deadzone)/(1-deadzone)/magnitude;
  return [x*scale,y*scale];
}
export function axisByte(x){x=clamp(finite(x),-1,1);return Math.round(128+x*(x<0?128:127));}
export function keyboardState(keys,bindings=DEFAULT_KEYS,{dx=0,dy=0,mouseButtons=0,sensitivity=.025}={}){
  if(!Number.isFinite(sensitivity)||sensitivity<0||sensitivity>1)throw new RangeError('Invalid sensitivity');
  const s=neutral(),active=new Set();for(const k of keys)if(own(bindings,k))active.add(bindings[k]);
  for(const a of active)if(own(BUTTONS,a))s.mask|=BUTTONS[a];
  const axis=n=>Number(active.has(n+'+'))-Number(active.has(n+'-'));
  [s.lx,s.ly]=stick(axis('lx'),axis('ly'),0);
  [s.rx,s.ry]=stick(axis('rx')+finite(dx)*sensitivity,axis('ry')+finite(dy)*sensitivity,0);
  if(mouseButtons&1)s.mask|=BUTTONS.r2;if(mouseButtons&2)s.mask|=BUTTONS.l2;
  s.l2=Number(Boolean(s.mask&BUTTONS.l2));s.r2=Number(Boolean(s.mask&BUTTONS.r2));return s;
}
const STANDARD=['cross','circle','square','triangle','l1','r1','l2','r2','select','start','l3','r3','up','down','left','right'];
export function gamepadState(pad,{deadzone=.15,triggerThreshold=.15}={}){
  if(!pad||pad.connected===false||pad.mapping!=='standard')return null;
  if(!Number.isFinite(triggerThreshold)||triggerThreshold<=0||triggerThreshold>1)throw new RangeError('Invalid trigger threshold');
  const s=neutral();const value=i=>clamp(finite(pad.buttons?.[i]?.value),0,1);
  for(let i=0;i<STANDARD.length;i++)if(i!==6&&i!==7&&(pad.buttons?.[i]?.pressed===true||value(i)>=.5))s.mask|=BUTTONS[STANDARD[i]];
  s.l2=value(6);s.r2=value(7);if(s.l2>=triggerThreshold)s.mask|=BUTTONS.l2;if(s.r2>=triggerThreshold)s.mask|=BUTTONS.r2;
  [s.lx,s.ly]=stick(pad.axes?.[0],pad.axes?.[1],deadzone);[s.rx,s.ry]=stick(pad.axes?.[2],pad.axes?.[3],deadzone);return s;
}
export function selectGamepad(pads){return Array.from(pads??[]).find(p=>p&&p.connected!==false&&p.mapping==='standard')??null;}
// CellPadData subset: s32 len + 64 u16, all BE. Full fresh standard report only.
export function encodePad(s){
  if(!Number.isInteger(s?.mask)||s.mask<0||s.mask>65535)throw new RangeError('Invalid button mask');
  const bytes=new Uint8Array(132),v=new DataView(bytes.buffer);v.setInt32(0,8,false);
  const words=[0,0x74,s.mask&255,(s.mask>>>8)&255,axisByte(s.rx),axisByte(s.ry),axisByte(s.lx),axisByte(s.ly)];
  words.forEach((w,i)=>v.setUint16(4+i*2,w,false));return bytes;
}
export function runInputProbe(){
  const a=keyboardState(new Set(['KeyW','Space'])),b=encodePad(a),v=new DataView(b.buffer);
  const pad=gamepadState({mapping:'standard',connected:true,axes:[0,0,1,-1],buttons:[]},{deadzone:0});
  const checks=[a.mask===BUTTONS.cross,v.getInt32(0)===8,v.getUint16(6)===0x74,v.getUint16(10)===0x40,v.getUint16(18)===0,axisByte(0)===128,axisByte(1)===255,axisByte(-1)===0,pad.rx>0&&pad.ry<0,b.length===132];
  return {ok:checks.every(Boolean),checksOK:checks.filter(Boolean).length,checksTotal:checks.length,packetBytes:b.length};
}
