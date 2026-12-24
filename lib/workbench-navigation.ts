import type {Tool} from './geometry';
export type MainWorkbench = 'cubes' | 'solids' | 'tiling' | 'matchsticks';
export const MAIN_WORKBENCHES = [{id:'cubes' as const,label:'单位方块'},{id:'solids' as const,label:'立体图形'},{id:'tiling' as const,label:'密铺'},{id:'matchsticks' as const,label:'火柴棍'}];
export function mainWorkbench(tool:Tool,source:string|null):MainWorkbench {
  if(tool==='matchsticks')return 'matchsticks';
  if(tool==='tiling')return 'tiling';
  if(tool==='cubes'||tool==='soma'||(tool==='nets'&&source==='cubes'))return 'cubes';
  return 'solids';
}
