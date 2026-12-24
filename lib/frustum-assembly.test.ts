import {describe,it,expect} from 'vitest';
import {initialDocument,solidMetrics,validateImportedDocument,type PieceInstance} from './geometry';
import {convexFor,connectorsFor,faceSnap,solidFacesCoincide,solidOverlap} from './solid-geometry';
import {makeAssemblyExample} from './solid-examples';
import {solidSurface,unfoldSurface} from './composite-nets';
import {openBoundaryCount,foldedCorners,foldingDisplayFrame} from './net-folding';
import {cubeFoldPoses} from './cube-folding';
import {roundCompositeSheets,roundCompositeSvg} from './round-composite';
const p:PieceInstance={id:'a',kind:'pyramidFrustum',sides:4,base:3,height:4,topBase:1.5,position:[0,0,0],quaternion:[0,0,0,1],color:'#7296e8'};
const volume=(faces:ReturnType<typeof foldedCorners>)=>Math.abs(faces.reduce((sum,f)=>sum+f.slice(1,-1).reduce((s,v,i)=>s+f[0].dot(v.clone().cross(f[i+2]))/6,0),0));
describe('editable frusta and rectangular combinations',()=>{
  it('uses real top and bottom sizes for face matching',()=>{
    const faces=connectorsFor(p);expect(faces).toHaveLength(6);
    const cap={...p,id:'cap',kind:'pyramid' as const,base:1.5};
    const pose=faceSnap(cap,'bottom',p,'top');expect(pose).not.toBeNull();
    const joined={...cap,position:pose!.position,quaternion:pose!.quaternion};
    expect(solidFacesCoincide(joined,'bottom',p,'top')).toBe(true);expect(solidOverlap(p,joined)).toBe(false);
    expect(faceSnap({...cap,base:3},'bottom',p,'top')).toBeNull();
    const shape=convexFor(p);expect(shape.vertices.filter(v=>v.y===2).every(v=>Math.hypot(v.x,v.z)<1.1)).toBe(true);
  });
  it('unfolds a three-part prism/frustum/pyramid and preserves its total volume',()=>{
    const {pieces}=makeAssemblyExample('terrace','test');
    const result=unfoldSurface(solidSurface(pieces));
    expect(result.removedFaces).toBe(4);expect(result.nets.length,result.message).toBeGreaterThan(0);
    const expected=pieces.reduce((sum,p)=>sum+solidMetrics(p.kind,p.sides,p.base,p.height,p).volume,0);
    for(const net of result.nets){
      expect(openBoundaryCount(net.panels)).toBe(0);expect(volume(foldedCorners(net.panels,1))).toBeCloseTo(expected,6);
      const frame=foldingDisplayFrame(net.panels),root=net.panels.findIndex(p=>p.parent<0),before=cubeFoldPoses(net.panels,0).poses[root];
      for(const t of [0,.13,.47,.83,1]){
        const pose=cubeFoldPoses(net.panels,t).poses[root];
        expect(pose.position.clone().add(frame.anchor).multiplyScalar(frame.scale).toArray()).toEqual(before.position.clone().add(frame.anchor).multiplyScalar(frame.scale).toArray());
        expect(pose.quaternion.toArray()).toEqual(before.quaternion.toArray());
      }
    }
  },15000);
  it('connects rectangular cuboids on equal-sized faces and exports decimal dimensions',()=>{
    const a={...p,kind:'cuboid' as const,base:3.5,width:2.25,height:4.5,topBase:undefined};
    const b={...a,id:'b',height:1.25},pose=faceSnap(b,'bottom',a,'top')!;
    const pieces=[a,{...b,position:pose.position,quaternion:pose.quaternion}];
    expect(solidSurface(pieces).removedFaces).toBe(2);
    const copy=validateImportedDocument({...initialDocument(),pieces});
    expect(copy.pieces[0]).toMatchObject({base:3.5,width:2.25,height:4.5});
    expect(solidMetrics(a.kind,a.sides,a.base,a.height,a).volume).toBeCloseTo(3.5*2.25*4.5,8);
  });
  it('develops curved combinations with true arcs and removes only the buried disks',()=>{
    const {pieces}=makeAssemblyExample('round','round');
    for(let variant=0;variant<3;variant++){
      const result=roundCompositeSheets(pieces,variant);
      expect(result.removedFaces).toBe(4);expect(result.faceCount).toBe(4);
      expect(result.sheets.flatMap(s=>s.layout.faces).filter(f=>f.circle)).toHaveLength(1);
      const full=pieces.reduce((sum,p)=>sum+solidMetrics(p.kind,p.sides,p.base,p.height,p).surfaceArea,0);
      expect(result.surfaceArea).toBeCloseTo(full-2*Math.PI*(4+1),8);
      const svg=roundCompositeSvg(result);expect(svg).toContain('<path');expect(svg).not.toContain('NaN');
      const copy=validateImportedDocument({...initialDocument(),pieces});expect(copy.pieces[1].topBase).toBe(1);
    }
  });
});
