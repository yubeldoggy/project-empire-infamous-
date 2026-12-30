import {material,decodeBC1,atlas,W,H} from './phase4.mjs';
import {perspective,multiply,orbit} from './camera.mjs';
import {startSession} from './district-session.mjs';

const canvas=document.querySelector('canvas'),status=document.querySelector('output');
const slider=document.querySelector('input[type=range]'), toggle=document.querySelector('input[type=checkbox]');
import {pipelineFor,loadMeshes} from './scene-loader.mjs';
const ctx=canvas.getContext('webgpu');
function fail(error){
  status.dataset.state='fail';
  status.textContent=error.message;
  slider.disabled=toggle.disabled=true;
}
async function start(){
  const scenes=[];
  const [device]=await Promise.all([
    navigator.gpu?.requestAdapter().then(adapter=>adapter?.requestDevice()),
    loadMeshes([false,true],(shadows,mesh)=>{scenes[Number(shadows)]=mesh;},
      navigator.hardwareConcurrency>2?2:1)
  ]);
  if(!device)throw Error('WebGPU no disponible');
  const q=device.queue;
  device.onuncapturederror=e=>fail(e.error);
  device.lost.then(()=>fail(Error('Se perdió el dispositivo gráfico')));
  const module=device.createShaderModule({code:material()});
  const layout={arrayStride:48,attributes:['float32x3','float32x2','float32x3','float32x4']
    .map((format,shaderLocation)=>({format,shaderLocation,offset:[0,12,20,32][shaderLocation]}))};
  const format='rgba8unorm',size=[W,H];
  ctx.configure({device,format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
  const depth=device.createTexture({size,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
  const image=device.createTexture({size:[8,4],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const textures=new Map();
  function texture(name){
    if(!textures.has(name)){
      const compressed=atlas.slice();
      if(name==='noche')compressed.set([0xff,0x85,0x45,0x08,0x55,0x44,0x55,0x44],8);
      textures.set(name,decodeBC1(compressed,8,4));
    }
    q.writeTexture({texture:image},textures.get(name),{bytesPerRow:32},[8,4]);
  }
  texture('puerto');
  const uniform=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const read=device.createBuffer({size:W*H*4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  function upload(data,usage){
    const b=device.createBuffer({size:Math.ceil(data.byteLength/4)*4,usage,mappedAtCreation:true});
    new data.constructor(b.getMappedRange(),0,data.length).set(data);
    b.unmap();
    return b;
  }
  for(const scene of scenes){
    scene.v=upload(scene.vertices,GPUBufferUsage.VERTEX);
    scene.i=upload(scene.indices,GPUBufferUsage.INDEX);
    delete scene.vertices;
    delete scene.indices;
  }
  const resources=[image.createView(),device.createSampler(),{buffer:uniform}];
  await Promise.all(scenes.map(async scene=>{
    const {depthWrite,depth,compare,writeMask}=scene.plan;
    const depthCompare=depth?compare:'always';
    scene.pipeline=await pipelineFor(device,JSON.stringify([format,depthWrite,depthCompare,writeMask]),
      ()=>device.createRenderPipelineAsync({layout:'auto',
        vertex:{module,entryPoint:'vs',buffers:[layout]},
        fragment:{module,entryPoint:'fs',targets:[{format,writeMask}]},
        depthStencil:{format:'depth24plus',depthWriteEnabled:depthWrite,depthCompare}}));
    scene.group=device.createBindGroup({layout:scene.pipeline.getBindGroupLayout(0),
      entries:resources.map((resource,binding)=>({resource,binding}))});
  }));
  async function draw(shadows,angle,verify=false,limit=Infinity){
    const color=ctx.getCurrentTexture();
    const {plan,v,i,pipeline,group}=scenes[Number(shadows)];
    const matrix=multiply(perspective(0.72,W/H,0.1,60),orbit(angle,0.62,15,0.85));
    q.writeBuffer(uniform,0,matrix);
    const enc=device.createCommandEncoder();
    const pass=enc.beginRenderPass({colorAttachments:[{view:color.createView(),clearValue:plan.clear,
      loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depth.createView(),
      depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);
    pass.setScissorRect(...plan.scissor);
    pass.setVertexBuffer(0,v);pass.setIndexBuffer(i,'uint16');
    for(const draw of plan.draws){
      if(draw.first>=limit)break;
      pass.drawIndexed(Math.min(draw.count,limit-draw.first),1,draw.first);
    }
    pass.end();
    if(verify)enc.copyTextureToBuffer({texture:color},{buffer:read,bytesPerRow:W*4},size);
    q.submit([enc.finish()]);
    // The queue orders progressive draws. Only interactive frames need a fence.
    if(limit!==Infinity)return;
    if(!verify)return q.onSubmittedWorkDone();
    await read.mapAsync(GPUMapMode.READ);
    const pixels=new Uint8ClampedArray(read.getMappedRange()).slice();
    read.unmap();
    return pixels;
  }
  const angle=()=>Number(slider.value)*Math.PI/180;
  for(const count of [0,2,4,6]){
    status.textContent='Edificios cargados · '+count+' / 8';
    await draw(false,angle(),false,scenes[0].stages[count]);
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  const off=await draw(false,angle(),true);
  const on=await draw(true,angle(),true);
  read.destroy();
  let shadow=0,visible=0,lit=0;
  for(let i=0;i<W*H;i++){
    const p=i*4,x=i%W,y=Math.floor(i/W);
    const bg=on[p]===9&&on[p+1]===21&&on[p+2]===34;
    if(on[p+3]!==255 || (!bg&&(x<16||y<16||x>=W-16||y>=H-16)))throw Error('Recorte incorrecto');
    if(!bg)visible++;
    if(on[p+1]>175)lit++;
    if(off[p+1]-on[p+1]>20)shadow++;
  }
  if(visible<20000||shadow<300||lit<500)throw Error('Imagen incompleta: '+[visible,shadow,lit].join(' / '));

  status.textContent='Verificado · '+visible+' píxeles de escena · '+shadow+' oscurecidos por las sombras';
  status.dataset.state='pass';
  slider.disabled=toggle.disabled=document.querySelector('#skin').disabled=false;
  let busy=false,again=false;
  async function update(){
    if(busy){again=true;return;}
    busy=true;
    try{
      do{
        again=false;
        const scene=scenes[Number(toggle.checked)];
        const t=performance.now();
        await draw(toggle.checked,angle());
        session.frame(performance.now()-t);
        status.textContent='Cámara '+slider.value+'° · '+scene.plan.draws.length+' lotes · sombras '+
          (toggle.checked?'activadas':'desactivadas');
      }while(again);
    }catch(e){fail(e);}finally{busy=false;}
  }
  const session=startSession({slider,toggle,render:update,texture,
    bytes:scenes.reduce((n,s)=>n+s.v.size+s.i.size,8*4*4)});
  addEventListener('pagehide',e=>{
    if(!e.persisted){session.close();textures.clear();device.destroy();}
  });
}
start().catch(fail);
