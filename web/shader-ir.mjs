// A bounded, typed instruction list. Operands refer only to earlier registers.
export function compileShader(program,{spatial=false}={}) {
  if (!Array.isArray(program) || !program.length || program.length > 64)
    throw Error('invalid instruction count');
  const types = [], lines = [];
  for (const ins of program) {
    if (!Array.isArray(ins)) throw Error('invalid instruction');
    const [op,...args] = ins;
    const ref = (i, type) => {
      const n = args[i];
      if (!Number.isInteger(n) || n < 0 || n >= types.length || (type && types[n] !== type))
        throw Error('invalid register or type');
      return 'r' + n;
    };
    const emit = (arity,type,code) => {
      if (arity !== args.length) throw Error('invalid arity');
      lines.push('  let r'+types.length+' = '+code+';');
      types.push(type);
    };
    switch (op) {
      case 'normal': case 'tint':
        if(!spatial)throw Error('missing spatial inputs');
        emit(0,op==='normal'?3:4,'input.'+op);break;
      case 'unit3':emit(1,3,'normalize('+ref(0,3)+')');break;
      case 'mix': {
        const a=ref(0), b=ref(1,types[args[0]]);
        emit(3,types[args[0]],'mix('+a+', '+b+', '+ref(2,1)+')');break;
      }
      case 'uv': emit(0,2,'input.uv'); break;
      case 'const': {
        if (!args.length || args.length > 4 || args.some(x=>!Number.isFinite(x) || Math.abs(x)>65536))
          throw Error('invalid constant');
        const values = args.map(x=>'f32('+String(x)+')').join(', ');
        emit(args.length,args.length,args.length===1 ? values : 'vec'+args.length+'f('+values+')');
        break;
      }
      case 'add':
      case 'mul': {
        const a = ref(0), b = ref(1);
        const x = types[args[0]], y = types[args[1]];
        if (x !== y && !(op === 'mul' && (x === 1 || y === 1))) throw Error('shape mismatch');
        emit(2,Math.max(x,y),a+(op==='add'?' + ':' * ')+b);
        break;
      }
      case 'dot3': emit(2,1,'dot('+ref(0,3)+', '+ref(1,3)+')'); break;
      case 'sat': emit(1,1,'clamp('+ref(0,1)+', 0.0, 1.0)'); break;
      case 'sample': emit(1,4,'textureSample(tex, samp, '+ref(0,2)+')'); break;
      case 'light': {
        const color = ref(0,4);
        emit(2,4,'vec4f('+color+'.rgb * '+ref(1,1)+', '+color+'.a)');
        break;
      }
      default: throw Error('unsupported opcode');
    }
  }
  if (types.at(-1)!==4) throw Error('expected RGBA output');
  const vertex=spatial?`struct VertexOut {
  @builtin(position) position:vec4f, @location(0) uv:vec2f,
  @location(1) normal:vec3f, @location(2) tint:vec4f
}
@group(0) @binding(2) var<uniform> transform:mat4x4f;
@vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,
  @location(2) normal:vec3f,@location(3) tint:vec4f)->VertexOut {
  return VertexOut(transform*vec4f(p,1),uv,normal,tint);
}`:`struct VertexOut { @builtin(position) position: vec4f, @location(0) uv: vec2f, }
@vertex fn vs(@location(0) position: vec3f, @location(1) uv: vec2f) -> VertexOut {
  return VertexOut(vec4f(position, 1.0), uv);
}`;
  return `${vertex}
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(input: VertexOut) -> @location(0) vec4f {
${lines.join('\n')}
  return r${types.length-1};
}`;
}

export const passthrough = [['uv'],['sample',0]];
// Flip U, then Lambert diffuse plus ambient, with fixed unit normal and light.
export const lit = [
  ['uv'], ['const',-1,1], ['mul',0,1], ['const',1,0], ['add',2,3], ['sample',4],
  ['const',0,0,1], ['const',0,0.8,0.6], ['dot3',6,7], ['sat',8],
  ['const',0.5], ['mul',9,10], ['const',0.1], ['add',11,12], ['sat',13], ['light',5,14],
];

// Independent oracle for this particular four-color texture and black background.
export function verifyLighting(reference, actual) {
  if (!reference.length || reference.length !== actual.length || reference.length % 4)
    throw Error('invalid pixel buffers');
  const colors = new Map([
    ['0,0,0',[0,0,0]], ['255,0,0',[0,102,0]], ['0,255,0',[102,0,0]],
    ['0,0,255',[102,102,0]], ['255,255,0',[0,0,102]],
  ]);
  let mismatches = 0;
  for (let i=0;i<reference.length;i+=4) {
    const expected = colors.get(reference.subarray(i,i+3).join(','));
    if (!expected || expected.some((x,j)=>actual[i+j]!==x) || actual[i+3]!==255) mismatches++;
  }
  return {pixels:reference.length/4, mismatches};
}
