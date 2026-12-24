import { describe,it,expect } from 'vitest';
import { Vector3 } from 'three';
import { buildPolyhedronFold,foldedCorners,openBoundaryCount,curvedLidPose } from './net-folding';
import { buildCubeFold,cubeFoldPoses } from './cube-folding';
import { curvedNetPoint,layoutForTarget,solidMetrics,validateNet,type NetTile } from './geometry';

describe('physical polyhedron folds',()=>{
  it('independently enumerates the 35 free hexominoes and finds exactly 11 collision-free closed cube nets',()=>{
    type Cell=[number,number];
    const canonical=(cells:Cell[])=>{
      const forms:string[]=[];
      for(const swap of [false,true]) for(const sx of [-1,1]) for(const sy of [-1,1]) {
        const points=cells.map(([x,y])=>swap?[sx*y,sy*x]:[sx*x,sy*y]);
        const x0=Math.min(...points.map(p=>p[0])),y0=Math.min(...points.map(p=>p[1]));
        forms.push(points.map(([x,y])=>`${x-x0},${y-y0}`).sort().join(';'));
      }
      return forms.sort()[0];
    };
    let shapes=new Map<string,Cell[]>([['0,0',[[0,0]]]]);
    for(let size=2;size<=6;size++) {
      const next=new Map<string,Cell[]>();
      for(const shape of shapes.values())for(const [x,y] of shape)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if(shape.some(([a,b])=>a===x+dx&&b===y+dy))continue;
        const grown:Cell[]=[...shape,[x+dx,y+dy]];next.set(canonical(grown),grown);
      }
      shapes=next;
    }
    expect(shapes.size).toBe(35);
    let closed=0;
    for(const shape of shapes.values()) {
      const panels=buildCubeFold(shape.map(([x,y],i)=>({id:`face-${i}`,color:'#fff',points:[[x*64,y*64],[(x+1)*64,y*64],[(x+1)*64,(y+1)*64],[x*64,(y+1)*64]]})));
      if(openBoundaryCount(panels)!==0||cubeFoldPoses(panels,1).collisions.length)continue;
      closed++;
      // Test the complete travel, not only a cube-shaped final frame.
      for(let frame=0;frame<=100;frame++) {
        const result=cubeFoldPoses(panels,frame/100);
        expect(result.collisions,`${canonical(shape)} at ${frame}%`).toEqual([]);
        expect(result.openJoins).toEqual([]);
      }
      const corners=foldedCorners(panels,1).flat(),vertices:Vector3[]=[];
      corners.forEach(p=>{if(!vertices.some(v=>v.distanceTo(p)<1e-7))vertices.push(p);});
      expect(vertices).toHaveLength(8);
      for(const a of vertices) {
        const distances=vertices.filter(b=>b!==a).map(b=>a.distanceToSquared(b)).sort((x,y)=>x-y);
        expect(distances.map(d=>Math.round(d))).toEqual([4,4,4,8,8,8,12]);
      }
    }
    expect(closed).toBe(11);
  });
  it('closes every allowed integer size: 2 targets × 10 side counts × 10 bases × 10 heights',()=>{
    for(const target of ['prism','pyramid'] as const) for(let n=3;n<=12;n++) for(let base=1;base<=10;base++) for(let height=1;height<=10;height++) {
      const panels=buildPolyhedronFold(target,n,base,height);
      expect(openBoundaryCount(panels),`${target}/${n}/${base}/${height}`).toBe(0);
      expect(cubeFoldPoses(panels,1).collisions).toEqual([]);
    }
  });
  it('folds saved free-build face kits by their actual hinges, even when the root face changes',()=>{
    for(const target of ['prism','pyramid'] as const) {
      const faces=layoutForTarget(target,5,2,3).faces;
      const tiles:NetTile[]=faces.map(face=>{
        const points=face.points!,x=points.reduce((s,p)=>s+p[0],0)/points.length,y=points.reduce((s,p)=>s+p[1],0)/points.length;
        return {id:face.id,sides:points.length,side:Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1]),x:400-y,y:300+x,rotation:Math.PI/2,color:face.color,localPoints:points.map(p=>[p[0]-x,p[1]-y]),role:face.id.startsWith('base')?'base':'side'};
      });
      expect(validateNet(tiles,target,5,2,3).valid).toBe(true);
      const reordered=[...tiles.slice(2),...tiles.slice(0,2)];
      expect(openBoundaryCount(buildPolyhedronFold(target,5,2,3,0,0,reordered))).toBe(0);
      expect(validateNet(tiles,target,5,2,5).valid).toBe(false);
      if(target==='pyramid') {
        const legacy=tiles.map(tile=>tile.role==='side'?{...tile,localPoints:[tile.localPoints![1],tile.localPoints![0],tile.localPoints![2]]}:tile);
        expect(validateNet(legacy,target,5,2,3).valid).toBe(true);
        expect(openBoundaryCount(buildPolyhedronFold(target,5,2,3,0,0,legacy))).toBe(0);
      }
    }
  });
  for(const target of ['prism','pyramid'] as const) for(let sides=3;sides<=12;sides++) {
    it(`${sides}-sided ${target}: rigid faces, fixed hinges, exact closure across aspect ratios`,()=>{
      for(const [base,height] of [[1,10],[2,3],[10,1]]) {
        const panels=buildPolyhedronFold(target,sides,base,height);
        expect(panels.filter(p=>p.parent<0)).toHaveLength(1);
        expect(openBoundaryCount(panels)).toBe(0);
        for(const t of Array.from({length:21},(_,i)=>i/20)) {
          const {poses}=cubeFoldPoses(panels,t),corners=foldedCorners(panels,t);
          expect(cubeFoldPoses(panels,t).collisions,`${target} n=${sides} base=${base} height=${height} t=${t}`).toEqual([]);
          panels.forEach((panel,i)=>{
            panel.points.forEach(([x,y],j)=>{
              const k=(j+1)%panel.points.length;
              expect(corners[i][j].distanceTo(corners[i][k])).toBeCloseTo(Math.hypot(x-panel.points[k][0],y-panel.points[k][1]),8);
            });
            if(panel.parent<0) return;
            for(const sign of [-1,1]) {
              const hinge=panel.hinge.clone().addScaledVector(panel.axis,sign);
              const point=(idx:number)=>hinge.clone().sub(panels[idx].flatPosition).applyQuaternion(poses[idx].quaternion).add(poses[idx].position);
              expect(point(i).distanceTo(point(panel.parent))).toBeLessThan(1e-8);
            }
          });
        }
        const corners=foldedCorners(panels,1), vertices:Vector3[]=[];
        corners.flat().forEach(p=>{if(!vertices.some(v=>v.distanceTo(p)<1e-7)) vertices.push(p);});
        expect(vertices).toHaveLength(target==='prism'?sides*2:sides+1);
        // All faces must bound one solid, not only meet in duplicate planes.
        expect(cubeFoldPoses(panels,1).collisions).toEqual([]);
        const interior=vertices.reduce((s,p)=>s.add(p),new Vector3()).divideScalar(vertices.length);
        let volume=0;
        corners.forEach(face=>{
          for(let j=1;j<face.length-1;j++) volume+=Math.abs(face[0].clone().sub(interior).dot(face[j].clone().sub(interior).cross(face[j+1].clone().sub(interior))))/6;
        });
        expect(volume).toBeCloseTo(solidMetrics(target,sides,base,height).volume,6);
      }
    });
  }
});

describe('developable curved folds',()=>{
  for(const kind of ['cylinder','cone'] as const) {
    it(`${kind} preserves its surface metric and closes the seam`,()=>{
      for(const [radius,height] of [[1,10],[2,3],[10,1]]) {
        const slant=Math.hypot(radius,height);
        for(const t of [0,.1,.35,.6,.7,1]) for(const u of [.1,.35,.7,.9]) {
          const v=.6,delta=1e-6;
          const p=new Vector3(...curvedNetPoint(kind,radius,height,u,v,t));
          const du=new Vector3(...curvedNetPoint(kind,radius,height,u+delta,v,t)).sub(p).divideScalar(delta);
          const dv=new Vector3(...curvedNetPoint(kind,radius,height,u,v+delta,t)).sub(p).divideScalar(delta);
          expect(du.length()).toBeCloseTo(2*Math.PI*radius*(kind==='cone'?v:1),5);
          expect(dv.length()).toBeCloseTo(kind==='cone'?slant:height,5);
          expect(Math.abs(du.dot(dv))/(du.length()*dv.length())).toBeLessThan(1e-5);
        }
        for(const v of [0,.5,1]) expect(new Vector3(...curvedNetPoint(kind,radius,height,0,v,1)).distanceTo(new Vector3(...curvedNetPoint(kind,radius,height,1,v,1)))).toBeLessThan(1e-8);
        for(const top of kind==='cylinder'?[false,true]:[false]) {
          const lid=curvedLidPose(kind,radius,height,1,top);
          const normal=new Vector3(0,0,1).applyQuaternion(lid.quaternion);
          for(let i=0;i<24;i++) {
            const rim=new Vector3(...curvedNetPoint(kind,radius,height,i/24,top?0:1,1)).sub(lid.position);
            expect(rim.length()).toBeCloseTo(radius,8);
            expect(rim.dot(normal)).toBeCloseTo(0,8);
          }
          for(const t of [.7,.75,.8,.85,.9,.95]) {
            const moving=curvedLidPose(kind,radius,height,t,top);
            for(let i=0;i<24;i++) {
              const point=new Vector3(radius*Math.cos(i*Math.PI/12),radius*Math.sin(i*Math.PI/12),0).applyQuaternion(moving.quaternion).add(moving.position);
              // The lid stays outside the solid's base plane until fully shut.
              const sign=kind==='cone'?1:-1;
              expect(sign*point.sub(lid.position).dot(normal)).toBeGreaterThanOrEqual(-1e-8);
            }
          }
        }
      }
    });
    it(`${kind} starts with exactly the same layout as the 2D drawing`,()=>{
      const radius=2,height=3,layout=layoutForTarget(kind,4,radius,height);
      const scale=kind==='cylinder'?24:25;
      const offset=kind==='cylinder'?new Vector3(-Math.PI*radius,height/2,0):new Vector3();
      const points=layout.faces[0].points!;
      const flat=kind==='cylinder'?[[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>curvedNetPoint(kind,radius,height,u,v,0))
        : [[0,0,0],...Array.from({length:41},(_,i)=>curvedNetPoint(kind,radius,height,i/40,1,0))];
      points.forEach(([x,y],i)=>expect(new Vector3(x/scale,-y/scale,0).add(offset).distanceTo(new Vector3(...flat[i]))).toBeLessThan(1e-8));
      layout.faces.slice(1).forEach(face=>{
        const disk=face.circle!,pose=curvedLidPose(kind,radius,height,0,face.id==='top');
        expect(new Vector3(disk.cx/scale,-disk.cy/scale,0).add(offset).distanceTo(pose.position)).toBeLessThan(1e-8);
      });
    });
  }
});
