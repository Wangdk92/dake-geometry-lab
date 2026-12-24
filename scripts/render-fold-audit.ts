// Deterministic proof sheet rendered from the same positions used by the workbench.
// Usage: bundle with esbuild (platform=node), then pass an absolute output SVG path.
import { writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { Box3,Euler,Quaternion,Vector3 } from 'three';
import { buildPolyhedronFold,foldedCorners,curvedLidPose } from '../lib/net-folding';
import { curvedNetPoint,layoutForTarget } from '../lib/geometry';

const width=1500,height=1120,steps=[0,.35,.7,.85,1];
const q=new Quaternion().setFromEuler(new Euler(-.48,.65,.05));
type Face={points:Vector3[];color:string;outline:boolean};
const frames=(kind:'prism'|'pyramid'|'cylinder'|'cone',t:number):Face[]=>{
  if(kind==='prism'||kind==='pyramid') {
    const panels=buildPolyhedronFold(kind,5,2,3),corners=foldedCorners(panels,t);
    return corners.map((points,i)=>({points,color:panels[i].color,outline:true}));
  }
  const faces:Face[]=[];
  for(let i=0;i<64;i++) for(let j=0;j<8;j++) faces.push({
    points:[[i/64,j/8],[(i+1)/64,j/8],[(i+1)/64,(j+1)/8],[i/64,(j+1)/8]].map(([u,v])=>new Vector3(...curvedNetPoint(kind,2,3,u,v,t))),
    color:layoutForTarget(kind,3,2,3).faces[0].color,outline:false,
  });
  for(const top of kind==='cylinder'?[true,false]:[false]) {
    const pose=curvedLidPose(kind,2,3,t,top);
    faces.push({points:Array.from({length:64},(_,i)=>new Vector3(2*Math.cos(i*Math.PI/32),2*Math.sin(i*Math.PI/32),0).applyQuaternion(pose.quaternion).add(pose.position)),color:layoutForTarget(kind,3,2,3).faces[kind==='cone'||top?1:2].color,outline:true});
  }
  return faces;
};
let body='<rect width="1500" height="1120" fill="#f5f7fb"/><text x="28" y="36" font-family="sans-serif" font-size="22" font-weight="600" fill="#172b4d">Folding geometry audit · fixed face size · shared edges stay connected</text>';
(['prism','pyramid','cylinder','cone'] as const).forEach((kind,row)=>{
  const states=steps.map(t=>frames(kind,t).map(face=>({...face,points:face.points.map(p=>p.applyQuaternion(q))})));
  const scale=Math.min(...states.map(faces=>{
    const size=new Box3().setFromPoints(faces.flatMap(f=>f.points)).getSize(new Vector3());
    return Math.min(256/size.x,190/size.y);
  }));
  states.forEach((faces,col)=>{
    const x=col*300,y=58+row*263;
    body+=`<rect x="${x+8}" y="${y}" width="284" height="250" rx="12" fill="white" stroke="#dce3ed"/><text x="${x+22}" y="${y+25}" font-family="sans-serif" font-size="15" fill="#334155">${kind} · ${Math.round(steps[col]*100)}%</text>`;
    const center=new Box3().setFromPoints(faces.flatMap(f=>f.points)).getCenter(new Vector3());
    faces.sort((a,b)=>a.points.reduce((s,p)=>s+p.z,0)/a.points.length-b.points.reduce((s,p)=>s+p.z,0)/b.points.length);
    faces.forEach(face=>{
      const points=face.points.map(p=>`${(x+150+(p.x-center.x)*scale).toFixed(2)},${(y+139-(p.y-center.y)*scale).toFixed(2)}`).join(' ');
      body+=`<polygon points="${points}" fill="${face.color}" stroke="${face.outline?'#243247':face.color}" stroke-width="${face.outline?1.6:.4}"/>`;
    });
  });
});
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
const output=process.argv[2];
if(!output || !isAbsolute(output) || !output.toLowerCase().endsWith('.svg')) throw new Error('Supply an absolute output SVG path.');
writeFileSync(output,svg,'utf8');
console.log(output);
