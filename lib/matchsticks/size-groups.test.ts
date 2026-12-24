import { describe, expect, it } from 'vitest';
import {
  analyzeMatchRemoval,
  findMatchShapes,
  makeSquareGrid,
  makeTriangleGrid,
  type MatchPoint,
} from './geometry';
import {
  makePreviousMatchstickPuzzle,
  previousMatchstickRemovalIds,
} from './lesson';
import { groupMatchShapes } from './size-groups';

describe('matchstick size groups', () => {
  it('uses the original physical match length for each step of the square puzzle', () => {
    const sticks = makePreviousMatchstickPuzzle();
    const shapes = findMatchShapes(sticks);
    const original = groupMatchShapes(shapes, sticks);
    expect(
      original.map(({ label, shapes: members }) => [label, members.length]),
    ).toEqual([
      ['1×1 正方形', 13],
      ['2×2 正方形', 4],
      ['3×3 正方形', 1],
    ]);

    const removed = new Set<string>();
    const steps = previousMatchstickRemovalIds.map((id) => {
      removed.add(id);
      const { remaining } = analyzeMatchRemoval(shapes, removed);
      const groups = groupMatchShapes(remaining, sticks);
      return original.map(
        ({ key }) =>
          groups.find((group) => group.key === key)?.shapes.length ?? 0,
      );
    });
    expect(steps).toEqual([
      [11, 2, 1],
      [9, 2, 1],
      [8, 0, 1],
    ]);
  });

  it('groups composite triangles in a diagram with photo-scale jitter and stray sticks', () => {
    const toPhotoPoint = ({ x, y }: MatchPoint) => ({
      x: 45 + 80 * x + 0.5 * Math.sin(10 * y + x),
      y: 62 + 80 * y + 0.5 * Math.sin(10 * x + y),
    });
    const sticks = makeTriangleGrid(3).map(({ id, start, end }) => ({
      id,
      start: toPhotoPoint(start),
      end: toPhotoPoint(end),
    }));
    sticks.push({
      id: 'short-mark',
      start: { x: 0, y: 0 },
      end: { x: 5, y: 0 },
    });
    const groups = groupMatchShapes(findMatchShapes(sticks), sticks);
    expect(
      groups.map(({ label, note, shapes }) => [label, note, shapes.length]),
    ).toEqual([
      ['边长 1 的三角形', undefined, 9],
      ['边长 2 的三角形', '面积相当于 4 个最小三角形', 3],
      ['边长 3 的三角形', '面积相当于 9 个最小三角形', 1],
    ]);
  });

  it('does not assign a composite equilateral size to right triangles', () => {
    const sticks = makeSquareGrid(1, 1);
    sticks.push({ id: 'diagonal', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } });
    const groups = groupMatchShapes(findMatchShapes(sticks), sticks);
    expect(
      groups.map(({ label, note, shapes }) => [label, note, shapes.length]),
    ).toEqual([
      ['1×1 正方形', undefined, 1],
      ['非等边三角形', undefined, 2],
    ]);
  });
});
