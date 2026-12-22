import test from 'node:test';
import assert from 'node:assert/strict';
import {translateRSX} from '../web/rsx-wgsl.mjs';
import {vp,color,swap,texture} from '../web/rsx-vectors.mjs';

test('NV40 vertex MOV and fragment channel selection',()=>{
  const code=translateRSX(vp,color);
  assert.match(code,/V\(v0.xyzw,v3.xyzw,v8.xyzw\)/);
  assert.match(code,/return v.color.xyzw;/);
  assert.match(translateRSX(vp,swap),/return v.color.zyxw;/);
});
test('NV40 TEX uses texture unit zero and interpolated UV',()=>{
  assert.match(translateRSX(vp,texture),/textureSample\(image0,smp,\(v.uv.xyzw\).xy\)/);
});
test('NV40 rejects truncated programs, unknown instructions and bad end markers',()=>{
  assert.throws(()=>translateRSX(vp.slice(1),color));
  assert.throws(()=>translateRSX(vp,color.slice(0,8)));
  for(const [offset,mask] of [[6,64],[12,1],[44,1],[28,4],[13,32]]){
    const bad=vp.slice();
    bad[offset]^=mask;
    assert.throws(()=>translateRSX(bad,color));
  }
});
test('NV40 rejects conditional, masked and unsupported fragment operations',()=>{
  for(const [offset,mask] of [[1,1],[0,2],[2,64],[3,2],[6,4],[8,1]]){
    const bad=texture.slice();
    bad[offset]^=mask;
    assert.throws(()=>translateRSX(vp,bad));
  }
});
