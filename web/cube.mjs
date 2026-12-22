import {loadProgram} from './ppc-elf.mjs';
import {Dispatcher} from './dispatch.mjs';
import {fifoPlan} from './rsx-plan.mjs';
import {ReadOnlyVFS} from './vfs.mjs';
import {model,multiply,orbit,perspective} from './camera.mjs';
import {keyboardState,gamepadState,selectGamepad,neutral,BUTTONS} from './input-pad.mjs';

function controls(m,ptr,step){
  const keys=new Set(), pause=document.querySelector('#pause'), label=document.querySelector('#pad');
  let dx=0,dy=0,zoom=0,lastMask=0,spin=true,drag=null;
  const initial=[0,0,.95,.43,5.5,0], scale=100000;
  let pose;
  function reset(){
    pose=initial.slice();
    pose.forEach((v,i)=>m.write32(ptr+128+i*4,Math.round(v*scale)));
    dx=dy=zoom=0;
  }
  function toggle(){spin=!spin;pause.textContent=spin?'Pausar giro':'Reanudar giro';}
  reset();
  pause.onclick=toggle;
  document.querySelector('#reset').onclick=reset;
  addEventListener('keydown',ev=>{
    if(ev.altKey||ev.ctrlKey||ev.metaKey)return;
    if(ev.code==='Space' && ev.target instanceof HTMLButtonElement)return;
    if(ev.code.startsWith('Arrow')||ev.code==='Space')ev.preventDefault();
    if(!ev.repeat && ev.code==='Space')toggle();
    if(!ev.repeat && ev.code==='KeyR')reset();
    keys.add(ev.code);
  });
  addEventListener('keyup',ev=>keys.delete(ev.code));
  addEventListener('blur',()=>{keys.clear();drag=null;dx=dy=zoom=0;});
  canvas.onpointerdown=ev=>{
    canvas.setPointerCapture(ev.pointerId);drag=ev;
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onpointermove=ev=>{
    if(!drag||drag.pointerId!==ev.pointerId)return;
    dx+=ev.clientX-drag.clientX;dy+=ev.clientY-drag.clientY;drag=ev;
  };
  canvas.onwheel=ev=>{ev.preventDefault();zoom+=Math.sign(ev.deltaY)*.4;};
  return dt=>{
    let pad=null;
    try{pad=gamepadState(selectGamepad(navigator.getGamepads?.()));}catch{}
    const message=pad?'Mando · Palancas para mover y orbitar · Gatillos para zoom · A pausa · Y reinicia':'Teclado y ratón';
    if(label.textContent!==message)label.textContent=message;
    const g=pad??neutral(),k=keyboardState(keys);
    if(g.mask & ~lastMask & BUTTONS.cross)toggle();
    if(g.mask & ~lastMask & BUTTONS.triangle)reset();
    lastMask=g.mask;
    const arrow=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    const delta=[(k.lx+g.lx)*dt,-(k.ly+g.ly)*dt,
      (g.rx+arrow('ArrowRight','ArrowLeft'))*dt*2-dx*.009,
      (g.ry+arrow('ArrowDown','ArrowUp'))*dt*2+dy*.009,
      (g.l2-g.r2)*dt*3+zoom,spin?dt*.25:0];
    dx=dy=zoom=0;
    const bounds=[[-1,1],[-.7,.7],[-Infinity,Infinity],[-1.4,1.4],[4.2,10],[-Infinity,Infinity]];
    delta.forEach((v,i)=>{
      const [lo,hi]=bounds[i];
      const change=Math.max(lo-pose[i],Math.min(hi-pose[i],v));
      m.write32(ptr+96+i*4,Math.round(change*scale)>>>0);
    });
    step();
    pose=pose.map((_,i)=>(m.read32(ptr+128+i*4)|0)/scale);
    canvas.dataset.pose=pose.join();
    return pose;
  };
}

const canvas=document.querySelector('canvas'), status=document.querySelector('output');
function check(ok,msg){if(!ok)throw Error(msg);}
async function get(name){
  const r=await fetch(name,{cache:'no-store'});
  check(r.ok,'No se pudo cargar '+name);
  return r.arrayBuffer();
}
function fail(err){status.textContent=err.message;status.dataset.state='fail';}

async function start(){
  const adapter=await navigator.gpu?.requestAdapter();
  check(adapter,'WebGPU no disponible');
  const mod=await WebAssembly.compile(await get('cube.wasm'));
  check(WebAssembly.Module.imports(mod).map(i=>i.module+'.'+i.name).sort().join()==='env.read32,env.write32','Importaciones inesperadas');
  const {entry,thread,memory:m,code}=loadProgram(await get('cube.elf'));
  const {exports:e}=await WebAssembly.instantiate(mod,{env:{
    read32:p=>m.read32(Number(p)),
    write32:(p,v)=>m.write32(Number(p),v>>>0)
  }});
  e._initialize?.();
  check(entry===0x80000 && code.address===entry && thread.toc===0x90010 &&
    m.read(entry,code.length).every((v,i)=>v===e.code_byte(i)) && e.code_byte(code.length)===256,'ELF distinto');
  const dispatcher=new Dispatcher(m);
  dispatcher.register(entry,({registers:r})=>e.cube(r[2],r[13],thread.stack));
  const ptr=dispatcher.call(entry,0,thread);
  const coords=Array.from({length:24},(_,i)=>m.read32(ptr+4*i)|0);
  check(coords.every((v,i)=>v===((Math.floor(i/3)&(1<<(i%3)))?1:-1)),'Vértices incorrectos');
  const vertices=new Float32Array(36*6), corners=[];
  const faces=[[4,5,7,6],[1,0,2,3],[0,4,6,2],[5,1,3,7],[6,7,3,2],[0,1,5,4]];
  for(const [face,indices] of faces.entries())for(const i of [0,1,2,0,2,3]){
    vertices.set([Number(i===1||i===2),Number(i<2),face],6*corners.length+3);
    corners.push(3*indices[i]);
  }
  const bank=new ReadOnlyVFS([{path:'panel',blob:new Blob([await get('panel.bin')])}]);
  const texels=await bank.read('panel',0,128*128);
  const device=await adapter.requestDevice(),ctx=canvas.getContext('webgpu');
  let stopped=false;
  device.addEventListener('uncapturederror',ev=>{stopped=true;fail(ev.error);});
  device.lost.then(info=>{if(!stopped){stopped=true;fail(Error(info.message||'Dispositivo perdido'));}});
  const format=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'premultiplied'});
  const texture=device.createTexture({size:[128,128],format:'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture},texels,{bytesPerRow:128},[128,128]);
  const buffer=device.createBuffer({size:vertices.length*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  let previous=m.read32(ptr+168);
  const positions=new Float32Array(24);
  function uploadJob(){
    const id=m.read32(ptr+160);
    check(id===previous+1 && id===m.read32(ptr+164) && id===m.read32(ptr+168),'Señal SPU incorrecta');
    previous=id;
    const x=m.read32(ptr+128)|0,y=m.read32(ptr+132)|0;
    for(let i=0;i<24;i++){
      const value=m.read32(ptr+176+4*i)|0;
      check(value===coords[i]*100000+(i%3===0?x:i%3===1?y:0),'DMA de vértices incorrecto');
      positions[i]=value/100000;
    }
    for(let i=0;i<corners.length;i++){
      const j=corners[i];
      for(let k=0;k<3;k++)vertices[6*i+k]=positions[j+k];
    }
    const plan=fifoPlan(m.read(ptr+272,36),corners.length,0);
    const [draw]=plan.draws;
    check(plan.draws.length===1 && !draw.indexed && draw.first===0 && draw.count===36,'FIFO inesperado');
    device.queue.writeBuffer(buffer,0,vertices);
    return plan;
  }
  const matrix=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const shader=device.createShaderModule({code:`
    @group(0) @binding(0) var<uniform> mvp:mat4x4f;
    @group(0) @binding(1) var panel:texture_2d<f32>;
    @group(0) @binding(2) var smp:sampler;
    struct V { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) tint:vec3f }
    @vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) face:f32)->V{
      var colors=array<vec3f,6>(vec3f(.17,1,.85),vec3f(.93,.39,.64),vec3f(.52,.45,1),
        vec3f(.21,.58,1),vec3f(1,.76,.35),vec3f(.74,.44,1));
      return V(mvp*vec4f(p,1),uv,colors[u32(face)]);
    }
    @fragment fn fs(v:V)->@location(0) vec4f{
      let a=textureSample(panel,smp,v.uv).r;
      let light=0.7+0.4*(1.-v.uv.y);
      return vec4f(vec3f(.02,.05,.1)+v.tint*light*a,1);
    }`});
  const pipe=await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module:shader,entryPoint:'vs',buffers:[{arrayStride:24,attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x2'},
      {shaderLocation:2,offset:20,format:'float32'}]}]},
    fragment:{module:shader,entryPoint:'fs',targets:[{format}]},
    depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}});
  const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:matrix}},{binding:1,resource:texture.createView()},
    {binding:2,resource:device.createSampler({minFilter:'linear',magFilter:'linear'})}]});
  const update=controls(m,ptr,()=>dispatcher.call(entry,0,thread));
  let depth,prev=0,frames=0,since=0;
  function frame(now){
    if(stopped)return;
    const dt=Math.max(0,Math.min(.05,(now-prev)/1000));
    prev=now;
    const scale=Math.min(devicePixelRatio,2);
    const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
    if(!depth||canvas.width!==w||canvas.height!==h){
      canvas.width=w; canvas.height=h;
      depth?.destroy();
      depth=device.createTexture({size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    }
    const [x,,yaw,pitch,radius,angle]=update(dt);
    const plan=uploadJob();
    const view=orbit(yaw,pitch,radius,0);
    // DMA already applied translation. Rotate around the translated center.
    const transform=model(x*(1-Math.cos(angle)),0,x*Math.sin(angle),1,1,1,angle);
    device.queue.writeBuffer(matrix,0,multiply(perspective(.85,w/h,.1,100),multiply(view,transform)));
    const cmd=device.createCommandEncoder();
    const pass=cmd.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),
      loadOp:'clear',storeOp:'store',clearValue:plan.clear}],
      depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}});
    pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.setVertexBuffer(0,buffer);
    for(const draw of plan.draws)pass.draw(draw.count,1,draw.first);
    pass.end();
    device.queue.submit([cmd.finish()]);
    if(!since)since=now;
    frames++;
    if(now-since>=1000){
      status.textContent=Math.round((frames-1)*1000/(now-since))+' FPS';
      document.querySelector('#jobs').textContent=previous.toLocaleString('es')+' trabajos SPU';
      status.dataset.state='pass';
      frames=1;since=now;
    }
    requestAnimationFrame(tick);
  }
  function tick(now){
    try{frame(now);}catch(err){stopped=true;fail(err);}
  }
  addEventListener('pagehide',()=>{stopped=true;device.destroy();m.releaseAll();},{once:true});
  requestAnimationFrame(tick);
}
start().catch(fail);
