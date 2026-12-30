export function restore(text){
  const v=JSON.parse(text);
  if(v?.version!==1||!Number.isInteger(v.angle)||Math.abs(v.angle)>180||
    typeof v.shadows!=='boolean'||!['puerto','noche'].includes(v.texture))
    throw Error('Guardado no válido');
  return {version:1,angle:v.angle,shadows:v.shadows,texture:v.texture};
}

export function controls(keys,pad){
  const axis=pad?.axes?.[0]??0;
  const held=i=>Boolean(pad?.buttons?.[i]?.pressed);
  const key=Number(keys.has('ArrowRight')||keys.has('KeyD')||held(15))-
    Number(keys.has('ArrowLeft')||keys.has('KeyA')||held(14));
  return {turn:key||(Math.abs(axis)>0.18?Math.max(-1,Math.min(1,axis)):0),
    shadow:held(0),pause:held(9)};
}

// Three independent effect buses, panned to stereo. No audio before activation.
export function mixer(context){
  const master=context.createGain();
  master.gain.value=0.08;
  master.connect(context.destination);
  const buses=[-0.75,0,0.75].map(pan=>{
    const bus=context.createStereoPanner();
    bus.pan.value=pan;
    bus.connect(master);
    return bus;
  });
  return (channel)=>{
    const osc=context.createOscillator(),env=context.createGain(),t=context.currentTime;
    osc.frequency.value=[280,510,740][channel];
    osc.frequency.exponentialRampToValueAtTime(110,t+0.09);
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(1,t+0.006);
    env.gain.exponentialRampToValueAtTime(0.0001,t+0.095);
    osc.connect(env).connect(buses[channel]);
    osc.onended=()=>{osc.disconnect();env.disconnect();};
    osc.start(t);
    osc.stop(t+0.1);
  };
}

export function startSession({slider,toggle,render,texture,bytes}){
  const el=id=>document.getElementById(id);
  const notice=el('notice'),pause=el('pause'),skin=el('skin'),stats=el('stats');
  const keys=new Set();
  let paused=false,closed=false,audio,play,prev={},angle=+slider.value;
  let last=performance.now(),start=last,frames=0,total=0,elapsed=0,delay=0;
  const slot=()=>'empire.district.v1.'+el('slot').value;
  const sound=i=>{if(audio?.state==='running')play(i);};
  const state=()=>({version:1,angle:+slider.value,shadows:toggle.checked,texture:skin.value});
  function apply(s){
    angle=s.angle;slider.value=angle;toggle.checked=s.shadows;skin.value=s.texture;
    texture(s.texture);render();
  }
  function setPause(value){
    paused=value;keys.clear();
    for(const control of [slider,toggle,skin])control.disabled=value;
    pause.textContent=value?'Reanudar':'Pausar';
    notice.textContent=value?'Sesión en pausa':'Sesión activa';
    if(value)stats.textContent='En pausa';
    last=start=performance.now();frames=total=0;
  }
  pause.onclick=()=>setPause(!paused);
  el('restart').onclick=()=>{
    elapsed=0;setPause(false);apply({angle:28,shadows:true,texture:'puerto'});
  };
  el('save').onclick=()=>{
    try{localStorage.setItem(slot(),JSON.stringify(state()));notice.textContent='Guardado local · '+el('slot').value;sound(2);}
    catch{notice.textContent='No se pudo guardar en este navegador';}
  };
  el('load').onclick=()=>{
    try{
      const text=localStorage.getItem(slot());
      if(!text){notice.textContent='Ranura vacía';return;}
      const s=restore(text);setPause(false);apply(s);notice.textContent='Sesión recuperada';sound(0);
    }catch{notice.textContent='No se pudo leer el guardado';}
  };
  el('sound').onclick=async()=>{
    try{
      if(!audio){audio=new AudioContext();play=mixer(audio);}
      if(el('sound').getAttribute('aria-pressed')==='true')await audio.suspend();
      else {await audio.resume();sound(1);}
      el('sound').setAttribute('aria-pressed',String(audio.state==='running'));
      el('sound').textContent=audio.state==='running'?'Silenciar':'Activar sonido';
    }catch{notice.textContent='Audio no disponible';}
  };
  skin.onchange=()=>{texture(skin.value);sound(2);render();};
  slider.oninput=()=>{angle=+slider.value;render();};
  toggle.onchange=()=>{sound(1);render();};
  addEventListener('keydown',e=>{
    if(closed||e.altKey||e.metaKey||e.ctrlKey||e.target.matches('input,select,textarea'))return;
    if(e.code==='KeyP'&&!e.repeat)setPause(!paused);
    if(paused)return;
    if(e.code==='KeyS'&&!e.repeat)toggle.click();
    if(['KeyA','KeyD','ArrowLeft','ArrowRight'].includes(e.code)){keys.add(e.code);e.preventDefault();}
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',()=>keys.clear());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPause(true);});
  function tick(now){
    if(closed)return;
    const dt=Math.max(0,now-last);last=now;
    let pad;
    try{pad=Array.from(navigator.getGamepads?.()??[]).find(p=>p?.connected);}catch{}
    const input=controls(keys,pad);
    if(input.pause&&!prev.pause)setPause(!paused);
    if(!paused){
      if(input.shadow&&!prev.shadow)toggle.click();
      if(input.turn){
        angle=Math.max(-180,Math.min(180,angle+input.turn*Math.min(50,dt)*0.09));
        if(+slider.value!==Math.round(angle)){slider.value=Math.round(angle);render();}
        if(now>delay){sound(input.turn<0?0:2);delay=now+250;}
      }
      elapsed+=dt;
      if(now-start>=500){
        stats.textContent=Math.floor(elapsed/1000)+' s · '+(frames*1000/(now-start)).toFixed(1)+
          ' cuadros/s · '+(frames?(total/frames).toFixed(1)+' ms por cuadro':'en reposo')+
          ' · '+Math.ceil(bytes/1024)+' KiB de mallas y textura · '+(pad?'mando':'teclado');
        frames=total=0;start=now;
      }
    }
    prev=input;
    requestAnimationFrame(tick);
  }
  el('session').disabled=false;
  requestAnimationFrame(tick);
  return {frame(ms){frames++;total+=ms;},close(){closed=true;keys.clear();audio?.close();}};
}
