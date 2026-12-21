import {compileShader} from './shader-ir.mjs';
import {TextureCache} from './texture-cache.mjs';
import { fifoTexture, textureBank } from './texture-memory.mjs';
import { WIDTH, HEIGHT, TEXTURE_RGBA, VERTICES, INDICES, SHADER, rowPitch, unpackRGBA, validatePixels } from './gpu-scene.mjs';

// Offscreen rendering + readback; presentation is optional and separate from validation.
export async function renderProbe(gpu=globalThis.navigator?.gpu, commands=null, bank=null, program=null, cache=null, onSubmit=null){
  const code = program === null ? SHADER : compileShader(program);
  const state = commands instanceof Uint8Array ?
    (await import('./rsx-plan.mjs')).fifoPlan(commands, VERTICES.length / 5, INDICES.length) : null;
  const draws = state ? state.draws : commands === null ? null :
    (await import('./rsx-plan.mjs')).indexedPlan(commands, INDICES.length);
  if (cache && (!state || !bank)) throw Error('cache requires FIFO and memory');
  const texels = cache ? null : state ? fifoTexture(bank ?? textureBank(), state.texture) : TEXTURE_RGBA;
  if(!gpu)throw new Error('WebGPU no disponible');
  const device=cache?.device ?? await requestDevice(gpu);
  const resources=[];
  let scope=false;
  const own=r=>{resources.push(r);return r;};
  const upload=(data,usage)=>{
    const size=Math.ceil(data.byteLength/4)*4;
    const b=own(device.createBuffer({size,usage,mappedAtCreation:true}));
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
    b.unmap();return b;
  };
  try{
    device.pushErrorScope('validation');scope=true;
    const vertex=upload(VERTICES,GPUBufferUsage.VERTEX);
    const index=upload(INDICES,GPUBufferUsage.INDEX);
    const texture=cache ? cache.get(bank.memory,bank.base+state.texture,2,2) :
      own(device.createTexture({size:[2,2,1],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}));
    if (!cache) device.queue.writeTexture({texture},texels,{bytesPerRow:8,rowsPerImage:2},[2,2,1]);
    const sampler=device.createSampler({magFilter:'nearest',minFilter:'nearest'});
    const color=own(device.createTexture({size:[WIDTH,HEIGHT,1],format:'rgba8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}));
    const depth=own(device.createTexture({size:[WIDTH,HEIGHT,1],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT}));
    const shader=device.createShaderModule({code});
    const messages=await shader.getCompilationInfo();
    const errors=messages.messages.filter(m=>m.type==='error');
    if(errors.length)throw new Error(errors.map(m=>m.message).join('\n'));
    const pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex:{module:shader,entryPoint:'vs',buffers:[{arrayStride:20,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x2'}]}]},fragment:{module:shader,entryPoint:'fs',targets:[{format:'rgba8unorm'}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth24plus',depthWriteEnabled:state?.depth ?? true,depthCompare:state?.depth === false ? 'always' : 'less'}});
    const bindGroup=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:texture.createView()},{binding:1,resource:sampler}]});
    const pitch=rowPitch(WIDTH);
    const readback=own(device.createBuffer({size:pitch*HEIGHT,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:color.createView(),clearValue:state?.clear ?? [0,0,0,1],loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
    pass.setPipeline(pipeline);pass.setBindGroup(0,bindGroup);pass.setVertexBuffer(0,vertex);pass.setIndexBuffer(index,'uint16');
    if (draws) {
      for (const {first,count,indexed = true} of draws) {
        if (indexed) pass.drawIndexed(count,1,first);
        else pass.draw(count,1,first);
      }
    } else {
      pass.drawIndexed(3,1,0); // near first
      pass.drawIndexed(6,1,3); // far second; depth must preserve near triangle
    }
    pass.end();
    encoder.copyTextureToBuffer({texture:color},{buffer:readback,bytesPerRow:pitch,rowsPerImage:HEIGHT},[WIDTH,HEIGHT,1]);
    device.queue.submit([encoder.finish()]);
    onSubmit?.();
    const validation=await device.popErrorScope();scope=false;
    if(validation){cache?.close();throw new Error(validation.message);}
    await readback.mapAsync(GPUMapMode.READ);
    const pixels=unpackRGBA(new Uint8Array(readback.getMappedRange()),WIDTH,HEIGHT,pitch);
    readback.unmap();
    return {width:WIDTH,height:HEIGHT,pixels,...validatePixels(pixels)};
  }finally{
    if(scope)await device.popErrorScope().catch(()=>{});
    for(const resource of resources.reverse())resource.destroy();
    if (!cache) device.destroy();
  }
}

async function requestDevice(gpu) {
  const adapter = await gpu?.requestAdapter();
  if (!adapter) throw Error('No hay adaptador WebGPU');
  return adapter.requestDevice();
}

// Serial diagnostic draws only. Never replay an arbitrary application command.
export function probeSession(gpu,bank) {
  let current, closed = false, busy = false, generation = 0;
  function release() {
    const previous = current;
    current = null;
    previous?.cache.close();
    previous?.device.destroy();
  }
  async function acquire() {
    const device = await requestDevice(gpu);
    if (closed) {
      device.destroy();
      throw Error('Sesión cerrada');
    }
    const state = {device,cache:new TextureCache(device,bank.memory,32),generation:++generation};
    state.loss = device.lost.then(info => {
      state.lost = true;
      state.reason = info.reason;
      state.wake?.();
    });
    current = state;
    return state;
  }
  return {
    close() { closed = true; release(); },
    async simulateLoss() {
      if (busy || !current) throw Error('Se necesita un dispositivo inactivo');
      const state = current;
      state.device.destroy();
      await state.loss;
    },
    async draw(commands,onSubmit,render = renderProbe) {
      if (closed || busy) throw Error('Sesión cerrada u ocupada');
      busy = true;
      try {
        for (let attempt=0; attempt<2; attempt++) {
          const state = current ?? await acquire();
          try {
            if (!state.lost) {
              const interrupted = new Promise(resolve => { state.wake = resolve; });
              const image = await Promise.race([
                render(gpu,commands,bank,null,state.cache,onSubmit), interrupted
              ]);
              if (!closed && !state.lost)
                return {image,generation:state.generation,uploads:state.cache.stats.uploads,
                  textureBytes:state.cache.stats.residentBytes};
            }
          } catch (error) {
            if (!state.lost) { release(); throw error; }
          } finally { state.wake = null; }
          release();
          if (closed) throw Error('Sesión cerrada');
          if (attempt) throw Error('Pérdida repetida de WebGPU: '+state.reason);
        }
      } finally { busy = false; }
    }
  };
}

// Draws share a device only for the lifetime of this comparison.
export async function cachedSequence(bank, commands, gpu=globalThis.navigator?.gpu) {
  const device = await requestDevice(gpu);
  const cache = new TextureCache(device,bank.memory,32);
  const draw = () => renderProbe(gpu,commands,bank,null,cache);
  const equal = (a,b) => a.pixels.every((v,i)=>v===b.pixels[i]);
  try {
    const fifo = await draw();
    if (!equal(fifo,await draw())) throw Error('La textura reutilizada cambió');
    // Write to the adjacent tile, on the same page as the end of tile zero.
    bank.memory.write32(bank.base+16,0xff123456);
    if (!equal(fifo,await draw()) || cache.stats.hits !== 2)
      throw Error('Una escritura vecina invalidó la textura');
    bank.memory.write32(bank.base+16,0xffff0000);
    bank.memory.write32(bank.base+12,0xff00ffff);
    const changed = await draw();
    if (equal(fifo,changed) || !equal(changed,await draw()) || cache.stats.uploads !== 2)
      throw Error('No se actualizó correctamente la textura');
    return {fifo,changed,stats:cache.stats};
  } finally {
    cache.close();
    device.destroy();
  }
}
export function presentProbe(canvas,result,onWrite=null){
  canvas.width=result.width;canvas.height=result.height;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('No hay contexto 2D para visualizar la lectura');
  ctx.putImageData(new ImageData(result.pixels,result.width,result.height),0,0);
  onWrite?.();
}
