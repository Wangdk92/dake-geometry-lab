import {describe,it,expect} from 'vitest';
import {initialDocument,layoutForTarget,validateImportedDocument,type NetTarget} from './geometry';
import {parsePhotoPlan,parsePhotoText,photoPlanLink,photoPlanFromHash,preparePhotoPlan,type PhotoPlan} from './photo-geometry';
import {buildPolyhedronFold} from './net-folding';

function fromLayout(target:NetTarget,index=0):PhotoPlan{
  const sides=target==='prism'?3:4,base=2,height=3,width=4,topBase=1;
  const scale=['cube','cuboid'].includes(target)?36:target==='prism'?54/base:target==='pyramid'?64/base:40;
  const faces=layoutForTarget(target,sides,base,height,index,0,{width,topBase}).faces.map(f=>({id:f.id,label:f.id,role:(f.id==='base-top'?'top':f.id.startsWith('base')?'base':'side') as 'base'|'top'|'side',points:f.points!.map(([x,y]):[number,number]=>[x/scale,y/scale])}));
  return {version:1,title:'原图',source:'net',target,sides,base,height,width,topBase,dimensionsSource:'marked',confidence:'high',notes:[],faces,parts:[]};
}
describe('photo diagrams become real folding geometry',()=>{
  it('preserves each of the eleven cube layouts and its face marks through save/import',()=>{
    for(let i=0;i<11;i++){
      const result=preparePhotoPlan(parsePhotoPlan(fromLayout('cube',i)),initialDocument());
      expect(result.foldable).toBe(true);expect(result.document.net.freeBuild).toBe(true);
      const restored=validateImportedDocument(JSON.parse(JSON.stringify(result.document)));
      expect(restored.net.photo?.labels).toEqual(result.document.net.photo?.labels);
      expect(restored.net.tiles.map(t=>t.id)).toEqual(fromLayout('cube',i).faces.map(f=>f.id));
    }
  });
  it.each(['cuboid','prism','pyramid','pyramidFrustum'] as NetTarget[])('reconstructs an exact %s net without replacing its adjacency',target=>{
    const p=fromLayout(target),r=preparePhotoPlan(p,initialDocument());expect(r.foldable).toBe(true);expect(r.document.net.tiles.length).toBe(p.faces.length);
  });
  it('keeps real lengths when the first photographed edge is not the cuboid base length',()=>{
    const plan=fromLayout('cuboid');
    const index=plan.faces.findIndex(f=>Math.abs(Math.hypot(f.points[1][0]-f.points[0][0],f.points[1][1]-f.points[0][1])-plan.base)>.1);
    expect(index).toBeGreaterThanOrEqual(0);plan.faces.unshift(...plan.faces.splice(index,1));
    const {net}=preparePhotoPlan(plan,initialDocument()).document,panels=buildPolyhedronFold('cuboid',net.sides,net.base,net.height,0,0,net.tiles,{...net,paperUnit:net.photo?.paperUnit});
    panels.forEach(p=>{const expected=plan.faces.find(f=>f.id===p.id)!.points;expect(Math.hypot(p.points[1][0]-p.points[0][0],p.points[1][1]-p.points[0][1])).toBeCloseTo(Math.hypot(expected[1][0]-expected[0][0],expected[1][1]-expected[0][1]),6);});
  });
  it('rejects missing faces, warped polygons, incompatible sizes and unsupported input',()=>{
    const plan=fromLayout('cube');expect(()=>preparePhotoPlan({...plan,faces:plan.faces.slice(1)},initialDocument())).toThrow('数量');
    const broken=structuredClone(plan);broken.faces[0].points[0][0]+=.4;expect(()=>preparePhotoPlan(broken,initialDocument())).toThrow('尺寸');
    expect(()=>parsePhotoPlan({...plan,target:'mystery'})).toThrow('类型');
    expect(()=>parsePhotoPlan({...plan,base:Infinity})).toThrow();
    expect(()=>parsePhotoText('not json')).toThrow('JSON');
  });
  it('keeps a nonfoldable six-square question as a clearly flagged experiment',()=>{
    const plan=fromLayout('cube');plan.faces=Array.from({length:6},(_,i)=>({id:`f${i}`,label:String(i),role:'side',points:[[i*2,0],[i*2+2,0],[i*2+2,2],[i*2,2]]}));
    const r=preparePhotoPlan(plan,initialDocument());expect(r.foldable).toBe(false);expect(r.warnings.join('')).toContain('不能完全闭合');expect(r.document.net.tiles).toHaveLength(6);
  });
  it('does not manufacture a matching net for a solid-only photo or a curved net',()=>{
    for(const source of ['solid','net'] as const){const r=preparePhotoPlan({...fromLayout('cube'),target:'frustum',source,faces:[],dimensionsSource:'relative'},initialDocument());expect(r.document.net.photo?.mode).toBe('representative');expect(r.warnings.join('')).toContain('相对比例');expect(r.document.net.target).toBe('frustum');}
  });
  it('appends a real three-part combination and preserves earlier work',()=>{
    const current=initialDocument(),common={sides:4,base:2,height:3,width:2,topBase:1};
    const plan:PhotoPlan={...fromLayout('cube'),target:'combination',source:'solid',faces:[],parts:[{...common,target:'prism',parent:-1,parentFace:'',ownFace:''},{...common,target:'pyramidFrustum',height:1.5,parent:0,parentFace:'top',ownFace:'bottom'},{...common,target:'pyramid',base:1,height:1.5,parent:1,parentFace:'top',ownFace:'bottom'}]};
    const one=preparePhotoPlan(plan,current,'first'),two=preparePhotoPlan(plan,one.document,'second');
    expect(two.document.pieces).toHaveLength(current.pieces.length+6);expect(two.document.cubes).toEqual(current.cubes);expect(two.document.connections).toHaveLength(4);expect(two.document.netSource).toBe('solids');
  });
  it('round-trips a reviewed geometry link without a photograph or an executable payload',()=>{
    const plan=fromLayout('cube'),link=photoPlanLink('https://geometry.example',plan);
    expect(photoPlanFromHash(new URL(link).hash)).toEqual(plan);expect(link).not.toContain('data:image');
    expect(photoPlanFromHash('#anything')).toBeNull();expect(()=>photoPlanFromHash('#geometry=%E0')).toThrow('不完整');
  });
});
