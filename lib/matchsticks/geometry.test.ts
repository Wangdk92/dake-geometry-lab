import { describe, expect, it } from 'vitest';
import {
  analyzeMatchRemoval,
  findMatchShapes,
  makeSquareGrid,
  makeTriangleGrid,
  type MatchPoint,
  type MatchStick,
} from './geometry';

function border(corners: MatchPoint[]): MatchStick[] {
  return corners.map((start, index) => ({
    id: `side-${index}`,
    start,
    end: corners[(index + 1) % corners.length],
  }));
}

describe('matchstick geometry', () => {
  it('keeps the large square when a shared interior edge is removed', () => {
    const sticks = makeSquareGrid(2, 2);
    const shapes = findMatchShapes(sticks);
    expect(sticks).toHaveLength(12);
    expect(shapes.map(({ kind, sideLength }) => [kind, sideLength])).toEqual([
      ['square', 1],
      ['square', 1],
      ['square', 1],
      ['square', 1],
      ['square', 2],
    ]);

    const { lost, remaining } = analyzeMatchRemoval(shapes, new Set(['h-0-1']));
    expect(lost.map(({ sideLength }) => sideLength)).toEqual([1, 1]);
    expect(remaining.map(({ sideLength }) => sideLength)).toEqual([1, 1, 2]);
    expect(
      analyzeMatchRemoval(shapes, new Set(['h-0-0'])).lost.map(
        ({ sideLength }) => sideLength,
      ),
    ).toEqual([1, 2]);
    expect(analyzeMatchRemoval(shapes, new Set()).remaining).toEqual(shapes);
  });

  it('finds both orientations and composite triangles in the triangular lattice', () => {
    const sticks = makeTriangleGrid(3);
    const shapes = findMatchShapes(sticks);
    expect(sticks).toHaveLength(18);
    expect(shapes).toHaveLength(13);
    expect(shapes.every(({ kind }) => kind === 'triangle')).toBe(true);
    expect(shapes.map(({ stickIds }) => stickIds.length)).toEqual([
      3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 6, 6, 9,
    ]);
    expect(analyzeMatchRemoval(shapes, new Set(['h-1-0'])).lost).toHaveLength(
      2,
    );
  });

  it('counts a tilted square and right triangles with a shared diagonal', () => {
    const corners = [
      { x: 2, y: 0 },
      { x: 4, y: 2 },
      { x: 2, y: 4 },
      { x: 0, y: 2 },
    ];
    const sticks = [
      ...border(corners),
      { id: 'diagonal', start: corners[0], end: corners[2] },
    ];
    const shapes = findMatchShapes(sticks);
    expect(shapes.filter(({ kind }) => kind === 'square')).toHaveLength(1);
    expect(shapes.filter(({ kind }) => kind === 'triangle')).toHaveLength(2);
    expect(
      analyzeMatchRemoval(shapes, new Set(['diagonal'])).lost.map(
        ({ kind }) => kind,
      ),
    ).toEqual(['triangle', 'triangle']);
    expect(findMatchShapes(sticks.toReversed()).map(({ id }) => id)).toEqual(
      shapes.map(({ id }) => id),
    );
  });

  it('lets a crossing form a corner without dividing the physical matchstick', () => {
    const sticks = [
      { id: 'top', start: { x: -1, y: 0 }, end: { x: 2, y: 0 } },
      { id: 'bottom', start: { x: -1, y: 1 }, end: { x: 2, y: 1 } },
      { id: 'left', start: { x: 0, y: -1 }, end: { x: 0, y: 2 } },
      { id: 'right', start: { x: 1, y: -1 }, end: { x: 1, y: 2 } },
    ];
    const shapes = findMatchShapes(sticks);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toMatchObject({
      kind: 'square',
      stickIds: ['bottom', 'left', 'right', 'top'],
    });
    expect(
      analyzeMatchRemoval(shapes, new Set(['left'])).remaining,
    ).toHaveLength(0);
  });

  it('excludes rectangles and gaps that exceed the joint tolerance', () => {
    expect(
      findMatchShapes(
        border([
          { x: 0, y: 0 },
          { x: 1.15, y: 0 },
          { x: 1.15, y: 1 },
          { x: 0, y: 1 },
        ]),
      ),
    ).toEqual([]);
    const sticks = makeSquareGrid(1, 1);
    const top = sticks.find(({ id }) => id === 'h-0-0')!;
    top.end = { x: 0.9, y: 0 };
    expect(findMatchShapes(sticks)).toEqual([]);
  });

  it('keeps the composite outline when a photo joint is slightly off axis', () => {
    const sticks = makeSquareGrid(2, 2).map((stick) => {
      const adjust = (point: MatchPoint) =>
        point.x === 1 && point.y === 2 ? { ...point, y: 2.023 } : point;
      return { ...stick, start: adjust(stick.start), end: adjust(stick.end) };
    });
    const squares = findMatchShapes(sticks);
    expect(squares).toHaveLength(5);
    expect(squares.at(-1)?.stickIds).toHaveLength(8);
  });

  it('keeps a boundary that is still covered after removing an overlapping stick', () => {
    const sticks = makeSquareGrid(1, 1);
    sticks.push({ id: 'top-copy', start: { x: 1, y: 0 }, end: { x: 0, y: 0 } });
    const shapes = findMatchShapes(sticks);
    expect(
      analyzeMatchRemoval(shapes, new Set(['h-0-0'])).remaining,
    ).toHaveLength(1);
    expect(
      analyzeMatchRemoval(shapes, new Set(['h-0-0', 'top-copy'])).lost,
    ).toHaveLength(1);
  });
});
