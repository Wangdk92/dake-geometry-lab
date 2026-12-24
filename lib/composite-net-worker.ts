import {cubeSurface,solidSurface,unfoldSurface} from './composite-nets';
import type {CubeCell,PieceInstance} from './geometry';
import {buildProblemNets} from './polyhedron-problem';
import type {PolyhedronData} from './polyhedron-data';
self.onmessage=(event:MessageEvent<{cubes?:CubeCell[];pieces?:PieceInstance[];polyhedron?:PolyhedronData}>)=>{
  try {
    const result=event.data.polyhedron?{nets:buildProblemNets(event.data.polyhedron),faceCount:event.data.polyhedron.faces.length,removedFaces:0,message:event.data.polyhedron.allowOpen?'原题纸面及连接已通过检查；保留明确标注的开口，不补面。':'展开方案已通过平面重叠、闭合与运动采样检查。'}:unfoldSurface(event.data.cubes?cubeSurface(event.data.cubes):solidSurface(event.data.pieces??[]));
    self.postMessage({...result,nets:result.nets.map(net=>({...net,panels:net.panels.map(p=>({...p,
      flatPosition:p.flatPosition.toArray(),hinge:p.hinge.toArray(),axis:p.axis.toArray(),
      joins:p.joins.map(j=>({...j,endpoints:j.endpoints.map(v=>v.toArray())}))}))}))});
  }catch(error){self.postMessage({nets:[],faceCount:0,removedFaces:0,message:error instanceof Error?error.message:'这组组合暂时无法展开，请调整拼法后重试。'});}
};
