import {Vector3} from 'three';
import type {CubeFoldPanel} from './cube-folding';
import {cubeFoldPoses} from './cube-folding';
import {openBoundaryCount} from './net-folding';
import {polyhedronLabels,type NetLabelMap} from './net-labels';
import type {FaceAnnotations,DiceOption} from './polyhedron-data';

export interface TrackedFeature {kind:'vertices'|'edges';label:string;}
/** Keep all original aliases when two cut vertices/edges meet on the solid. */
export function questionLabels(panels:CubeFoldPanel[],closed:boolean,faceNames:Record<string,string>={},annotations:Record<string,FaceAnnotations>={}):NetLabelMap {
  const canonical=polyhedronLabels(panels,closed),aliases={vertices:new Map<string,Set<string>>(),edges:new Map<string,Set<string>>()};
  for(const [id,labels] of Object.entries(canonical))for(const kind of ['vertices','edges'] as const)labels[kind].forEach((key,i)=>{
    const value=annotations[id]?.[kind]?.[i];if(value){const set=aliases[kind].get(key)??new Set<string>();set.add(value);aliases[kind].set(key,set);}
  });
  const vertex=(key:string)=>[...(aliases.vertices.get(key)??[key])].join(' / ');
  return Object.fromEntries(Object.entries(canonical).map(([id,value])=>[id,{face:faceNames[id]||value.face,
    vertices:value.vertices.map(vertex),
    edges:value.edges.map((key,i)=>aliases.edges.has(key)?[...aliases.edges.get(key)!].join(' / '):aliases.vertices.size?[vertex(value.vertices[i]),vertex(value.vertices[(i+1)%value.vertices.length])].sort().join('–'):key)}]));
}
/** Uploaded questions never acquire generated names. Visibility is controlled separately.
 * Keep the full tracking map separate so hiding text never breaks correspondence. */
export function questionDisplayLabels(canonical:NetLabelMap,faceNames:Record<string,string>={},annotations:Record<string,FaceAnnotations>={}):NetLabelMap {
  return Object.fromEntries(Object.entries(canonical).map(([id,value])=>[id,{
    face:faceNames[id]||'',
    vertices:value.vertices.map((_,i)=>annotations[id]?.vertices?.[i]||''),
    edges:value.edges.map((_,i)=>annotations[id]?.edges?.[i]||''),
  }]));
}
export function featureFaces(labels:NetLabelMap,feature:TrackedFeature){return Object.keys(labels).filter(id=>labels[id][feature.kind].includes(feature.label));}

/** Cubic face-position test. Marks may be any strings; never assumes opposite sum 7.
 * In-face rotations of text, dots, arrows or patterns are intentionally not inferred. */
export function diceGeometry(panels:CubeFoldPanel[]){
  if(panels.length!==6||openBoundaryCount(panels))return null;
  const state=cubeFoldPoses(panels,1);if(state.collisions.length||state.openJoins.length)return null;
  const edges=panels.flatMap(p=>p.points.map((a,i)=>Math.hypot(a[0]-p.points[(i+1)%p.points.length][0],a[1]-p.points[(i+1)%p.points.length][1])));
  if(panels.some(p=>p.points.length!==4)||edges.some(e=>Math.abs(e-edges[0])>edges[0]*.001))return null;
  const center=state.poses.reduce((s,p)=>s.add(p.position),new Vector3()).divideScalar(6);
  const normals=state.poses.map(p=>p.position.clone().sub(center).normalize());
  if(normals.some((n,i)=>normals.filter((m,j)=>i!==j&&n.dot(m)<-.999).length!==1))return null;
  const opposite:[string,string][]=[];
  for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)if(normals[i].dot(normals[j])<-.999)opposite.push([panels[i].id,panels[j].id]);
  return {normals,opposite};
}
export function checkDiceOption(panels:CubeFoldPanel[],option:DiceOption):{possible:boolean|null;reason:string}{
  const geometry=diceGeometry(panels);if(!geometry)return {possible:null,reason:'需要一张能闭合成正方体的展开图。'};
  const ids=[option.top,option.front,option.right],indices=ids.map(id=>panels.findIndex(p=>p.id===id));
  if(indices.some(i=>i<0))return {possible:null,reason:'请选齐上面、正面和右面。'};
  if(new Set(ids).size!==3)return {possible:false,reason:'同一个面不能同时占据两个位置。'};
  const [top,front,right]=indices.map(i=>geometry.normals[i]);
  if(Math.abs(top.dot(front))>.001||Math.abs(front.dot(right))>.001||Math.abs(right.dot(top))>.001)return {possible:false,reason:'这里包含一对相对面，不能在同一个角相遇。'};
  if(top.dot(front.clone().cross(right))<.999)return {possible:false,reason:'三个面相邻，但顺序是镜像；只旋转骰子无法得到。'};
  return {possible:true,reason:'这三个面的位置可由旋转得到；还需核对图案或数字自身的朝向。'};
}
