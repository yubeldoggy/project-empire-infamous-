import test from 'node:test';
import assert from 'node:assert/strict';
import {WIDTH,HEIGHT,VERTICES,INDICES,TEXTURE_RGBA,SAMPLES,SHADER,rowPitch,unpackRGBA,validatePixels} from '../web/gpu-scene.mjs';
import {renderProbe} from '../web/gpu.mjs';
function expectedSamples(){const p=new Uint8ClampedArray(WIDTH*HEIGHT*4);for(const s of SAMPLES)p.set(s.rgba,(s.y*WIDTH+s.x)*4);return p;}
test('row pitch rounds to 256 byte alignment',()=>{assert.equal(rowPitch(1),256);assert.equal(rowPitch(64),256);assert.equal(rowPitch(80),512);assert.equal(rowPitch(65),512);});
test('row pitch rejects invalid dimensions',()=>{for(const n of [0,-1,1.5,Infinity,8193])assert.throws(()=>rowPitch(n),RangeError);});
test('readback strips padding and preserves row order',()=>{const src=new Uint8Array(512*2).fill(99);src.set([1,2,3,4],0);src.set([5,6,7,8],512);src.set([9,10,11,12],512+316);const out=unpackRGBA(src,80,2,512);assert.equal(out.length,640);assert.deepEqual([...out.slice(0,4)],[1,2,3,4]);assert.deepEqual([...out.slice(320,324)],[5,6,7,8]);assert.deepEqual([...out.slice(-4)],[9,10,11,12]);});
test('readback rejects invalid pitch, type, size and height',()=>{for(const args of [[new Uint8Array(511),80,1,512],[new Uint8Array(512),80,1,320],[new Uint8Array(512),80,0,512],[[],80,1,512]])assert.throws(()=>unpackRGBA(...args),RangeError);});
test('seven exact expected samples pass',()=>{const r=validatePixels(expectedSamples());assert.equal(r.samples.length,7);assert.equal(r.ok,true);});
test('depth failure is detected when far fragment overwrites near',()=>{const p=expectedSamples();p.set([255,255,0,255],(36*WIDTH+40)*4);const r=validatePixels(p);assert.equal(r.ok,false);assert.deepEqual(r.samples.filter(s=>!s.ok).map(s=>s.name),['depth (near red over far yellow)']);});
test('texture mismatch or alpha mismatch fails',()=>{const p=expectedSamples();p[(16*WIDTH+20)*4+3]=254;assert.equal(validatePixels(p).ok,false);});
test('invalid pixel array rejected',()=>{assert.throws(()=>validatePixels(new Uint8ClampedArray(4)),RangeError);assert.throws(()=>validatePixels(new Uint8Array(WIDTH*HEIGHT*4)),RangeError);});
test('fixture geometry, indices and texture layout',()=>{assert.equal(VERTICES.length,35);assert.equal(INDICES.length,9);assert.ok([...INDICES].every(i=>i<7));assert.equal(TEXTURE_RGBA.length,16);assert.ok(SHADER.includes('textureSample'));assert.ok(SAMPLES.every(s=>s.x>=0&&s.x<WIDTH&&s.y>=0&&s.y<HEIGHT));});
test('no WebGPU reports missing capability',async()=>{await assert.rejects(renderProbe(null),/WebGPU no disponible/);});
test('null adapter reports unavailable device',async()=>{await assert.rejects(renderProbe({requestAdapter:async()=>null}),/No hay adaptador/);});
