import {district,submit} from './phase4.mjs';

self.onmessage=({data:shadows})=>{
  const mesh=district(shadows);
  self.postMessage({...mesh,plan:submit(mesh)},[mesh.vertices.buffer,mesh.indices.buffer]);
};
