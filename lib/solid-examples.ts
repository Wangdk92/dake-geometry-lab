import {FACE_COLORS,type PieceInstance,type FaceConnection} from './geometry';
import {faceSnap} from './solid-geometry';
export const ASSEMBLY_EXAMPLES=[
  {id:'house',label:'棱柱＋棱锥'},
  {id:'double',label:'棱柱＋上下棱锥'},
  {id:'terrace',label:'棱柱＋棱台＋棱锥'},
  {id:'round',label:'圆柱＋圆台＋圆锥'},
] as const;
export function makeAssemblyExample(kind:string,prefix:string){
  const round=kind==='round';
  const body:PieceInstance={id:`${prefix}-body`,kind:round?'cylinder':'prism',sides:round?32:4,base:2,height:3,position:[0,1.5,0],quaternion:[0,0,0,1],color:FACE_COLORS[0]};
  const pieces=[body],connections:FaceConnection[]=[];
  function attach(piece:PieceInstance,target:PieceInstance,targetFace='top'){
    const pose=faceSnap(piece,'bottom',target,targetFace);
    if(!pose)throw new Error('示例连接尺寸不一致');
    const next={...piece,position:pose.position,quaternion:pose.quaternion};pieces.push(next);
    connections.push({id:`${prefix}-join-${connections.length}`,aId:next.id,aFace:'bottom',bId:target.id,bFace:targetFace});return next;
  }
  let target=body;
  if(kind==='terrace'||round)target=attach({...body,id:`${prefix}-frustum`,kind:round?'frustum':'pyramidFrustum',height:1.5,topBase:1,color:FACE_COLORS[1]},body);
  const top=attach({...body,id:`${prefix}-cap`,kind:round?'cone':'pyramid',base:target.topBase??2,height:2,color:FACE_COLORS[2]},target);
  if(kind==='double')attach({...top,id:`${prefix}-lower`,color:FACE_COLORS[3]},body,'bottom');
  return {pieces,connections};
}
