import { cubeKey, type CubeCell } from './geometry';

export type LearningView = 'front' | 'left' | 'top';

export interface ProjectionCell {
  /** Screen-space grid coordinates. v increases upward, as in the matching camera. */
  u: number;
  v: number;
  count: number;
  cubeKeys: string[];
}

export interface CubeProjection {
  view: LearningView;
  cells: ProjectionCell[];
  visibleCount: number;
  hiddenCount: number;
  bounds: { minU: number; maxU: number; minV: number; maxV: number } | null;
}

/** Exactly aligned orthographic rays: one frontmost cube per occupied grid cell. */
export function projectCubes(cubes: readonly CubeCell[], view: LearningView): CubeProjection {
  const unique = [...new Map(cubes.map((cube) => [cubeKey(cube), cube])).values()];
  const byRay = new Map<string, ProjectionCell>();
  for (const cube of unique) {
    const [u, v] = view === 'front' ? [cube.x, cube.y] : view === 'left' ? [cube.z, cube.y] : [cube.x, -cube.z];
    const key = `${u},${v}`;
    const cell = byRay.get(key) ?? { u, v, count: 0, cubeKeys: [] };
    cell.count += 1;
    cell.cubeKeys.push(cubeKey(cube));
    byRay.set(key, cell);
  }
  const cells = [...byRay.values()].sort((a, b) => b.v - a.v || a.u - b.u);
  return {
    view,
    cells,
    visibleCount: cells.length,
    hiddenCount: unique.length - cells.length,
    bounds: cells.length ? {
      minU: Math.min(...cells.map((cell) => cell.u)),
      maxU: Math.max(...cells.map((cell) => cell.u)),
      minV: Math.min(...cells.map((cell) => cell.v)),
      maxV: Math.max(...cells.map((cell) => cell.v)),
    } : null,
  };
}

export function analyzeCubeLearning(cubes: readonly CubeCell[]) {
  const unique = [...new Map(cubes.map((cube) => [cubeKey(cube), cube])).values()];
  const occupied = new Set(unique.map(cubeKey));
  const layerCounts = new Map<number, number>();
  const columnHeights = new Map<string, number[]>();
  let touchingPairs = 0;
  // Counting only positive directions counts each shared face exactly once.
  for (const cube of unique) {
    for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      if (occupied.has(`${cube.x + dx},${cube.y + dy},${cube.z + dz}`)) touchingPairs += 1;
    }
    layerCounts.set(cube.y, (layerCounts.get(cube.y) ?? 0) + 1);
    const key = `${cube.x},${cube.z}`;
    const ys = columnHeights.get(key) ?? [];
    ys.push(cube.y);
    columnHeights.set(key, ys);
  }
  const ys = [...layerCounts.keys()].sort((a, b) => a - b);
  const minY = ys[0] ?? 0;
  const maxY = ys.at(-1) ?? -1;
  const layers = Array.from({ length: maxY - minY + 1 }, (_, index) => ({
    y: minY + index,
    number: index + 1,
    count: layerCounts.get(minY + index) ?? 0,
  }));
  const hasColumnGaps = [...columnHeights.values()].some((column) => Math.max(...column) - Math.min(...column) + 1 !== column.length);
  const hasRaisedColumns = [...columnHeights.values()].some((column) => Math.min(...column) !== minY);
  return {
    count: unique.length,
    touchingPairs,
    separateSurfaceArea: unique.length * 6,
    removedSurfaceArea: touchingPairs * 2,
    surfaceArea: unique.length * 6 - touchingPairs * 2,
    layers,
    hasColumnGaps,
    hasRaisedColumns,
    canCountByCommonBaseHeight: !hasColumnGaps && !hasRaisedColumns,
  };
}
