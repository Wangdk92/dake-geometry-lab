import { Vector3 } from 'three';
import type { CubeFoldPanel } from './cube-folding';
import { foldedCorners,curvedLidPose } from './net-folding';
import { curvedNetPoint } from './geometry';
import type { CurvedNetTarget, NetDimensions, Vec2 } from './geometry';

export type LabelKind='vertices'|'edges'|'faces';
export type NetLabelOptions=Record<LabelKind,boolean>;
export const NO_NET_LABELS:NetLabelOptions={vertices:false,edges:false,faces:false};
export const ALL_NET_LABELS:NetLabelOptions={vertices:true,edges:true,faces:true};
export type FaceLabels={vertices:string[];edges:string[];face:string};
export type NetLabelMap=Record<string,FaceLabels>;
export type NetMarker={id?:string;kind:LabelKind;text:string;position:Vector3};
export function labelKindsPresent(...maps:NetLabelMap[]):NetLabelOptions {
  const labels=maps.flatMap(map=>Object.values(map));
  return {vertices:labels.some(f=>f.vertices.some(Boolean)),edges:labels.some(f=>f.edges.some(Boolean)),faces:labels.some(f=>Boolean(f.face))};
}
export function enabledLabelKinds(options:NetLabelOptions,available:NetLabelOptions):NetLabelOptions {
  return {vertices:options.vertices&&available.vertices,edges:options.edges&&available.edges,faces:options.faces&&available.faces};
}
export function labelWidth(text:string,size:number){return Math.max(size*1.5,size*([...text].reduce((n,c)=>n+(/[\u2e80-\u9fff]/u.test(c)?1:.65),0)+.8));}

export function vertexName(index:number):string {
  let name='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26)) name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
}

/** Label the final solid once; a cut duplicates the same vertex/edge label on paper. */
export function polyhedronLabels(panels:CubeFoldPanel[],closed:boolean):NetLabelMap {
  const positions=foldedCorners(panels,closed?1:0), offsets:number[]=[];
  let count=0;panels.forEach(p=>{offsets.push(count);count+=p.points.length;});
  const parent=Array.from({length:count},(_,i)=>i);
  const root=(i:number):number=>parent[i]===i?i:(parent[i]=root(parent[i]));
  const join=(a:number,b:number)=>{parent[root(b)]=root(a);};
  const epsilon=1e-5;
  if(closed) {
    const all=positions.flat();
    for(let i=0;i<all.length;i++) for(let j=0;j<i;j++) if(all[i].distanceTo(all[j])<epsilon) join(j,i);
  } else {
    // An invalid/disconnected trial must not label accidental overlaps as one vertex.
    panels.forEach((panel,i)=>panel.joins.forEach(({other:j})=>{
      positions[i].forEach((p,a)=>positions[j].forEach((q,b)=>{if(p.distanceTo(q)<epsilon)join(offsets[i]+a,offsets[j]+b);}));
    }));
  }
  const vertices=new Map<number,string>(),edges=new Map<string,string>(),labels:NetLabelMap={};
  const order=panels.map((p,i)=>({p,i})).sort((a,b)=>a.p.number-b.p.number);
  order.forEach(({p,i})=>{
    const names=p.points.map((_,j)=>{
      const id=root(offsets[i]+j);if(!vertices.has(id))vertices.set(id,vertexName(vertices.size));return vertices.get(id)!;
    });
    const edgeNames=names.map((name,j)=>{
      const key=[name,names[(j+1)%names.length]].sort().join('/');
      if(!edges.has(key))edges.set(key,[name,names[(j+1)%names.length]].sort().join(''));return edges.get(key)!;
    });
    labels[p.id]={vertices:names,edges:edgeNames,face:`面 ${names.join('')}`};
  });
  return labels;
}

export function polygonMarkers(points:Vector3[],labels:FaceLabels,options:NetLabelOptions,sourceId?:string):NetMarker[] {
  const center=points.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(points.length);
  const markers:NetMarker[]=[];
  if(options.vertices)points.forEach((p,i)=>{if(labels.vertices[i])markers.push({id:sourceId&&`${sourceId}:vertex:${i}`,kind:'vertices',text:labels.vertices[i],position:p.clone()});});
  if(options.edges)points.forEach((p,i)=>{if(labels.edges[i])markers.push({id:sourceId&&`${sourceId}:edge:${i}`,kind:'edges',text:labels.edges[i],position:p.clone().add(points[(i+1)%points.length]).multiplyScalar(.5)});});
  if(options.faces&&labels.face)markers.push({id:sourceId&&`${sourceId}:face`,kind:'faces',text:labels.face,position:center});
  return markers;
}

/** Co-located copies merge on closing, while separated copies retain their names. */
export function uniqueMarkers(markers:NetMarker[]):NetMarker[] {
  const seen=new Map<string,Vector3[]>();
  return markers.filter(m=>{
    const key=`${m.kind}:${m.text}`,positions=seen.get(key)??[];
    // Coordinates produced by two hinge paths can straddle a rounding-bin
    // boundary even though they are the very same geometric point.
    if(positions.some(p=>p.distanceToSquared(m.position)<=1e-10))return false;
    positions.push(m.position);seen.set(key,positions);return true;
  });
}

export function polygonSvgMarkers(faces:{id:string;points?:Vec2[]}[],labels:NetLabelMap,options:NetLabelOptions) {
  return uniqueMarkers(faces.flatMap(face=>face.points&&labels[face.id]?polygonMarkers(face.points.map(([x,y])=>new Vector3(x,y,0)),labels[face.id],options,face.id):[]));
}

export function curvedMarkers(kind:CurvedNetTarget,radius:number,height:number,progress:number,options:NetLabelOptions,dimensions:NetDimensions={}):NetMarker[] {
  const markers:NetMarker[]=[];
  if(options.vertices&&kind==='cone')markers.push({id:'cone:apex',kind:'vertices',text:'S',position:new Vector3()});
  if(options.faces)markers.push({id:'curved:side',kind:'faces',text:'侧面',position:new Vector3(...curvedNetPoint(kind,radius,height,.5,.55,progress,dimensions.topBase))});
  (kind==='cone'?[false]:[true,false]).forEach((top,i)=>{
    const pose=curvedLidPose(kind,radius,height,progress,top,dimensions);
    if(options.faces)markers.push({id:`curved:lid:${top}`,kind:'faces',text:kind==='cone'?'底面':top?'上底面':'下底面',position:pose.position.clone()});
    if(options.edges) {
      const text=i===0?'c₁':'c₂',v=top?0:1;
      markers.push({id:`curved:rim:${top}`,kind:'edges',text,position:new Vector3(...curvedNetPoint(kind,radius,height,.25,v,progress,dimensions.topBase))});
      const closed=curvedLidPose(kind,radius,height,1,top,dimensions);
      const local=new Vector3(...curvedNetPoint(kind,radius,height,.25,v,1,dimensions.topBase)).sub(closed.position).applyQuaternion(closed.quaternion.clone().invert());
      markers.push({id:`curved:lid-rim:${top}`,kind:'edges',text,position:local.applyQuaternion(pose.quaternion).add(pose.position)});
    }
  });
  return uniqueMarkers(markers);
}

export function curvedSvgMarkers(kind:CurvedNetTarget,radius:number,height:number,options:NetLabelOptions,dimensions:NetDimensions={}) {
  const scale=kind==='cylinder'?24:25;
  const small=dimensions.topBase??1;
  const offset=kind==='cylinder'?height/2:kind==='frustum'?Math.hypot(radius-small,height)*(small/(radius-small)+.5):0;
  return curvedMarkers(kind,radius,height,0,options,dimensions).map(marker=>({...marker,position:new Vector3(
    (marker.position.x+(kind==='cylinder'?Math.PI*radius:0))*scale,
    (offset-marker.position.y)*scale,0,
  )}));
}

/** Export only currently enabled, generated labels; matches the paper view. */
export function netLabelsToSvg(markers:NetMarker[],size:number):string {
  return markers.map(({kind,text,position})=>{
    const x=position.x+(kind==='vertices'?-size*.65:0),y=position.y+(kind==='vertices'?-size*.65:0);
    const width=labelWidth(text,size);
    const safe=text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const background=kind==='vertices'?'':`<rect x="${-width/2}" y="${-size*.7}" width="${width}" height="${size*1.4}" rx="${size*(kind==='faces'?.65:.2)}" fill="white" stroke="${kind==='faces'?'#243247':'none'}" stroke-width="${size*.08}"/>`;
    return `<g transform="translate(${x} ${y})">${background}<text y="${size*.35}" text-anchor="middle" font-size="${size}" font-family="Arial,sans-serif" font-weight="700" fill="${kind==='edges'?'#1e40af':'#172b4d'}" ${kind==='vertices'?`stroke="white" stroke-width="${size*.28}" paint-order="stroke"`:''}>${safe}</text></g>`;
  }).join('');
}
