import type { CubeCell, Vec3 } from './geometry';
import { cubeDisplayColor } from './cube-rendering';

export const LAYER_GAP = 1.5;
export const CONTEXT_LAYER_COLORS = ['#eedbc5','#d0e3df','#ded8ef','#f0e6c6','#d5e3ee'];
export const cubeYLevels = (cubes: CubeCell[]) => [...new Set(cubes.map(cube=>cube.y))].sort((a,b)=>a-b);

// Center the exploded stack on its original center. Changing the focused layer
// never moves the slices or edits the document's coordinates.
export function layerOffset(y: number, levels: number[], expanded: boolean) {
  if (!expanded || levels.length<2) return 0;
  const index=levels.indexOf(y);
  if(index<0) return 0;
  return (index-(levels.length-1)/2)*LAYER_GAP;
}
export function layerColor(cube: CubeCell, levels: number[], activeLayer: number | null) {
  if(activeLayer===null || cube.y===activeLayer) return cubeDisplayColor(cube.color);
  return CONTEXT_LAYER_COLORS[Math.max(0,levels.indexOf(cube.y))%CONTEXT_LAYER_COLORS.length];
}
export function displayedCubePosition(cube: CubeCell, levels: number[], expanded: boolean): Vec3 {
  return [cube.x,cube.y+layerOffset(cube.y,levels,expanded),cube.z];
}
export function logicalCubePosition(display: Vec3, offset: number): Vec3 {
  return [Math.round(display[0]),Math.round(display[1]-offset),Math.round(display[2])];
}
