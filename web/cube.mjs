import {loadProgram} from './ppc-elf.mjs';
import {Dispatcher} from './dispatch.mjs';
import {ReadOnlyVFS} from './vfs.mjs';
import {model,multiply,orbit,perspective} from './camera.mjs';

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
  check(WebAssembly.Module.imports(mod).map(i=>i.module+'.'+i.name).join()==='env.write32','Importaciones inesperadas');
  const {entry,thread,memory:m,code}=loadProgram(await get('cube.elf'));
  const {exports:e}=await WebAssembly.instantiate(mod,{env:{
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
  const vertices=[];
  const faces=[[4,5,7,6],[1,0,2,3],[0,4,6,2],[5,1,3,7],[6,7,3,2],[0,1,5,4]];
  for(const [face,indices] of faces.entries())for(const i of [0,1,2,0,2,3]){
    const j=3*indices[i];
    vertices.push(...coords.slice(j,j+3),Number(i===1||i===2),Number(i<2),face);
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
  device.queue.writeBuffer(buffer,0,new Float32Array(vertices));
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
  let depth,prev=0,frames=0,since=0,angle=0;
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
    angle+=dt*.25;
    const view=orbit(.7,.43,5.5,0);
    const transform=model(0,0,0,1,1,1,angle);
    device.queue.writeBuffer(matrix,0,multiply(perspective(.85,w/h,.1,100),multiply(view,transform)));
    const cmd=device.createCommandEncoder();
    const pass=cmd.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),
      loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}],
      depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}});
    pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.setVertexBuffer(0,buffer);pass.draw(36);pass.end();
    device.queue.submit([cmd.finish()]);
    if(!since)since=now;
    frames++;
    if(now-since>=1000){
      status.textContent=Math.round((frames-1)*1000/(now-since))+' FPS';
      status.dataset.state='pass';
      frames=1;since=now;
    }
    requestAnimationFrame(frame);
  }
  addEventListener('pagehide',()=>{stopped=true;device.destroy();m.releaseAll();},{once:true});
  requestAnimationFrame(frame);
}
start().catch(fail);
