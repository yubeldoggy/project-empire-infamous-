// Original, deterministic WebGPU fixture. No game assets or RSX commands.
export const WIDTH=80, HEIGHT=64;
export const TEXTURE_RGBA=new Uint8Array([
  255,0,0,255, 0,255,0,255,
  0,0,255,255, 255,255,0,255,
]);
// x,y,z,u,v. Near triangle first; far textured quad second.
export const VERTICES=new Float32Array([
  -.35,-.4,.2,.25,.25, .35,-.4,.2,.25,.25, 0,.4,.2,.25,.25,
  -.75,.75,.8,0,0, -.75,-.75,.8,0,1, .75,.75,.8,1,0, .75,-.75,.8,1,1,
]);
export const INDICES=new Uint16Array([0,1,2,3,4,5,5,4,6]);
export const SHADER=`
struct VertexOut { @builtin(position) position: vec4f, @location(0) uv: vec2f, }
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f) -> VertexOut {
  var out: VertexOut; out.position=vec4f(p,1.0); out.uv=uv; return out;
}
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(vout: VertexOut) -> @location(0) vec4f { return textureSample(tex,samp,vout.uv); }
`;
export const SAMPLES=Object.freeze([
  {name:'clear',x:0,y:0,rgba:[0,0,0,255]},
  {name:'red',x:20,y:16,rgba:[255,0,0,255]},
  {name:'green',x:60,y:16,rgba:[0,255,0,255]},
  {name:'blue',x:20,y:48,rgba:[0,0,255,255]},
  {name:'yellow',x:60,y:48,rgba:[255,255,0,255]},
  {name:'depth (near red over far yellow)',x:40,y:36,rgba:[255,0,0,255]},
  {name:'outside triangle (far yellow)',x:51,y:36,rgba:[255,255,0,255]},
].map(s=>Object.freeze({...s,rgba:Object.freeze(s.rgba)})));
export function rowPitch(width){
  if(!Number.isSafeInteger(width)||width<1||width>8192)throw new RangeError('Invalid fixture width');
  return Math.ceil(width*4/256)*256;
}
export function unpackRGBA(source,width,height,pitch){
  if(!(source instanceof Uint8Array)||!Number.isSafeInteger(height)||height<1||height>8192||pitch!==rowPitch(width)||source.length<pitch*height)throw new RangeError('Invalid readback layout');
  const out=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)out.set(source.subarray(y*pitch,y*pitch+width*4),y*width*4);
  return out;
}
export function validatePixels(pixels){
  if(!(pixels instanceof Uint8ClampedArray)||pixels.length!==WIDTH*HEIGHT*4)throw new RangeError('Invalid fixture pixel array');
  const samples=SAMPLES.map(({name,x,y,rgba})=>{
    const actual=Array.from(pixels.subarray((y*WIDTH+x)*4,(y*WIDTH+x)*4+4));
    return {name,x,y,expected:[...rgba],actual,ok:actual.every((v,i)=>v===rgba[i])};
  });
  return {ok:samples.every(s=>s.ok),samples};
}
