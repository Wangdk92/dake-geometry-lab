import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {cubeSurface,solidSurface,unfoldSurface} from './composite-nets';
import {cubeFoldPoses} from './cube-folding';
import {openBoundaryCount,foldedCorners} from './net-folding';
import {faceSnap} from './solid-geometry';
import type {PieceInstance} from './geometry';
const volume=(panels:Parameters<typeof foldedCorners>[0])=>Math.abs(foldedCorners(panels,1).reduce((s,face)=>s+face.slice(1,-1).reduce((n,p,i)=>n+face[0].dot(p.clone().cross(face[i+2]))/6,0),0));

describe('whole exterior unfolding',()=>{
  for(const cells of [[[0,0,0]],[[0,0,0],[1,0,0]],[[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]])it(`unfolds ${cells.length} unit cubes without internal faces or hinge gaps`,()=>{
    const surface=cubeSurface(cells.map(([x,y,z])=>({x,y,z,color:'#000000'}))),result=unfoldSurface(surface);
    expect(result.nets.length,result.message).toBeGreaterThan(0);
    expect(result.removedFaces).toBe(cells.length===1?0:(cells.length-1)*2);
    for(const net of result.nets){
      expect(openBoundaryCount(net.panels)).toBe(0);
      expect(volume(net.panels)).toBeCloseTo(cells.length,7);
      expect(new Set(net.panels.map(p=>p.color)).size).toBe(net.panels.length);
      for(let step=0;step<=80;step++){
        const {poses,collisions}=cubeFoldPoses(net.panels,step/80);expect(collisions,`step ${step}`).toEqual([]);
        net.panels.forEach((p,i)=>{if(p.parent<0)return;
          for(const hinge of p.joins[0].endpoints){const a=hinge.clone().sub(p.flatPosition).applyQuaternion(poses[i].quaternion).add(poses[i].position),parent=net.panels[p.parent];
            const b=hinge.clone().sub(parent.flatPosition).applyQuaternion(poses[p.parent].quaternion).add(poses[p.parent].position);expect(a.distanceTo(b)).toBeLessThan(1e-7);}
        });
      }
    }
  });
  it('unfolds a square prism with pyramids on BOTH ends as one closed exterior',()=>{
    const prism:PieceInstance={id:'body',kind:'prism',sides:4,base:2,height:3,position:[0,0,0],quaternion:[0,0,0,1],color:'#111111'};
    const pyramid:PieceInstance={...prism,id:'top',kind:'pyramid',height:2};
    const top=faceSnap(pyramid,'bottom',prism,'top')!,bottom=faceSnap({...pyramid,id:'bottom'},'bottom',prism,'bottom')!;
    const result=unfoldSurface(solidSurface([prism,{...pyramid,position:top.position,quaternion:top.quaternion},{...pyramid,id:'bottom',position:bottom.position,quaternion:bottom.quaternion}]));
    expect(result.removedFaces).toBe(4);expect(result.faceCount).toBe(12);expect(result.nets.length,result.message).toBe(2);
    for(const net of result.nets){expect(openBoundaryCount(net.panels)).toBe(0);expect(volume(net.panels)).toBeCloseTo(12+16/3,7);}
  });
  it('rejects disconnected shells and nonmanifold edge-only contact',()=>{
    for(const x of [1,3]){
      const result=unfoldSurface(cubeSurface([{x:0,y:0,z:0,color:'#000000'},{x,y:1,z:0,color:'#000000'}]));
      expect(result.nets).toEqual([]);expect(result.message).toMatch(/贴合|连成/);
    }
  });
  for(const kind of ['prism','pyramid'] as const)it(`unfolds two freely connected ${kind}s outside the demonstration`,()=>{
    const a:PieceInstance={id:'a',kind,sides:kind==='prism'?4:3,base:2,height:3,position:[0,0,0],quaternion:[0,0,0,1],color:'#111111'};
    const b={...a,id:'b'},movingFace=kind==='prism'?'side-0':'bottom',targetFace=kind==='prism'?'side-2':'bottom';
    const pose=faceSnap(b,movingFace,a,targetFace)!;
    const result=unfoldSurface(solidSurface([a,{...b,position:pose.position,quaternion:pose.quaternion}]));
    expect(result.removedFaces).toBe(2);expect(result.nets.length,result.message).toBeGreaterThan(0);
    for(const net of result.nets){
      expect(openBoundaryCount(net.panels)).toBe(0);
      for(let step=0;step<=40;step++)expect(cubeFoldPoses(net.panels,step/40).collisions).toEqual([]);
    }
  });
});
