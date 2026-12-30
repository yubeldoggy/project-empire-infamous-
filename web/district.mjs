import {material,district,submit,decodeBC1,atlas,W,H} from './phase4.mjs';
import {perspective,multiply,orbit} from './camera.mjs';

const canvas=document.querySelector('canvas'),status=document.querySelector('output');
const slider=document.querySelector('input[type=range]'), toggle=document.querySelector('input[type=checkbox]');
const ctx=canvas.getContext('2d');
function fail(error){
  status.dataset.state='fail';
  status.textContent=error.message;
  slider.disabled=toggle.disabled=true;
}
async function start(){
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error('WebGPU no disponible');
  const device=await adapter.requestDevice(),q=device.queue;
  device.onuncapturederror=e=>fail(e.error);
  device.lost.then(()=>fail(Error('Se perdió el dispositivo gráfico')));
  const module=device.createShaderModule({code:material()});
  const layout={arrayStride:48,attributes:['float32x3','float32x2','float32x3','float32x4']
    .map((format,shaderLocation)=>({format,shaderLocation,offset:[0,12,20,32][shaderLocation]}))};
  const format='rgba8unorm',size=[W,H];
  const color=device.createTexture({size,format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
  const depth=device.createTexture({size,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
  const image=device.createTexture({size:[8,4],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  q.writeTexture({texture:image},decodeBC1(atlas,8,4),{bytesPerRow:32},[8,4]);
  const uniform=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const read=device.createBuffer({size:W*H*4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  function upload(data,usage){
    const b=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
    q.writeBuffer(b,0,data);
    return b;
  }
  const scenes=[false,true].map(shadows=>{
    const mesh=district(shadows);
    return {plan:submit(mesh),v:upload(mesh.vertices,GPUBufferUsage.VERTEX),
      i:upload(mesh.indices,GPUBufferUsage.INDEX)};
  });
  const {depthWrite,depth:test}=scenes[0].plan;
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module,entryPoint:'vs',buffers:[layout]},
    fragment:{module,entryPoint:'fs',targets:[{format}]},
    depthStencil:{format:'depth24plus',depthWriteEnabled:depthWrite,depthCompare:test?'less':'always'}});
  const resources=[image.createView(),device.createSampler(),{buffer:uniform}];
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:resources.map((resource,binding)=>({resource,binding}))});
  async function draw(shadows,angle){
    const {plan,v,i}=scenes[Number(shadows)];
    const matrix=multiply(perspective(0.72,W/H,0.1,60),orbit(angle,0.62,15,0.85));
    q.writeBuffer(uniform,0,matrix);
    const enc=device.createCommandEncoder();
    const pass=enc.beginRenderPass({colorAttachments:[{view:color.createView(),clearValue:plan.clear,
      loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depth.createView(),
      depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);
    pass.setScissorRect(...plan.scissor);
    pass.setVertexBuffer(0,v);pass.setIndexBuffer(i,'uint16');
    for(const draw of plan.draws)pass.drawIndexed(draw.count,1,draw.first);
    pass.end();
    enc.copyTextureToBuffer({texture:color},{buffer:read,bytesPerRow:W*4},size);
    q.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const pixels=new Uint8ClampedArray(read.getMappedRange()).slice();
    read.unmap();
    return pixels;
  }
  const angle=()=>Number(slider.value)*Math.PI/180;
  const off=await draw(false,angle()), on=await draw(true,angle());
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
  const paint=pixels=>ctx.putImageData(new ImageData(pixels,W,H),0,0);
  paint(on);
  status.textContent='Verificado · '+visible+' píxeles de escena · '+shadow+' oscurecidos por las sombras';
  status.dataset.state='pass';
  slider.disabled=toggle.disabled=false;
  let busy=false,again=false;
  async function update(){
    if(busy){again=true;return;}
    busy=true;
    try{
      do{
        again=false;
        const scene=scenes[Number(toggle.checked)];
        const pixels=await draw(toggle.checked,angle());
        paint(pixels);
        status.textContent='Cámara '+slider.value+'° · '+scene.plan.draws.length+' lotes · sombras '+
          (toggle.checked?'activadas':'desactivadas');
      }while(again);
    }catch(e){fail(e);}finally{busy=false;}
  }
  slider.oninput=toggle.onchange=update;
}
start().catch(fail);
