import {model,multiply,orbit,perspective} from './camera.mjs';

const $=s=>document.querySelector(s);
const canvas=$('canvas'), status=$('#status');
const yaw=$('#yaw'), pitch=$('#pitch'), radius=$('#radius');
const rad=Math.PI/180;
const shader=`
struct ObjectData { transform:mat4x4f, tint:vec4f }
@group(0) @binding(0) var<uniform> camera:mat4x4f;
@group(0) @binding(1) var<storage,read> objects:array<ObjectData>;
@group(0) @binding(2) var windows:texture_2d<f32>;
@group(0) @binding(3) var nearest:sampler;
struct Out {
 @builtin(position) pos:vec4f,
 @location(0) uv:vec2f,
 @location(1) tint:vec4f,
 @location(2) normal:vec3f,
 @location(3) world:vec3f
}
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@builtin(instance_index) id:u32)->Out {
 let obj=objects[id];
 let world=obj.transform*vec4f(p,1);
 let normal=normalize((obj.transform*vec4f(n,0)).xyz);
 let uv=vec2f(select(world.x,world.z,abs(n.x)>0.5),world.y);
 return Out(camera*world,uv,obj.tint,normal,world.xyz);
}
@fragment fn fs(v:Out)->@location(0) vec4f {
 let mask=textureSample(windows,nearest,v.uv*vec2f(0.29,0.19)).r;
 let light=0.44+0.56*max(0.0,dot(v.normal,normalize(vec3f(0.45,0.8,0.3))));
 var color=v.tint.rgb*light;
 if(v.tint.a>0.5 && abs(v.normal.y)<0.1) {
   color=mix(color,select(vec3f(0.33,0.88,1),vec3f(1,0.71,0.38),v.tint.a>1.5),mask);
 }
 if(v.tint.a<0.0){color=v.tint.rgb;}
 if(v.world.y<0.01){color*=0.88;}
 return vec4f(mix(color,vec3f(0.22,0.32,0.53),clamp((1.0/v.pos.w-15.0)*0.017,0.0,0.4)),1);
}`;

function geometry() {
  const vertices=[], objects=[];
  for(let axis=0;axis<3;axis++) for(const side of [-1,1]) {
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      const p=[0,0,0],n=[0,0,0];
      p[axis]=side/2;n[axis]=side;
      p[(axis+1)%3]=u-.5;p[(axis+2)%3]=v-.5;
      vertices.push(...p,...n);
    }
  }
  function box(x,y,z,w,h,d,tint,angle=0) {
    objects.push(...model(x,y+h/2,z,w,h,d,angle),...tint);
  }
  const rim=[.15,.83,.94,-1], amber=[1,.53,.2,-1], stone=[.24,.36,.53,0];
  box(0,-.55,0,11.4,.55,11.4,[.09,.16,.27,0]);
  box(0,-.34,0,11.42,.045,11.42,rim);
  for(let i=-3;i<=3;i++) for(let j=-3;j<=3;j++) {
    const x=i*1.6,z=j*1.6;
    box(x,0,z,1.32,.1,1.32,stone);
    if(i===0 && j===0) continue;
    const seed=(i+4)*37+(j+4)*17;
    const h=.35+(seed*seed%29)/9*(1.3-Math.hypot(i,j)*.19);
    const w=.72+(seed%4)*.1;
    box(x,.1,z,w,h,.92,[.13,.25+(seed%3)*.045,.43,seed%3===0?2:1]);
    box(x,h+.1,z,w+.04,.07,.96,stone);
    box(x,h+.17,z,.38,.14,.37,[.14,.2,.32,0]);
    if(seed%4===0)box(x,h+.09,z,w+.06,.04,.98,amber);
  }
  for(let i=-3;i<3;i++) for(let j=-10;j<=10;j++) {
    box(i*1.6+.8,.01,j*.5,.024,.012,.18,amber);
    box(j*.5,.01,i*1.6+.8,.18,.012,.024,rim);
  }
  for(let i=0;i<4;i++){
    const w=1.15-.17*i;
    box(0,.1+i*1.26,0,w,1.22,w,[.24,.38,.58,1],.25);
    box(0,1.32+i*1.26,0,w+.04,.04,w+.04,rim,.25);
  }
  box(0,5.14,0,.065,.9,.065,stone);
  box(0,6.04,0,.11,.11,.11,amber);
  return [new Float32Array(vertices),new Float32Array(objects)];
}

async function start() {
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error('WebGPU no disponible');
  const device=await adapter.requestDevice();
  const ctx=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'premultiplied'});
  device.pushErrorScope('validation');
  const [vertices,objects]=geometry();
  function buffer(data,usage) {
    const b=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(b,0,data);
    return b;
  }
  const vertex=buffer(vertices,GPUBufferUsage.VERTEX);
  const instances=buffer(objects,GPUBufferUsage.STORAGE);
  const camera=buffer(new Float32Array(16),GPUBufferUsage.UNIFORM);
  const size=[canvas.width,canvas.height];
  const color=device.createTexture({size,format,sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT});
  const depth=device.createTexture({size,sampleCount:4,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
  const tex=device.createTexture({size:[64,64],format:'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const mask=new Uint8Array(4096);
  for(let i=0;i<mask.length;i++){
    const x=i%64,y=Math.floor(i/64);
    if(x%4<2 && y%4<2 && (Math.floor(x/4)*17+Math.floor(y/4)*31)%7<3) mask[i]=255;
  }
  device.queue.writeTexture({texture:tex},mask,{bytesPerRow:64},[64,64]);
  const module=device.createShaderModule({code:shader});
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module,entryPoint:'vs',buffers:[{arrayStride:24,attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'}]}]},
    fragment:{module,entryPoint:'fs',targets:[{format}]},
    multisample:{count:4},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}});
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:camera}},{binding:1,resource:{buffer:instances}},
    {binding:2,resource:tex.createView()},{binding:3,resource:device.createSampler({addressModeU:'repeat',addressModeV:'repeat'})}]});
  const projection=perspective(45*rad,size[0]/size[1],.1,80);
  let angle=34, spinning=false, pending=false, lost=false, last=0;
  function draw(){
    device.queue.writeBuffer(camera,0,multiply(projection,orbit(angle*rad,pitch.valueAsNumber*rad,radius.valueAsNumber)));
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:color.createView(),resolveTarget:ctx.getCurrentTexture().createView(),
      loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}],depthStencilAttachment:{
      view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}});
    pass.setPipeline(pipeline);pass.setVertexBuffer(0,vertex);pass.setBindGroup(0,group);
    pass.draw(36,objects.length/20);pass.end();
    device.queue.submit([encoder.finish()]);
    status.textContent='WebGPU · '+objects.length/20+' objetos · '+Math.round(angle)+'°';
  }
  draw();
  const error=await device.popErrorScope();
  if(error)throw error;
  device.lost.then(()=>{lost=true;status.textContent='Dispositivo perdido. Recarga la página.';});
  function schedule(){
    if(pending||lost)return;
    pending=true;
    requestAnimationFrame(t=>{
      pending=false;
      if(lost)return;
      if(spinning)rotate(Math.min(80,t-last)*.017);
      last=t;draw();
      if(spinning)schedule();
    });
  }
  function rotate(delta){angle=((angle+delta+540)%360)-180;yaw.value=angle;}
  function spin(on){
    spinning=on;last=performance.now();
    $('#spin').setAttribute('aria-pressed',String(on));
    $('#spin').textContent=on?'Pausar giro':'Giro automático';schedule();
  }
  yaw.oninput=()=>{angle=yaw.valueAsNumber;schedule();};
  pitch.oninput=radius.oninput=schedule;
  $('#spin').onclick=()=>spin(!spinning);
  $('#reset').onclick=()=>{angle=34;yaw.value=34;pitch.value=27;radius.value=21;spin(false);};
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);spin(false);};
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    rotate(e.movementX*.3);pitch.valueAsNumber+=e.movementY*.25;schedule();
  };
  canvas.onwheel=e=>{e.preventDefault();radius.valueAsNumber+=Math.sign(e.deltaY);schedule();};
  canvas.onkeydown=e=>{
    const key=e.key;
    if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','+','-','='].includes(key))return;
    e.preventDefault();
    if(key==='ArrowLeft'||key==='ArrowRight') rotate(key==='ArrowLeft'?-5:5);
    else if(key.startsWith('Arrow'))pitch.valueAsNumber+=key==='ArrowUp'?3:-3;
    else radius.valueAsNumber+=key==='-'?1:-1;
    schedule();
  };
}
start().catch(e=>{status.textContent='Error: '+e.message;});
