import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { buildCubeFold, cubeFoldPoses, type CubeFoldPanel } from './cube-folding';
import { curvedAttachment, curvedFoldStage, curvedNetPoint, layoutForTarget, tilePoints, type CurvedNetTarget, type NetDimensions, type NetTarget, type NetTile } from './geometry';

export type PolyhedronTarget = Exclude<NetTarget,CurvedNetTarget>;

export function buildPolyhedronFold(target:PolyhedronTarget,sides:number,base:number,height:number,cubeIndex=0,rotation=0,tiles?:NetTile[],dimensions:NetDimensions={}) {
  const source=tiles!==undefined ? tiles.map(tile=>({id:tile.id,color:tile.color,points:tilePoints(tile),role:tile.role}))
    : layoutForTarget(target,sides,base,height,cubeIndex,rotation,dimensions).faces.map(face=>({...face,role:face.id.startsWith('base')?'base':'side'}));
  const apothem=(base-(target==='pyramidFrustum'?(dimensions.topBase??1):0))/(2*Math.tan(Math.PI/sides));
  const sideAngle=Math.acos(Math.max(-1,Math.min(1,(height*height*Math.cos(2*Math.PI/sides)+apothem*apothem)/(height*height+apothem*apothem))));
  return buildCubeFold(source,{
    edgeLength:dimensions.paperUnit&&source[0]?.points?Math.hypot(source[0].points[1][0]-source[0].points[0][0],source[0].points[1][1]-source[0].points[0][1])*dimensions.paperUnit:base,
    angleForJoin:(a,b)=>{
      if(target==='cube'||target==='cuboid') return Math.PI/2;
      const hasBase=source[a].role==='base'||source[b].role==='base';
      // The printed paper side stays OUTSIDE. Folding the other way mirrors dice
      // face order, even though the unlabelled solid still closes successfully.
      if(target==='prism') return hasBase?Math.PI/2:2*Math.PI/sides;
      if(target==='pyramidFrustum' && (source[a].id==='base-top'||source[b].id==='base-top'))return Math.atan2(height,apothem);
      return hasBase?Math.PI-Math.atan2(height,apothem):sideAngle;
    },
  });
}

export function foldedCorners(panels:CubeFoldPanel[],progress:number) {
  const {poses}=cubeFoldPoses(panels,progress);
  return panels.map((panel,i)=>panel.points.map(([x,y])=>new Vector3(x,y,0).applyQuaternion(poses[i].quaternion).add(poses[i].position)));
}

/** Closure is geometric, not merely a count of faces or role labels. */
export function openBoundaryCount(panels:CubeFoldPanel[]) {
  const corners=foldedCorners(panels,1);
  const edges=corners.flatMap((face,owner)=>face.map((a,i)=>({a,b:face[(i+1)%face.length],owner})));
  const tolerance=Math.max(.00001,...edges.map(edge=>edge.a.distanceTo(edge.b)*.001));
  return edges.filter((edge,i)=>!edges.some((other,j)=>i!==j && edge.owner!==other.owner && (
    (edge.a.distanceTo(other.a)<tolerance && edge.b.distanceTo(other.b)<tolerance)||
    (edge.a.distanceTo(other.b)<tolerance && edge.b.distanceTo(other.a)<tolerance)
  ))).length;
}

/** One immutable frame for the entire fold, so neither the camera nor the root drifts. */
export function foldingDisplayFrame(panels:CubeFoldPanel[]) {
  const points=[0,.2,.4,.6,.8,1].flatMap(t=>foldedCorners(panels,t).flat());
  const bounds=new Box3().setFromPoints(points),size=bounds.getSize(new Vector3());
  return {anchor:bounds.getCenter(new Vector3()).negate(),scale:6/Math.max(.001,size.x,size.y,size.z)};
}
export function foldingDisplayScale(panels:CubeFoldPanel[]) {return foldingDisplayFrame(panels).scale;}

export function curvedLidPose(kind:CurvedNetTarget,radius:number,height:number,progress:number,top=false,dimensions:NetDimensions={}) {
  const {roll,cap}=curvedFoldStage(progress),small=kind==='frustum'?(dimensions.topBase??1):0;
  const u=curvedAttachment(kind,dimensions.layoutVariant??0,top),v=top?0:1;
  const pivot=new Vector3(...curvedNetPoint(kind,radius,height,u,v,progress,small));
  const r=top&&kind==='frustum'?small:radius;
  let tangent:Vector3,up:Vector3,angle:number;
  if(kind==='cylinder') {
    const theta=(u-.5)*2*Math.PI*roll;
    tangent=new Vector3(Math.cos(theta),0,Math.sin(theta));up=new Vector3(0,1,0);
    angle=top?Math.PI/2:-Math.PI/2;
  } else {
    const slant=Math.hypot(radius-small,height),closedB=(radius-small)/slant;
    const b=1-(1-closedB)*roll,c=Math.sqrt(Math.max(0,1-b*b)),theta=(u-.5)*2*Math.PI*(radius-small)/(slant*b);
    tangent=new Vector3(Math.cos(theta),b*Math.sin(theta),-c*Math.sin(theta));
    up=new Vector3(-b*Math.sin(theta),b*b*Math.cos(theta)+c*c,-b*c*(Math.cos(theta)-1));
    angle=top?-Math.acos(closedB):Math.acos(-closedB);
  }
  const frame=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent,up,tangent.clone().cross(up)));
  const quaternion=frame.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),angle*cap));
  const offset=new Vector3(0,top?r:-r,0).applyQuaternion(quaternion);
  return {position:pivot.clone().add(offset),quaternion,pivot};
}

export function curvedModelBounds(kind:CurvedNetTarget,radius:number,height:number,progress:number,dimensions:NetDimensions={}) {
  const points:Vector3[]=[];
  for(let i=0;i<=64;i++)for(const v of [0,1])points.push(new Vector3(...curvedNetPoint(kind,radius,height,i/64,v,progress,dimensions.topBase)));
  for(const top of kind==='cone'?[false]:[false,true]) {
    const pose=curvedLidPose(kind,radius,height,progress,top,dimensions),r=top&&kind==='frustum'?(dimensions.topBase??1):radius;
    for(let i=0;i<64;i++) {
      const a=i*2*Math.PI/64;
      points.push(new Vector3(r*Math.cos(a),r*Math.sin(a),0).applyQuaternion(pose.quaternion).add(pose.position));
    }
  }
  return new Box3().setFromPoints(points);
}

export function curvedDisplayFrame(kind:CurvedNetTarget,radius:number,height:number,dimensions:NetDimensions={}) {
  const bounds=new Box3();
  for(const t of [0,.2,.4,.6,.7,.85,1])bounds.union(curvedModelBounds(kind,radius,height,t,dimensions));
  const size=bounds.getSize(new Vector3());
  return {anchor:bounds.getCenter(new Vector3()).negate(),scale:6/Math.max(.001,size.x,size.y,size.z)};
}
export function curvedDisplayScale(kind:CurvedNetTarget,radius:number,height:number,dimensions:NetDimensions={}) {return curvedDisplayFrame(kind,radius,height,dimensions).scale;}

/** Some frustum fan nets overlap at extreme aspect ratios; never present them as valid paper nets. */
export function netVariantAvailable(target:PolyhedronTarget,sides:number,base:number,height:number,dimensions:NetDimensions) {
  if(target!=='pyramidFrustum')return true;
  const panels=buildPolyhedronFold(target,sides,base,height,0,0,undefined,dimensions);
  return openBoundaryCount(panels)===0 && Array.from({length:41},(_,i)=>i/40).every(t=>cubeFoldPoses(panels,t).collisions.length===0);
}
