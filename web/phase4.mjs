import {PAGE,VirtualMemory} from './virtual-memory.mjs';
import {fifoPlan} from './rsx-plan.mjs';
import {compileShader} from './shader-ir.mjs';

export function decodeBC1(bytes,width,height){
  if(!(bytes instanceof Uint8Array)||![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=4096))
    throw RangeError('Dimensiones BC1 inválidas');
  const cols=Math.ceil(width/4), rows=Math.ceil(height/4);
  if(bytes.length!==8*cols*rows)throw RangeError('Longitud BC1 incorrecta');
  const out=new Uint8Array(width*height*4), view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  function rgb(v){
    const r=v>>11,g=v>>5&63,b=v&31;
    return [r<<3|r>>2,g<<2|g>>4,b<<3|b>>2,255];
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const p=8*(j*cols+i), a=view.getUint16(p,true), b=view.getUint16(p+2,true);
    const x=rgb(a),y=rgb(b),bits=view.getUint32(p+4,true);
    const blend=(u,v)=>x.map((n,k)=>Math.floor((n*u+y[k]*v)/(u+v)));
    const palette=a>b?[x,y,blend(2,1),blend(1,2)]:[x,y,blend(1,1),[0,0,0,0]];
    for(let k=0;k<16;k++){
      const px=4*i+k%4, py=4*j+(k>>2);
      if(px<width&&py<height)out.set(palette[(bits>>>(2*k))&3],4*(py*width+px));
    }
  }
  return out;
}

// The first block is white for solid surfaces. The second is a window pattern.
export const atlas=Uint8Array.of(255,255,0,0,0,0,0,0,255,255,0x8b,0x21,0x55,0x41,0x41,0x55);
export const W=640,H=400;
export function material(){
  return compileShader([['uv'],['sample',0],['tint'],['mul',1,2],['normal'],['unit3',4],
    ['const',-0.75,1,0.5],['unit3',6],['dot3',5,7],['sat',8],['const',0.36],['const',1],
    ['mix',10,11,9],['light',3,12]],{spatial:true});
}

export function district(shadows=true,buildings=8){
  if(!Number.isInteger(buildings)||buildings<0||buildings>8)throw RangeError('Sector inválido');
  const vertices=[],indices=[];
  const up=[0,1,0];
  // Clip the projected polygon to the rectangular receiver in world space.
  function shadow(points){
    for(const [axis,sign,limit] of [[0,1,5],[0,-1,5],[2,1,4],[2,-1,4]]){
      const clipped=[];
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length];
        const da=limit-sign*a[axis],db=limit-sign*b[axis];
        if(da>=0)clipped.push(a);
        if((da<0)!==(db<0))clipped.push(a.map((x,k)=>x+(b[k]-x)*da/(da-db)));
      }
      points=clipped;
    }
    const first=vertices.length/12;
    for(const p of points)vertices.push(...p,0.25,0.25,...up,0.055,0.095,0.17,1);
    for(let i=2;i<points.length;i++)indices.push(first,first+i-1,first+i);
  }
  function quad(points,normal,color,windows=false){
    const first=vertices.length/12;
    for(let i=0;i<4;i++){
      const uv=windows?[i===0||i===3?0.501:0.999,i<2?0:1]:[0.25,0.25];
      vertices.push(...points[i],...uv,...normal,...color,1);
    }
    for(const n of [0,1,2,0,2,3])indices.push(first+n);
  }
  function plane(x,z,w,d,y,color){
    quad([[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d]],up,color);
  }
  const slate=[0.17,0.31,0.4],mint=[0.42,0.98,0.88],amber=[1,0.64,0.24];
  plane(-5,-4,10,8,0,slate);
  for(let i=-4;i<=4;i++)plane(i,-4,0.018,8,0.002,[0.23,0.41,0.48]);
  for(let i=-3;i<=3;i++)plane(-5,i,10,0.018,0.003,[0.23,0.41,0.48]);
  for(let i=-9;i<=9;i++)plane(i*0.5,-0.025,0.27,0.05,0.006,amber);
  const blocks=[[-3,-2,4],[-1,-2,7],[1,-2,5],[3,-2,3],[-3,1,2],[-1,1,3],[1,1,2],[3,1,1]];
  const stages=[indices.length];
  for(const [x,z,floors] of blocks.slice(0,buildings)){
    const h=floors*0.53, size=1.32, color=floors%2?mint:amber;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+u*size/2,z+v*size/2]);
    const top=corners.map(([a,b])=>[a,h,b]);
    const project=([a,y,b])=>[a+0.75*y,0.012,b-0.5*y];
    for(let i=0;i<4;i++){
      const [a,b]=corners[i],[c,d]=corners[(i+1)%4];
      const normal=[(d-b)/size,0,(a-c)/size];
      for(let j=0;j<floors;j++){
        const y=j*0.53;
        quad([[a,y,b],[c,y,d],[c,y+0.53,d],[a,y+0.53,b]],normal,color,true);
      }
      if(shadows)shadow([[a,0,b],[c,0,d],[c,h,d],[a,h,b]].map(project));
    }
    if(shadows)shadow(top.map(project));
    quad(top,up,color);
    plane(x-0.5,z-0.5,1,1,h+0.008,[0.1,0.24,0.33]);
    stages.push(indices.length);
  }
  return {stages,vertices:Float32Array.from(vertices),indices:Uint16Array.from(indices)};
}

// CPU writes guest-order command packets. Each draw contains at most 255 indices.
export function submit(mesh){
  const count=mesh.indices.length;
  if(!count || count%3 || count>65535 || mesh.vertices.length%12 ||
     mesh.indices.some(i=>i>=mesh.vertices.length/12))throw RangeError('Geometría inválida');
  const mem=new VirtualMemory(PAGE);
  mem.map(PAGE,PAGE);
  try{
    const commands=[0x81d90,0xff091522,0xf1,0x808c0,((W-32)<<16)|16,((H-32)<<16)|16,
      0x40324,0x01010101,0xc0a6c,0x201,1,1,0x41808,5];
    for(let i=0;i<count;i+=255)
      commands.push(0x41824,((Math.min(255,count-i)-1)*0x1000000)+i);
    commands.push(0x41808,0);
    const {write32}=mem.wasm32Imports();
    commands.forEach((word,i)=>write32(PAGE+i*4,word));
    return fifoPlan(mem.read(PAGE,commands.length*4),mesh.vertices.length/12,count);
  }finally{mem.releaseAll();}
}
