import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cubeYLevels, layerOffset, layerColor, displayedCubePosition, logicalCubePosition, LAYER_GAP } from './cube-layers';
import { boundsForCells, cameraPlan } from './camera-views';
const cubes=[{x:0,y:0,z:0,color:'#7296e8'},{x:0,y:1,z:0,color:'#7296e8'},{x:0,y:2,z:0,color:'#7296e8'}];

describe('sandwich layers',()=>{
  it('keeps every slice, adds equal gaps and leaves document coordinates unchanged',()=>{
    const original=JSON.stringify(cubes), levels=cubeYLevels(cubes);
    const positions=cubes.map(cube=>displayedCubePosition(cube,levels,true));
    expect(positions).toHaveLength(cubes.length);
    expect(positions[1][1]-positions[0][1]).toBe(1+LAYER_GAP);
    expect(positions[2][1]-positions[1][1]).toBe(1+LAYER_GAP);
    expect((positions[0][1]+positions[2][1])/2).toBe(1);
    for(const cube of cubes) {
      expect(logicalCubePosition(displayedCubePosition(cube,levels,true),layerOffset(cube.y,levels,true))).toEqual([cube.x,cube.y,cube.z]);
      expect(displayedCubePosition(cube,levels,false)).toEqual([cube.x,cube.y,cube.z]);
    }
    expect(JSON.stringify(cubes)).toBe(original);
    expect(layerColor(cubes[0],levels,0)).not.toBe(layerColor(cubes[0],levels,1));
    expect(layerColor(cubes[1],levels,0)).not.toBe(layerColor(cubes[2],levels,0));
  });
  it('fits expanded layers while preserving the current observation direction',()=>{
    const levels=cubeYLevels(cubes), bounds=boundsForCells(cubes.map(cube=>displayedCubePosition(cube,levels,true)));
    const q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),.8);
    const plan=cameraPlan(bounds,'free',700,500,{quaternion:q,up:new Vector3(0,1,0)});
    expect(plan.quaternion.angleTo(q)).toBeLessThan(1e-7);
    expect(plan.position.clone().sub(plan.target).normalize().distanceTo(new Vector3(0,0,1).applyQuaternion(q))).toBeLessThan(1e-10);
    expect(bounds.getSize(new Vector3()).y).toBe(6);
  });
});
