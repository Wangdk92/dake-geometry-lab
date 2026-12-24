import { describe,expect,it } from 'vitest';
import { Vector3 } from 'three';
import { buildPolyhedronFold,foldedCorners } from './net-folding';
import { curvedMarkers,curvedSvgMarkers,NO_NET_LABELS,polygonMarkers,polyhedronLabels,uniqueMarkers,vertexName } from './net-labels';

const all={vertices:true,edges:true,faces:true};
describe('mathematical naming across unfolding',()=>{
  it('starts with all three kinds off',()=>{
    expect(NO_NET_LABELS).toEqual({vertices:false,edges:false,faces:false});
    expect(curvedMarkers('cone',2,3,.5,NO_NET_LABELS)).toHaveLength(0);
  });
  it('retains 8 vertices, 12 named edges, and 6 faces across all 11 cube nets',()=>{
    for(let index=0;index<11;index++){
      const panels=buildPolyhedronFold('cube',4,2,3,index),labels=polyhedronLabels(panels,true);
      const names=Object.values(labels);
      expect(new Set(names.flatMap(n=>n.vertices)).size).toBe(8);
      expect(new Set(names.flatMap(n=>n.edges)).size).toBe(12);
      expect(names).toHaveLength(6);
      for(const n of names)expect(n.edges).toEqual(n.vertices.map((v,i)=>[v,n.vertices[(i+1)%n.vertices.length]].sort().join('')));
      for(const t of [0,.25,.5,.75,1]) {
        const corners=foldedCorners(panels,t),markers=uniqueMarkers(panels.flatMap((p,i)=>polygonMarkers(corners[i],labels[p.id],all)));
        for(const kind of ['vertices','edges','faces'] as const)expect(new Set(markers.filter(m=>m.kind===kind).map(m=>m.text)).size).toBe(kind==='vertices'?8:kind==='edges'?12:6);
        if(t===1)expect(markers).toHaveLength(26);
      }
    }
  });
  it('assigns face names along the perimeter and covers every supported polyhedron',()=>{
    for(const target of ['prism','pyramid'] as const)for(let n=3;n<=12;n++){
      const labels=Object.values(polyhedronLabels(buildPolyhedronFold(target,n,2,3),true));
      expect(new Set(labels.flatMap(f=>f.vertices)).size).toBe(target==='prism'?2*n:n+1);
      expect(new Set(labels.flatMap(f=>f.edges)).size).toBe(target==='prism'?3*n:2*n);
      expect(labels).toHaveLength(target==='prism'?n+2:n+1);
      labels.forEach(f=>expect(f.face).toBe(`面 ${f.vertices.join('')}`));
    }
  });
  it('does not merge accidental overlap in an invalid trial',()=>{
    const tiles=[0,1].map(i=>({id:String(i),sides:4,side:64,x:200,y:200,rotation:0,color:'#3b82f6'}));
    const labels=Object.values(polyhedronLabels(buildPolyhedronFold('cube',4,2,3,0,0,tiles),false));
    expect(new Set(labels.flatMap(f=>f.vertices)).size).toBe(8);
    expect(vertexName(26)).toBe('AA');
  });
  it('merges coincident labels across decimal-rounding boundaries but preserves separated cut copies',()=>{
    const markers=[.000049999999,.000050000001,.001].map(x=>({kind:'vertices' as const,text:'A',position:new Vector3(x,0,0)}));
    expect(uniqueMarkers(markers)).toHaveLength(2);
    expect(uniqueMarkers([...markers,{kind:'vertices',text:'B',position:markers[0].position}])).toHaveLength(3);
  });
  it('distinguishes circular boundaries from straight edges; cone has only tip S',()=>{
    for(const kind of ['cylinder','cone'] as const){
      const markers=curvedMarkers(kind,2,3,1,all);
      expect(markers.filter(m=>m.kind==='vertices').map(m=>m.text)).toEqual(kind==='cone'?['S']:[]);
      expect(markers.filter(m=>m.kind==='edges').map(m=>m.text).sort()).toEqual(kind==='cone'?['c₁']:['c₁','c₂']);
      expect(markers.filter(m=>m.kind==='faces')).toHaveLength(kind==='cone'?2:3);
      const flat=curvedMarkers(kind,2,3,0,all),svg=curvedSvgMarkers(kind,2,3,all),scale=kind==='cone'?25:24;
      svg.forEach((m,i)=>expect(new Vector3(m.position.x/scale-(kind==='cone'?0:2*Math.PI),(kind==='cone'?0:1.5)-m.position.y/scale,0).distanceTo(flat[i].position)).toBeLessThan(1e-8));
    }
  });
});
