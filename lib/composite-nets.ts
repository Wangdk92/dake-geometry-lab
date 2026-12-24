import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CubeCell, PieceInstance, SvgFace, Vec2 } from './geometry';
import { cubeFoldPoses, panelsIntersect, type CubeFoldPanel } from './cube-folding';
import { convexFor, solidOverlap } from './solid-geometry';
import { nextNetFaceColor } from './net-appearance';
import { openBoundaryCount } from './net-folding';

export interface SurfaceFace { id:string; points:Vector3[]; normal:Vector3; color:string }
export interface CompositeNet { panels:CubeFoldPanel[]; faces:SvgFace[]; viewBox:[number,number,number,number] }
export interface CompositeResult { nets:CompositeNet[]; faceCount:number; removedFaces:number; message:string }
const EPS=1e-6;
const center=(p:Vector3[])=>p.reduce((s,v)=>s.add(v),new Vector3()).divideScalar(p.length);
const key=(p:Vector3)=>p.toArray().map(x=>Math.round(x/EPS)).join(',');
const edgeKey=(a:Vector3,b:Vector3)=>[key(a),key(b)].sort().join('|');

function face(id:string,points:Vector3[],inside:Vector3):SurfaceFace {
  let normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
  if(normal.dot(center(points).sub(inside))<0){points.reverse();normal.negate();}
  return {id,points,normal,color:''};
}

export function cubeSurface(cubes:CubeCell[]) {
  const occupied=new Set(cubes.map(c=>`${c.x},${c.y},${c.z}`));
  const faces:SurfaceFace[]=[];
  for(const c of cubes)for(let axis=0;axis<3;axis++)for(const sign of [-1,1]) {
    const xyz=[c.x,c.y,c.z],neighbor=[...xyz];neighbor[axis]+=sign;
    if(occupied.has(neighbor.join(',')))continue;
    const n=new Vector3().setComponent(axis,sign),u=new Vector3().setComponent((axis+1)%3,1),v=n.clone().cross(u);
    const origin=new Vector3(...xyz),mid=origin.clone().addScaledVector(n,.5);
    faces.push(face(`${xyz.join(',')}:${axis}:${sign}`,[[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>mid.clone().addScaledVector(u,a*.5).addScaledVector(v,b*.5)),origin));
  }
  return {faces,removedFaces:6*cubes.length-faces.length};
}

export function solidSurface(pieces:PieceInstance[]) {
  if(pieces.some(p=>p.kind==='cylinder'||p.kind==='cone'||p.kind==='frustum'))throw new Error('组合展开目前支持长方体、棱柱、棱锥、棱台与方块。带圆曲面的组合请先用单体展开。');
  for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++)if(solidOverlap(pieces[i],pieces[j]))throw new Error('模型有体积重叠，请先调整到平面贴合后再展开。');
  const all=pieces.flatMap(p=>{const s=convexFor(p);return s.faces.map((indices,i)=>face(`${p.id}:${i}`,indices.map(j=>s.vertices[j].clone()),new Vector3(...p.position)));});
  const removed=new Set<number>();
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++) {
    const a=all[i],b=all[j];
    if(a.points.length===b.points.length&&a.normal.dot(b.normal)<-1+EPS&&a.points.every(p=>b.points.some(q=>p.distanceTo(q)<EPS))) {removed.add(i);removed.add(j);}
  }
  return {faces:all.filter((_,i)=>!removed.has(i)),removedFaces:removed.size};
}

interface Join {other:number; a:Vector3; b:Vector3}
interface Placement {index:number; parent:number; q:Quaternion; offset:Vector3; points:Vector3[]; hinge:Vector3; axis:Vector3; angle:number}
function planToNet(plan:Placement[],surface:SurfaceFace[]):CompositeNet {
  const centers=plan.map(p=>center(p.points));
  const panels=plan.map((p,i):CubeFoldPanel=>({id:surface[p.index].id,color:surface[p.index].color,number:i+1,
    points:p.points.map(v=>[v.x-centers[i].x,v.y-centers[i].y] as Vec2),flatPosition:centers[i],parent:p.parent,
    hinge:p.hinge,axis:p.axis,foldAngle:p.angle,joins:[]}));
  for(let i=1;i<panels.length;i++) {
    const p=panels[i],edge=plan[i].points.filter(v=>v.clone().sub(p.hinge).cross(p.axis).length()<EPS);
    panels[p.parent].joins.push({other:i,endpoints:edge});p.joins.push({other:p.parent,endpoints:edge});
  }
  const faces=plan.map(p=>({id:surface[p.index].id,color:surface[p.index].color,points:p.points.map(v=>[v.x,-v.y] as Vec2)}));
  const points=faces.flatMap(f=>f.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(w,h)*.08;
  return {panels,faces,viewBox:[x-pad,y-pad,w+2*pad,h+2*pad]};
}

/** Bounded spanning-tree search. A result is shown only after flat overlap,
 * closed-edge and sampled motion checks; a failed search never claims impossibility. */
export function unfoldSurface(input:{faces:SurfaceFace[];removedFaces:number},maxNets=2):CompositeResult {
  const surface=input.faces.map(f=>({...f,color:f.color,points:f.points.map(p=>p.clone())}));
  const result:CompositeResult={nets:[],faceCount:surface.length,removedFaces:input.removedFaces,message:''};
  if(!surface.length)return {...result,message:'先搭建一个组合，再查看它的展开图。'};
  if(surface.length>54)return {...result,message:'这组外表面超过 54 片。请先用较小的组合观察展开，原作品会保留。'};
  const used=new Set<string>();surface.forEach(f=>{f.color=nextNetFaceColor(used);used.add(f.color);});
  const edges=new Map<string,{owner:number;a:Vector3;b:Vector3}[]>();
  surface.forEach((f,owner)=>f.points.forEach((a,i)=>{const b=f.points[(i+1)%f.points.length],k=edgeKey(a,b);edges.set(k,[...(edges.get(k)??[]),{owner,a,b}]);}));
  if([...edges.values()].some(e=>e.length!==2))return {...result,message:'这组有未对齐、仅棱角相接或不规则连接。请用完整平面贴合后再展开。'};
  const graph:Join[][]=surface.map(()=>[]);
  for(const [a,b] of edges.values()){graph[a.owner].push({other:b.owner,a:a.a,b:a.b});graph[b.owner].push({other:a.owner,a:b.a,b:b.b});}
  const reached=new Set([0]),queue=[0];for(let i=0;i<queue.length;i++)for(const e of graph[queue[i]])if(!reached.has(e.other)){reached.add(e.other);queue.push(e.other);}
  if(reached.size!==surface.length)return {...result,message:'请先将模型连成一组；分离的结构或封闭内腔不能作为一张外表面展开。'};
  const signatures=new Set<string>();
  const started=performance.now();
  const roots=surface.map((f,i)=>({i,score:f.points.length})).sort((a,b)=>b.score-a.score).map(x=>x.i);
  for(let attempt=0;attempt<36&&result.nets.length<maxNets;attempt++) {
    const root=roots[attempt%roots.length],rootFace=surface[root];
    const x=rootFace.points[1].clone().sub(rootFace.points[0]).normalize(),z=rootFace.normal,y=z.clone().cross(x).normalize();
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).invert();
    const offset=center(rootFace.points).applyQuaternion(q).negate();
    const plan:Placement[]=[{index:root,parent:-1,q,offset,points:rootFace.points.map(v=>v.clone().applyQuaternion(q).add(offset)),hinge:new Vector3(),axis:new Vector3(1,0,0),angle:0}];
    const placed=new Set([root]);let budget=220;
    const visit=():boolean=>{
      if(--budget<0||performance.now()-started>6000)return false;
      if(plan.length===surface.length) {
        const signature=plan.slice(1).map(p=>[p.index,plan[p.parent].index].sort((a,b)=>a-b).join('-')).sort().join('|');
        if(signatures.has(signature))return false;
        const net=planToNet(plan,surface);
        if(openBoundaryCount(net.panels)!==0)return false;
        for(let i=0;i<=40;i++)if(cubeFoldPoses(net.panels,i/40).collisions.length)return false;
        signatures.add(signature);result.nets.push(net);return true;
      }
      const candidates=plan.flatMap((p,parent)=>graph[p.index].filter(e=>!placed.has(e.other)).map(e=>({p,parent,e,
        rank:((e.other*73856093+parent*19349663+attempt*83492791)>>>0)%997}))).sort((a,b)=>a.rank-b.rank);
      for(const {p,parent,e} of candidates) {
        const a=e.a.clone().applyQuaternion(p.q).add(p.offset),b=e.b.clone().applyQuaternion(p.q).add(p.offset),axis=b.clone().sub(a).normalize();
        const normal=surface[e.other].normal.clone().applyQuaternion(p.q),z=new Vector3(0,0,1);
        const angle=Math.atan2(axis.dot(normal.clone().cross(z)),normal.dot(z));
        const rotation=new Quaternion().setFromAxisAngle(axis,angle),q=rotation.clone().multiply(p.q),offset=p.offset.clone().sub(a).applyQuaternion(rotation).add(a);
        const points=surface[e.other].points.map(v=>v.clone().applyQuaternion(q).add(offset));
        if(points.some(v=>Math.abs(v.z)>EPS)||plan.some(other=>panelsIntersect(points,other.points)))continue;
        points.forEach(v=>v.z=0);
        placed.add(e.other);plan.push({index:e.other,parent,q,offset,points,hinge:a.clone().add(b).multiplyScalar(.5),axis,angle:-angle});
        if(visit())return true;
        plan.pop();placed.delete(e.other);if(budget<0)return false;
      }
      return false;
    };
    visit();
  }
  result.message=result.nets.length?`已去掉 ${result.removedFaces} 个内部贴合面，保留 ${result.faceCount} 片外表面。提供 ${result.nets.length} 种通过展开重叠与折叠采样检查的方案。`
    :'暂未找到通过检查的一整张展开方案。可以减少部件或调整拼法；这不表示数学上不能展开。';
  return result;
}
