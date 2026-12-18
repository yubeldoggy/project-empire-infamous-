import {BUTTONS,DEFAULT_KEYS,validateBindings,keyboardState,gamepadState,selectGamepad,neutral,encodePad,axisByte,runInputProbe} from './input-pad.mjs';
import {beginProbe,finishProbe} from './diagnostics-ui.mjs';
const zone=document.querySelector('#input-zone'),out=document.querySelector('#input-live'),toggle=document.querySelector('#input-toggle');
const keys=new Set();let active=false,dx=0,dy=0,mouseButtons=0,frame=0;
function clear(){keys.clear();dx=dy=mouseButtons=0;}
function show(s,source){const names=Object.keys(BUTTONS).filter(k=>s.mask&BUTTONS[k]);const bytes=encodePad(s);out.textContent=`Fuente: ${source}\nBotones: ${names.join(', ')||'ninguno'}\nStick izquierdo: ${axisByte(s.lx)}, ${axisByte(s.ly)} · derecho: ${axisByte(s.rx)}, ${axisByte(s.ry)}\nGatillos: ${s.l2.toFixed(2)} / ${s.r2.toFixed(2)}\nCabecera BE: ${Array.from(bytes.slice(0,20),n=>n.toString(16).padStart(2,'0')).join(' ')}`;}
function stop(){active=false;cancelAnimationFrame(frame);clear();toggle.textContent='Activar captura';show(neutral(),'inactiva');}
function tick(){if(!active)return;let pad=null;try{pad=selectGamepad(navigator.getGamepads?.());}catch{/* API bloqueada: fallback local */}
  const bindings={...DEFAULT_KEYS};delete bindings.Space;bindings[document.querySelector('#input-cross').value]='cross';
  const k=keyboardState(keys,validateBindings(bindings),{dx,dy,mouseButtons,sensitivity:Number(document.querySelector('#input-sensitivity').value)});dx=dy=0;
  const g=gamepadState(pad,{deadzone:Number(document.querySelector('#input-deadzone').value)});
  show(g??k,g?'mando estándar':'teclado/ratón');frame=requestAnimationFrame(tick);
}
toggle.addEventListener('pointerdown',e=>{if(active)e.preventDefault();});
toggle.addEventListener('click',()=>{if(active){stop();return;}clear();active=true;toggle.textContent='Detener captura';zone.focus();tick();});
zone.addEventListener('keydown',e=>{if(!active)return;if(e.code==='Escape'){e.preventDefault();stop();return;}if(e.code in DEFAULT_KEYS||e.code==='KeyJ'){e.preventDefault();keys.add(e.code);}});
zone.addEventListener('keyup',e=>{if(active&&keys.delete(e.code))e.preventDefault();});
zone.addEventListener('pointermove',e=>{if(active&&e.pointerType==='mouse'){dx+=e.movementX||0;dy+=e.movementY||0;}});
zone.addEventListener('pointerdown',e=>{if(active&&e.pointerType==='mouse'){mouseButtons=e.buttons;zone.focus();}});
window.addEventListener('pointerup',e=>{if(active)mouseButtons=e.buttons;});
zone.addEventListener('pointerleave',()=>{dx=dy=mouseButtons=0;});
zone.addEventListener('contextmenu',e=>{if(active)e.preventDefault();});
zone.addEventListener('blur',stop);window.addEventListener('blur',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
document.querySelector('#input-run').addEventListener('click',()=>{const id=beginProbe('input'),result=document.querySelector('#input-result');try{const r=runInputProbe();result.textContent=`${r.ok?'PASS':'FAIL'} · ${r.checksOK}/${r.checksTotal} comprobaciones · ${r.packetBytes} bytes`;result.dataset.state=r.ok?'pass':'fail';finishProbe(id,r.ok?'pass':'fail',r,r.ok?null:'mismatch');}catch{result.textContent='No completado';result.dataset.state='fail';finishProbe(id,'fail',{},'exception');}});
show(neutral(),'inactiva');
