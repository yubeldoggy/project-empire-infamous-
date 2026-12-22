// Strict NV40 subset for original diagnostic programs. No raw WGSL operands.
const requireField=(ok,msg)=>{if(!ok)throw Error(msg);};
function swizzle(bits,reverse){
  return [0,1,2,3].map(i=>'xyzw'[(bits>>>(2*(reverse?3-i:i)))&3]).join('');
}
function view(bytes){
  requireField(bytes instanceof Uint8Array && bytes.length%16===0,'Instrucción incompleta');
  return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
}

export function translateRSX(vertex,fragment){
  const vp=view(vertex),fp=view(fragment);
  requireField(vertex.length>=16 && vertex.length<=48 && fragment.length===16,'Longitud no admitida');
  const outputs=new Map();
  for(let p=0;p<vertex.length;p+=16){
    // SET_TRANSFORM_PROGRAM delivers little-endian words. Unused sources
    // must be identity temp 0 and the scalar unit must be idle.
    const [a,b,c,d]=[0,4,8,12].map(i=>vp.getUint32(p+i,true));
    const input=(b>>>8)&15, dst=(d>>>2)&31;
    const src=((b&255)<<9)|(c>>>23);
    requireField(a===0x401f8000 && (b>>>12)===0x400 && (src&0x100ff)===2 &&
      (c&0x7fffff)===0x6c043 && (d&0xffffff82)===0x6021ff80,'MOV de vértice no admitido');
    requireField((d&1)===Number(p+16===vertex.length),'Fin de vértice inválido');
    requireField([0,3,8].includes(input) && [0,1,7].includes(dst) && !outputs.has(dst),'Registro inválido');
    outputs.set(dst,'v'+input+'.'+swizzle(src>>>8,true));
  }
  // Fragment words are big-endian with swapped halfwords.
  const [op,src,b,c]=[0,4,8,12].map(i=>(fp.getUint16(i+2)*65536)+fp.getUint16(i));
  requireField((src&0xfffe01ff)===0x1c9c0001 && !b && !c,'Fuente o condición no admitida');
  const tex=op===0x17009e01;
  requireField(tex || op===0x01003e01,'Operación de fragmento no admitida');
  requireField(outputs.has(0) && outputs.has(tex?7:1),'Salida de vértice ausente');
  const source='v.'+(tex?'uv':'color')+'.'+swizzle(src>>>9,false);
  return [
    'struct V { @builtin(position) p:vec4f, @location(0) color:vec4f, @location(1) uv:vec4f }',
    '@vertex fn vs(@location(0) v0:vec4f,@location(3) v3:vec4f,@location(8) v8:vec4f)->V {',
    'return V('+[outputs.get(0),outputs.get(1)??'vec4f(0)',outputs.get(7)??'vec4f(0)'].join(',')+'); }',
    tex?'@group(0) @binding(0) var image0:texture_2d<f32>; @group(0) @binding(1) var smp:sampler;':'',
    '@fragment fn fs(v:V)->@location(0) vec4f { return '+
      (tex?'textureSample(image0,smp,('+source+').xy)':source)+'; }'
  ].join('\n');
}
