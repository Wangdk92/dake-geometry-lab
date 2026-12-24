import {Vector3} from 'three';
import {buildCubeFold,cubeFoldPoses} from './cube-folding';
import {unfoldSurface,type CompositeNet,type SurfaceFace} from './composite-nets';
import {foldedCorners,openBoundaryCount} from './net-folding';
import {parsePolyhedronData,type PolyhedronData} from './polyhedron-data';
import {FACE_COLORS} from './geometry';
import {vertexName,type NetLabelMap} from './net-labels';

/** Closed, convex polyhedra with convex planar faces. Concave inputs are rejected,
 * rather than silently replacing a notch with its convex hull. */
export function polyhedronSurface(input:PolyhedronData){
  const data=parsePolyhedronData(input),v=data.vertices.map(p=>new Vector3(...p));
  const paper=data.surfaceMode==='paper',center=v.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(v.length);
  const span=Math.max(...v.map(p=>p.distanceTo(center))),eps=Math.max(1e-7,span*1e-6);
  if(span<.001)throw new Error('多面体过小或退化。');
  for(let i=0;i<v.length;i++)for(let j=0;j<i;j++)if(v[i].distanceTo(v[j])<eps)throw new Error('多面体有重复顶点。');
  const edges=new Map<string,number[]>(),used=new Set<number>();
  const faces:SurfaceFace[]=data.faces.map((f,index)=>{
    const points=f.vertices.map(i=>v[i].clone()),normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
    if(normal.length()<eps*eps)throw new Error('面上有退化的边或共线顶点。');normal.normalize();
    if(points.some(p=>Math.abs(p.clone().sub(points[0]).dot(normal))>eps))throw new Error('一个面上的顶点不共面，请核对切口位置。');
    if(paper){
      const p=f.points!,area=p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0);
      if(Math.abs(area)<eps*eps)throw new Error('纸面展开退化。');
      // The printed side is +Z in the folding engine (paper Y points down).
      if(area>0)normal.negate();
    }else if(normal.dot(points[0].clone().sub(center))<0)normal.negate();
    if(!paper&&v.some(p=>p.clone().sub(points[0]).dot(normal)>eps))throw new Error('目前自动展开支持凸多面体；凹口需提供完整原题展开图，不能自动补成凸形。');
    // Preserve vertex order for labels. Reject concave, crossing and collinear face loops.
    const winding=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[1])).dot(normal);
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      if(b.distanceTo(a)<eps||points.some((p,j)=>j!==i&&j!==(i+1)%points.length&&b.clone().sub(a).cross(p.clone().sub(a)).dot(normal)*winding<=eps*eps))throw new Error('面顶点须按凸多边形周界顺序排列。');
      const u=f.vertices[i],w=f.vertices[(i+1)%points.length];used.add(u);
      // A paper face may meet two smaller edges along one side (the step in Q41).
      const direction=b.clone().sub(a),length2=direction.lengthSq();
      const cuts=paper?v.map((p,j)=>({j,t:p.clone().sub(a).dot(direction)/length2})).filter(({j,t})=>t>=-eps&&t<=1+eps&&v[j].distanceTo(a.clone().addScaledVector(direction,t))<eps).sort((a,b)=>a.t-b.t).map(c=>c.j):[u,w];
      for(let k=0;k<cuts.length-1;k++){const key=[cuts[k],cuts[k+1]].sort((a,b)=>a-b).join(':');edges.set(key,[...(edges.get(key)??[]),index]);}
    }
    return {id:f.id,points,normal,color:FACE_COLORS[index%FACE_COLORS.length]};
  });
  const boundaryEdgeCount=[...edges.values()].filter(e=>e.length===1).length;
  if(used.size!==v.length||[...edges.values()].some(e=>e.length>2)||(!data.allowOpen&&(boundaryEdgeCount||v.length-edges.size+faces.length!==2)))throw new Error('多面体没有闭合：每条棱必须恰好连接两个面；原题确有开口时需明确标记。');
  const visited=new Set([0]);for(let again=true;again;){again=false;for(const pair of edges.values()){if(pair.length!==2)continue;const [a,b]=pair;if(visited.has(a)!==visited.has(b)){visited.add(a);visited.add(b);again=true;}}}
  if(visited.size!==faces.length)throw new Error('多面体含有分离的外壳。');
  let volume=0;for(const f of faces)for(let i=1;i<f.points.length-1;i++)volume+=Math.abs(f.points[0].clone().sub(center).dot(f.points[i].clone().sub(center).cross(f.points[i+1].clone().sub(center))))/6;
  if(volume<eps*span*span)throw new Error('多面体没有有效体积。');
  return {data,faces,removedFaces:0,edgeCount:edges.size,boundaryEdgeCount};
}

export function buildProblemNets(input:PolyhedronData):CompositeNet[]{
  const surface=polyhedronSurface(input),data=surface.data;
  if(!data.faces[0].points){
    const result=unfoldSurface(surface,2);
    if(!result.nets.length)throw new Error('暂未找到不重叠的展开方案；请调整示意尺寸或提供原题展开图。这不代表数学上不能展开。');
    return result.nets;
  }
  for(const f of data.faces)for(let i=0;i<f.vertices.length;i++)for(let j=i+1;j<f.vertices.length;j++){
    const distance=new Vector3(...data.vertices[f.vertices[i]]).distanceTo(new Vector3(...data.vertices[f.vertices[j]]));
    if(Math.abs(distance-Math.hypot(f.points![i][0]-f.points![j][0],f.points![i][1]-f.points![j][1]))>Math.max(.0001,distance*.001))throw new Error('原题展开面尺寸与立体不符，请核对顶点对应和长度。');
  }
  const faces=data.faces.map((f,i)=>({id:f.id,color:FACE_COLORS[i%FACE_COLORS.length],points:f.points!}));
  const panels=buildCubeFold(faces,{edgeLength:surface.faces[0].points[0].distanceTo(surface.faces[0].points[1]),angleForJoin:(a,b)=>Math.acos(Math.max(-1,Math.min(1,surface.faces[a].normal.dot(surface.faces[b].normal))))});
  if(data.surfaceMode==='paper')for(const panel of panels){
    if(panel.parent<0)continue;
    const parent=data.faces.find(f=>f.id===panels[panel.parent].id)!,child=data.faces.find(f=>f.id===panel.id)!;
    const shared=parent.vertices.filter((id,i)=>child.vertices.some((j,k)=>j===id&&Math.hypot(parent.points![i][0]-child.points![k][0],parent.points![i][1]-child.points![k][1])<1e-6));
    if(shared.length!==2)throw new Error('纸面铰链必须与两个真实公共顶点对应。');
    const [a,b]=shared,pa=parent.points![parent.vertices.indexOf(a)],pb=parent.points![parent.vertices.indexOf(b)],flatAxis=new Vector3(pb[0]-pa[0],pa[1]-pb[1],0);
    const axis=new Vector3(...data.vertices[b]).sub(new Vector3(...data.vertices[a])).normalize();if(flatAxis.dot(panel.axis)<0)axis.negate();
    const na=surface.faces.find(f=>f.id===parent.id)!.normal,nb=surface.faces.find(f=>f.id===child.id)!.normal;
    panel.foldAngle=Math.atan2(axis.dot(na.clone().cross(nb)),na.dot(nb));
  }
  if(panels.filter(p=>p.parent<0).length!==1||(!data.allowOpen&&openBoundaryCount(panels))||cubeFoldPoses(panels,0).collisions.length||cubeFoldPoses(panels,1).collisions.length)throw new Error('这张展开图与给定多面体不一致，请核对共享边和重叠。');
  const corners=foldedCorners(panels,1),positions=new Map<number,Vector3>();
  panels.forEach((p,i)=>data.faces.find(f=>f.id===p.id)!.vertices.forEach((id,j)=>{const previous=positions.get(id);if(previous&&previous.distanceTo(corners[i][j])>.0001)throw new Error('展开图顶点的对应关系与折叠结果不一致。');positions.set(id,corners[i][j]);}));
  for(let i=1;i<20;i++)if(cubeFoldPoses(panels,i/20).collisions.length)throw new Error('当前同时折叠路径会相交，需要换展开方式或分步折叠。');
  const points=faces.flatMap(f=>f.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(w,h)*.12;
  return [{panels,faces,viewBox:[x-pad,y-pad,w+2*pad,h+2*pad]}];
}
/** Original numbers on paper and letters on the solid stay separate. */
export function problemDisplayLabels(data:PolyhedronData,side:'paper'|'solid',all=false):NetLabelMap {
  const canonical=problemFaceLabels(data);
  const separateSolidMarks=data.faces.some(f=>f.solidEdgeLabels?.some(Boolean));
  return Object.fromEntries(data.faces.map(f=>[f.id,{
    face:f.label||(all?canonical[f.id].face:''),
    vertices:f.vertices.map((v,i)=>data.vertexLabels?.[v]||(all?canonical[f.id].vertices[i]:'')),
    edges:f.vertices.map((_,i)=>(side==='solid'&&separateSolidMarks?f.solidEdgeLabels:f.edgeLabels)?.[i]||(all?canonical[f.id].edges[i]:'')),
  }]));
}
export function problemEdgeQuestions(data:PolyhedronData){
  const canonical=problemFaceLabels(data),letters=new Map<string,Set<string>>(),key=(a:number,b:number)=>[a,b].sort((x,y)=>x-y).join(':');
  for(const f of data.faces)f.vertices.forEach((v,i)=>{const name=f.solidEdgeLabels?.[i];if(name){const id=key(v,f.vertices[(i+1)%f.vertices.length]),values=letters.get(id)??new Set<string>();values.add(name);letters.set(id,values);}});
  const questions=new Map<string,{number:string;trackingLabel:string;letters:string[]}>();
  for(const f of data.faces)f.vertices.forEach((v,i)=>{const number=f.edgeLabels?.[i];if(number&&/^\d+$/.test(number))questions.set(number,{number,trackingLabel:canonical[f.id].edges[i],letters:[...(letters.get(key(v,f.vertices[(i+1)%f.vertices.length]))??[])]});});
  return [...questions.values()].sort((a,b)=>Number(a.number)-Number(b.number));
}
export function problemFaceLabels(data:PolyhedronData):NetLabelMap {
  const names=data.vertices.map((_,i)=>data.vertexLabels?.[i]||vertexName(i));
  const aliases=new Map<string,Set<string>>(),key=(a:number,b:number)=>[a,b].sort((x,y)=>x-y).join(':');
  for(const f of data.faces)f.vertices.forEach((v,i)=>{const name=f.edgeLabels?.[i];if(name){const k=key(v,f.vertices[(i+1)%f.vertices.length]),values=aliases.get(k)??new Set();values.add(name);aliases.set(k,values);}});
  return Object.fromEntries(data.faces.map(f=>[f.id,{face:f.label||`面 ${f.vertices.map(i=>names[i]).join('')}`,vertices:f.vertices.map(i=>names[i]),edges:f.vertices.map((v,i)=>[...(aliases.get(key(v,f.vertices[(i+1)%f.vertices.length]))??[[names[v],names[f.vertices[(i+1)%f.vertices.length]]].sort().join('')])].join(' / '))}]));
}

/** A real corner cut: 10 vertices, 15 edges, 7 faces, including a new triangle. */
export function cornerCutExample():PolyhedronData {
  return {vertices:[[0,0,0],[3,0,0],[3,2,0],[0,2,0],[0,0,2],[3,0,2],[0,2,2],[3,2,1],[3,1,2],[2,2,2]],vertexLabels:['A','B','C','D','E','F','G','P','Q','R'],faces:[
    {id:'bottom',label:'底面',vertices:[0,3,2,1]},
    {id:'front',label:'前面',vertices:[0,1,5,4]},
    {id:'left',label:'左面',vertices:[0,4,6,3]},
    {id:'right',label:'右面',vertices:[1,2,7,8,5]},
    {id:'back',label:'后面',vertices:[3,6,9,7,2]},
    {id:'top',label:'上面',vertices:[4,5,8,9,6]},
    {id:'cut',label:'切面 PQR',vertices:[7,9,8]},
  ]};
}
