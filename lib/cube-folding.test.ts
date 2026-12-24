import { describe, expect, it } from 'vitest';
import { Box3, Quaternion, Vector3 } from 'three';
import { buildCubeFold, cubeFoldPoses, panelsIntersect } from './cube-folding';
import { CUBE_NETS, layoutForTarget } from './geometry';

describe('all 11 cube nets fold along connected hinges', () => {
  it('preserves all eleven solutions in all four paper orientations',()=>{
    CUBE_NETS.forEach((_,index)=>[0,1,2,3].forEach(rotation=>{
      const panels=buildCubeFold(layoutForTarget('cube',4,2,2,index,rotation).faces);
      const folded=cubeFoldPoses(panels,1);
      expect(folded.span).toBeCloseTo(2,8);
      expect(folded.collisions).toEqual([]);
      expect(folded.openJoins).toEqual([]);
    }));
  });

  it('folds an invalid six-square strip and identifies overlapping faces',()=>{
    const faces=Array.from({length:6},(_,i)=>({id:`s${i}`,color:'#fff',points:[[i*64,0],[i*64+64,0],[i*64+64,64],[i*64,64]] as [number,number][]}));
    const panels=buildCubeFold(faces);
    expect(panels).toHaveLength(6);
    expect(cubeFoldPoses(panels,0).collisions).toEqual([]);
    expect(cubeFoldPoses(panels,.5).poses.some(p=>Math.abs(p.position.z)>0.1)).toBe(true);
    expect(cubeFoldPoses(panels,1).collisions.length).toBeGreaterThan(0);
  });

  it('does not invent hinges between nearby disconnected squares',()=>{
    const faces=[0,65].map((x,i)=>({id:`s${i}`,color:'#fff',points:[[x,0],[x+64,0],[x+64,64],[x,64]] as [number,number][]}));
    const panels=buildCubeFold(faces);
    expect(panels.filter(p=>p.parent===-1)).toHaveLength(2);
    expect(cubeFoldPoses(panels,1).poses.map(p=>p.position.toArray())).toEqual(cubeFoldPoses(panels,0).poses.map(p=>p.position.toArray()));
    expect(buildCubeFold([])).toEqual([]);
  });

  it('makes incompatible cycle seams explicit instead of silently keeping them connected',()=>{
    const faces=Array.from({length:6},(_,i)=>{
      const x=(i%3)*64,y=Math.floor(i/3)*64;
      return {id:`s${i}`,color:'#fff',points:[[x,y],[x+64,y],[x+64,y+64],[x,y+64]] as [number,number][]};
    });
    const panels=buildCubeFold(faces);
    expect(cubeFoldPoses(panels,0).openJoins).toEqual([]);
    expect(cubeFoldPoses(panels,.5).openJoins.length).toBeGreaterThan(0);
  });
  CUBE_NETS.forEach((_, index) => {
    it(`keeps shared edge endpoints together and closes net ${index + 1}`, () => {
      const panels = buildCubeFold(layoutForTarget('cube', 4, 2, 2, index).faces);
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        const { poses } = cubeFoldPoses(panels, progress);
        panels.forEach((panel, child) => {
          if (panel.parent < 0) return;
          for (const sign of [-1, 1]) {
            const endpoint = panel.hinge.clone().addScaledVector(panel.axis, sign);
            const fromParent = endpoint.clone().sub(panels[panel.parent].flatPosition).applyQuaternion(poses[panel.parent].quaternion).add(poses[panel.parent].position);
            const fromChild = endpoint.clone().sub(panel.flatPosition).applyQuaternion(poses[child].quaternion).add(poses[child].position);
            expect(fromParent.distanceTo(fromChild)).toBeLessThan(1e-9);
          }
        });
        if (progress === 1) {
          const corners = panels.flatMap((panel, i) => panel.points.map(([x, y]) => new Vector3(x, y, 0).applyQuaternion(poses[i].quaternion).add(poses[i].position)));
          const size = new Box3().setFromPoints(corners).getSize(new Vector3());
          size.toArray().forEach((value) => expect(value).toBeCloseTo(2, 8));
          const normals = poses.map((pose) => new Vector3(0, 0, 1).applyQuaternion(pose.quaternion).toArray().map(Math.round).join(','));
          expect(new Set(normals).size).toBe(6);
        }
      }
    });
  });

  it('actually uses different flat layouts for different selected net indices', () => {
    const layouts = CUBE_NETS.map((_, index) => buildCubeFold(layoutForTarget('cube', 4, 2, 2, index).faces).map((panel) => panel.flatPosition.toArray().map(Math.round).join(',')).sort().join(';'));
    expect(new Set(layouts).size).toBe(11);
  });
});

describe('independent face intersection cases',()=>{
  const horizontal=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]].map(p=>new Vector3(...p));
  const vertical=[[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1]].map(p=>new Vector3(...p));
  it('detects a symmetric crossing even when all intersection endpoints lie on both boundaries',()=>{
    expect(panelsIntersect(horizontal,vertical)).toBe(true);
    expect(panelsIntersect(vertical,horizontal)).toBe(true);
    expect(panelsIntersect(horizontal,vertical.toReversed())).toBe(true);
  });
  it('is invariant under rigid transformations and size changes',()=>{
    const rotation=new Quaternion().setFromAxisAngle(new Vector3(1,3,-2).normalize(),.73);
    for(const scale of [.001,1,1000]) {
      const transform=(polygon:Vector3[])=>polygon.map(p=>p.clone().multiplyScalar(scale).applyQuaternion(rotation).add(new Vector3(34,-17,5)));
      expect(panelsIntersect(transform(horizontal),transform(vertical))).toBe(true);
    }
  });
  it('does not call edge or vertex contact, separation, or a hinge a collision',()=>{
    expect(panelsIntersect(horizontal,vertical.map(p=>p.clone().add(new Vector3(0,1,0))))).toBe(false);
    expect(panelsIntersect(horizontal,vertical.map(p=>p.clone().add(new Vector3(2,0,0))))).toBe(false);
    expect(panelsIntersect(horizontal,vertical.map(p=>p.clone().add(new Vector3(3,0,0))))).toBe(false);
    expect(panelsIntersect(horizontal,horizontal.map(p=>p.clone().add(new Vector3(2,0,0))))).toBe(false);
    expect(panelsIntersect(horizontal,horizontal.map(p=>p.clone().add(new Vector3(0,0,.001))))).toBe(false);
    expect(panelsIntersect(horizontal,horizontal)).toBe(true);
  });
  it('detects shallow crossings without treating nearly parallel planes as coplanar',()=>{
    const tilted=horizontal.map(p=>p.clone().applyAxisAngle(new Vector3(1,0,0),.0001));
    expect(panelsIntersect(horizontal,tilted)).toBe(true);
  });
});
