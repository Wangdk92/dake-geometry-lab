import { expect, it } from 'vitest';
import { analyzeMatchRemoval, findMatchShapes } from './geometry';
import {
  makePreviousMatchstickPuzzle,
  previousMatchstickRemovalIds,
} from './lesson';

it('replays the previous removals and leaves a fourth move that keeps nine squares', () => {
  const sticks = makePreviousMatchstickPuzzle();
  const shapes = findMatchShapes(sticks);
  const sizes = (items: typeof shapes, sideLength: number) =>
    items.filter((shape) => shape.sideLength === sideLength).length;
  expect(sticks).toHaveLength(36);
  expect(new Set(sticks.map(({ id }) => id)).size).toBe(36);
  expect(shapes).toHaveLength(18);
  expect(shapes.every(({ kind }) => kind === 'square')).toBe(true);
  expect([1, 2, 3].map((side) => sizes(shapes, side))).toEqual([13, 4, 1]);

  const removed = new Set<string>();
  const remaining = previousMatchstickRemovalIds.map((id) => {
    expect(sticks.some((stick) => stick.id === id)).toBe(true);
    removed.add(id);
    return analyzeMatchRemoval(shapes, removed).remaining;
  });
  expect(remaining.map((items) => items.length)).toEqual([14, 12, 9]);
  expect(
    remaining.map((items) => [1, 2, 3].map((side) => sizes(items, side))),
  ).toEqual([
    [11, 2, 1],
    [9, 2, 1],
    [8, 0, 1],
  ]);

  expect(
    sticks.some(
      ({ id }) =>
        !removed.has(id) &&
        analyzeMatchRemoval(shapes, new Set([...removed, id])).remaining
          .length === 9,
    ),
  ).toBe(true);
});
