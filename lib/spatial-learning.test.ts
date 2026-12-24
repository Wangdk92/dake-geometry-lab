import { describe, expect, it } from 'vitest';
import type { CubeCell } from './geometry';
import { analyzeCubeLearning, projectCubes } from './spatial-learning';

const cube = (x: number, y: number, z: number): CubeCell => ({ x, y, z, color: '#7296e8' });
const box = (width: number, height: number, depth: number) => Array.from({ length: width }, (_, x) => Array.from({ length: height }, (_, y) => Array.from({ length: depth }, (_, z) => cube(x, y, z)))).flat(2);

describe('elementary spatial reasoning from actual cube cells', () => {
  it('counts orthographic rays and hidden cubes without assuming solid stacks', () => {
    const cubes = [cube(0, 0, 0), cube(0, 0, 3), cube(0, 2, 0), cube(1, 0, 0)];
    const front = projectCubes(cubes, 'front');
    expect(front.visibleCount).toBe(3);
    expect(front.hiddenCount).toBe(1);
    expect(front.cells.find((cell) => cell.u === 0 && cell.v === 0)?.count).toBe(2);
    expect(projectCubes(cubes, 'top').cells.find((cell) => cell.u === 0 && cell.v === 0)?.count).toBe(2);
    expect(projectCubes(cubes, 'left').cells.find((cell) => cell.u === 0 && cell.v === 0)?.count).toBe(2);
  });

  it('matches front, left and top camera screen orientation, including negative coordinates', () => {
    const cubes = [cube(-2, 3, 4)];
    expect(projectCubes(cubes, 'front').cells[0]).toMatchObject({ u: -2, v: 3 });
    expect(projectCubes(cubes, 'left').cells[0]).toMatchObject({ u: 4, v: 3 });
    expect(projectCubes(cubes, 'top').cells[0]).toMatchObject({ u: -2, v: -4 });
  });

  it('demonstrates that three silhouettes do not uniquely determine the solid or cube count', () => {
    const complete = box(2, 2, 2);
    const incomplete = complete.filter((cell) => cell.x || cell.y || cell.z);
    for (const view of ['front', 'left', 'top'] as const) {
      const silhouette = (cubes: CubeCell[]) => projectCubes(cubes, view).cells.map(({ u, v }) => [u, v]);
      expect(silhouette(complete)).toEqual(silhouette(incomplete));
    }
    expect(analyzeCubeLearning(complete).count).toBe(8);
    expect(analyzeCubeLearning(incomplete).count).toBe(7);
  });

  it('counts every layer, including empty levels and layers below zero', () => {
    const result = analyzeCubeLearning([cube(0, -2, 0), cube(1, -2, 0), cube(0, 0, 0)]);
    expect(result.layers).toEqual([{ y: -2, number: 1, count: 2 }, { y: -1, number: 2, count: 0 }, { y: 0, number: 3, count: 1 }]);
    expect(result.layers.reduce((sum, layer) => sum + layer.count, 0)).toBe(3);
    expect(result.hasColumnGaps).toBe(true);
    expect(result.canCountByCommonBaseHeight).toBe(false);
  });

  it('disallows the common-base height shortcut when an otherwise continuous column starts above the bottom', () => {
    expect(analyzeCubeLearning([cube(0, 0, 0), cube(1, 1, 0), cube(1, 2, 0)])).toMatchObject({ hasColumnGaps: false, hasRaisedColumns: true, canCountByCommonBaseHeight: false });
    expect(analyzeCubeLearning([cube(0, -2, 0), cube(1, -2, 0), cube(1, -1, 0)])).toMatchObject({ hasColumnGaps: false, hasRaisedColumns: false, canCountByCommonBaseHeight: true });
  });

  it('counts each shared face once and only face contact removes area', () => {
    expect(analyzeCubeLearning([cube(0, 0, 0), cube(1, 0, 0)])).toMatchObject({ touchingPairs: 1, separateSurfaceArea: 12, removedSurfaceArea: 2, surfaceArea: 10 });
    expect(analyzeCubeLearning([cube(0, 0, 0), cube(1, 1, 0)])).toMatchObject({ touchingPairs: 0, surfaceArea: 12 });
    expect(analyzeCubeLearning([cube(0, 0, 0), cube(1, 1, 1)])).toMatchObject({ touchingPairs: 0, surfaceArea: 12 });
  });

  it('matches cuboid surface formula for every 1–5 unit dimension', () => {
    for (let width = 1; width <= 5; width++) for (let height = 1; height <= 5; height++) for (let depth = 1; depth <= 5; depth++) {
      const result = analyzeCubeLearning(box(width, height, depth));
      expect(result.surfaceArea).toBe(2 * (width * height + width * depth + height * depth));
      expect(projectCubes(box(width, height, depth), 'front').visibleCount).toBe(width * height);
      expect(projectCubes(box(width, height, depth), 'left').visibleCount).toBe(depth * height);
      expect(projectCubes(box(width, height, depth), 'top').visibleCount).toBe(width * depth);
    }
  });

  it('includes sealed inner cavity walls in the explicitly stated exposed-face convention', () => {
    const hollow = box(3, 3, 3).filter((cell) => !(cell.x === 1 && cell.y === 1 && cell.z === 1));
    expect(analyzeCubeLearning(hollow).surfaceArea).toBe(60); // outer 54 plus cavity 6
  });

  it('handles an empty workspace and duplicate cell input consistently', () => {
    expect(projectCubes([], 'front')).toMatchObject({ cells: [], hiddenCount: 0, visibleCount: 0, bounds: null });
    expect(analyzeCubeLearning([])).toMatchObject({ layers: [], count: 0, surfaceArea: 0 });
    const repeated = [cube(0, 0, 0), cube(0, 0, 0), cube(1, 0, 0)];
    expect(analyzeCubeLearning(repeated)).toMatchObject({ count: 2, touchingPairs: 1, surfaceArea: 10 });
    expect(projectCubes(repeated, 'left')).toMatchObject({ visibleCount: 1, hiddenCount: 1 });
  });
});
