// Column-major matrices, right-handed view, WebGPU depth in [0,1].
export function multiply(a,b) {
  const m=new Float32Array(16);
  for(let j=0;j<4;j++) for(let i=0;i<4;i++)
    for(let k=0;k<4;k++) m[4*j+i]+=a[4*k+i]*b[4*j+k];
  return m;
}
export function model(x,y,z,w,h,d,angle=0) {
  const c=Math.cos(angle), s=Math.sin(angle);
  return new Float32Array([w*c,0,-w*s,0, 0,h,0,0, d*s,0,d*c,0, x,y,z,1]);
}
export function perspective(fov,aspect,near,far) {
  if (![fov,aspect,near,far].every(Number.isFinite) || fov<=0 || fov>=Math.PI ||
      aspect<=0 || near<=0 || far<=near) throw RangeError('invalid perspective');
  const f=1/Math.tan(fov/2), q=far/(near-far);
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,q,-1, 0,0,near*q,0]);
}
export function orbit(yaw,pitch,radius,targetY=1.4) {
  if (![yaw,pitch,radius,targetY].every(Number.isFinite) || radius<=0 ||
      Math.abs(pitch)>=Math.PI/2) throw RangeError('invalid camera');
  const s=Math.sin(yaw), c=Math.cos(yaw), a=Math.sin(pitch), b=Math.cos(pitch);
  return new Float32Array([c,-a*s,b*s,0, 0,b,a,0, -s,-a*c,b*c,0,
    0,-targetY*b,-radius-targetY*a,1]);
}
