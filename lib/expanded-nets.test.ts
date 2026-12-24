import { describe,it,expect } from 'vitest';
import { Vector3 } from 'three';
import { layoutForTarget,curvedNetPoint,initialDocument,validateImportedDocument,type NetDimensions } from './geometry';
import { buildPolyhedronFold,openBoundaryCount,foldedCorners,curvedLidPose,netVariantAvailable } from './net-folding';
import { cubeFoldPoses } from './cube-folding';

const volume=(faces:Vector3[][])=>{
  const all=faces.flat(),center=all.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(all.length);
  return faces.reduce((sum,face)=>sum+face.slice(1,-1).reduce((sum,p,i)=>sum+Math.abs(face[0].clone().sub(center).dot(p.clone().sub(center).cross(face[i+2].clone().sub(center))))/6,0),0);
};
describe('custom common solid nets',()=>{
  it('all 11 cuboid layouts close to the requested independent length, width and height',()=>{
    for(let index=0;index<11;index++)for(const [base,width,height] of [[4,2,3],[.5,7.3,1.2],[12,1,20]]) {
      const panels=buildPolyhedronFold('cuboid',4,base,height,index,0,undefined,{width});
      expect(openBoundaryCount(panels)).toBe(0);
      expect(volume(foldedCorners(panels,1))).toBeCloseTo(base*width*height,6);
      for(const t of [0,.25,.5,.75,1])expect(cubeFoldPoses(panels,t).collisions,`box ${index}/${base}/${width}/${height} @${t}`).toEqual([]);
    }
  });
  it('pyramid and prism alternatives close, without intersection during folding',()=>{
    for(const target of ['prism','pyramid'] as const)for(const n of [3,4,5,6,12])for(const variant of [0,1,2])for(const [base,height] of [[2,3],[.3,12],[12,.3]]) {
      const panels=buildPolyhedronFold(target,n,base,height,0,0,undefined,{layoutVariant:variant});
      expect(openBoundaryCount(panels),`${target}/${n}/${variant}/${base}/${height}`).toBe(0);
      for(const t of [0,.25,.5,.75,1])expect(cubeFoldPoses(panels,t).collisions,`${target}/${n}/${variant}/${base}/${height} @${t}`).toEqual([]);
    }
  });
  it('regular pyramid frusta preserve trapezoids, have the correct volume and close',()=>{
    for(const n of Array.from({length:10},(_,i)=>i+3))for(const variant of [0,1,2])for(const [base,topBase,height] of [[4,2,3],[4,3.9,.1],[.4,.1,20],[10,.1,.2],[.2,.1,.1],[30,29.9,30],[30,.1,.1],[.2,.1,30]]) {
      const params={topBase,layoutVariant:variant};
      const panels=buildPolyhedronFold('pyramidFrustum',n,base,height,0,0,undefined,params);
      expect(openBoundaryCount(panels),`frustum/${n}/${variant}/${base}/${topBase}/${height}`).toBe(0);
      const a=n*base*base/(4*Math.tan(Math.PI/n)),b=n*topBase*topBase/(4*Math.tan(Math.PI/n));
      expect(volume(foldedCorners(panels,1))).toBeCloseTo(height*(a+b+Math.sqrt(a*b))/3,5);
      const available=netVariantAvailable('pyramidFrustum',n,base,height,params);
      if(variant===0 || base===4&&topBase===2)expect(available).toBe(true);
      if(!available)continue;
      for(const t of Array.from({length:81},(_,i)=>i/80))expect(cubeFoldPoses(panels,t).collisions,`frustum/${n}/${variant}/${base}/${topBase}/${height} @${t}`).toEqual([]);
    }
  });
  it('round frusta preserve both circumferences and slant height while bending; every lid closes on its own rim',()=>{
    for(const kind of ['cylinder','cone','frustum'] as const)for(const [base,topBase,height] of [[4,2,3],[4,3.9,.1],[.4,.1,20],[10,.1,.2]])for(const variant of [0,1,2]) {
      const dimensions:NetDimensions={topBase,layoutVariant:variant};
      for(const t of [0,.2,.5,.7,1])for(const v of [.2,.8]) {
        const u=.3,d=1e-6,p=new Vector3(...curvedNetPoint(kind,base,height,u,v,t,topBase));
        const du=new Vector3(...curvedNetPoint(kind,base,height,u+d,v,t,topBase)).sub(p).divideScalar(d);
        const dv=new Vector3(...curvedNetPoint(kind,base,height,u,v+d,t,topBase)).sub(p).divideScalar(d);
        const small=kind==='cylinder'?base:kind==='cone'?0:topBase;
        expect(du.length()).toBeCloseTo(2*Math.PI*(small+(base-small)*v),4);
        expect(dv.length()).toBeCloseTo(Math.hypot(base-small,height),4);
      }
      for(const top of kind==='cone'?[false]:[true,false]) {
        const lid=curvedLidPose(kind,base,height,1,top,dimensions),normal=new Vector3(0,0,1).applyQuaternion(lid.quaternion);
        for(let i=0;i<24;i++) {
          const point=new Vector3(...curvedNetPoint(kind,base,height,i/24,top?0:1,1,topBase)).sub(lid.position);
          expect(point.length()).toBeCloseTo(top&&kind==='frustum'?topBase:base,7);
          expect(point.dot(normal)).toBeCloseTo(0,7);
        }
        const layout=layoutForTarget(kind,4,base,height,0,0,dimensions),face=layout.faces.find(f=>f.id===(kind==='cone'?'base':top?'top':'bottom'))!;
        const pose=curvedLidPose(kind,base,height,0,top,dimensions),scale=kind==='cylinder'?24:25;
        const offsetY=kind==='cylinder'?height/2:kind==='cone'?0:Math.hypot(base-topBase,height)*(topBase/(base-topBase)+.5);
        expect(new Vector3(face.circle!.cx/scale-(kind==='cylinder'?Math.PI*base:0),offsetY-face.circle!.cy/scale,0).distanceTo(pose.position)).toBeLessThan(1e-7);
      }
    }
  });
  it('loads old projects and preserves new decimal dimensions during export/import',()=>{
    const old=initialDocument();delete old.net.width;delete old.net.topBase;delete old.net.layoutVariant;
    expect(validateImportedDocument(old).net.width).toBe(3);
    const doc=initialDocument();doc.net={...doc.net,target:'frustum',base:4.2,topBase:1.7,height:5.3,layoutVariant:2};
    expect(validateImportedDocument(JSON.parse(JSON.stringify(doc))).net).toEqual(doc.net);
    doc.net.topBase=doc.net.base;expect(()=>validateImportedDocument(doc)).toThrow('下底');
  });
});
