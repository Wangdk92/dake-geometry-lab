export type MatchPoint = { x: number; y: number };
export type MatchStickColor = 'red' | 'blue';

export type MatchStick = {
  id: string;
  start: MatchPoint;
  end: MatchPoint;
  color?: MatchStickColor;
};

export type MatchShape = {
  id: string;
  kind: 'square' | 'triangle';
  vertices: MatchPoint[];
  stickIds: string[];
  sideLength: number;
  // Each boundary span stays covered while at least one of its sticks remains.
  requiredSpans?: string[][];
};

type Segment = MatchStick & { dx: number; dy: number; length: number };
type StraightPath = {
  vertex: number;
  sticks: string[];
  previous?: StraightPath;
};

const triangleRowHeight = Math.sqrt(3) / 2;

function distance(a: MatchPoint, b: MatchPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function segmentIntersection(a: Segment, b: Segment, tolerance: number) {
  const denominator = a.dx * b.dy - a.dy * b.dx;
  const minimumCrossingAngle = Math.max(
    1e-7,
    tolerance / Math.min(a.length, b.length),
  );
  if (Math.abs(denominator) <= a.length * b.length * minimumCrossingAngle)
    return;

  const dx = b.start.x - a.start.x;
  const dy = b.start.y - a.start.y;
  const alongA = (dx * b.dy - dy * b.dx) / denominator;
  const alongB = (dx * a.dy - dy * a.dx) / denominator;
  const marginA = tolerance / a.length;
  const marginB = tolerance / b.length;
  if (
    alongA < -marginA ||
    alongA > 1 + marginA ||
    alongB < -marginB ||
    alongB > 1 + marginB
  ) {
    return;
  }

  return { x: a.start.x + alongA * a.dx, y: a.start.y + alongA * a.dy };
}

function makeVertices(sticks: Segment[], tolerance: number) {
  const byPosition = (a: MatchPoint, b: MatchPoint) => a.x - b.x || a.y - b.y;
  const endpoints = sticks
    .flatMap(({ start, end }) => [start, end])
    .sort(byPosition);
  const crossings: MatchPoint[] = [];
  // An interior crossing can serve as a corner without dividing the physical stick.
  for (let a = 0; a < sticks.length; a++) {
    for (let b = a + 1; b < sticks.length; b++) {
      const point = segmentIntersection(sticks[a], sticks[b], tolerance);
      if (point) crossings.push(point);
    }
  }

  const vertices: MatchPoint[] = [];
  const buckets = new Map<string, MatchPoint[]>();
  for (const point of [...endpoints, ...crossings.sort(byPosition)]) {
    const column = Math.floor(point.x / tolerance);
    const row = Math.floor(point.y / tolerance);
    let matched = false;
    for (let x = column - 1; x <= column + 1 && !matched; x++) {
      for (let y = row - 1; y <= row + 1 && !matched; y++) {
        matched =
          buckets
            .get(`${x},${y}`)
            ?.some((vertex) => distance(point, vertex) <= tolerance) ?? false;
      }
    }
    if (matched) continue;

    vertices.push(point);
    const key = `${column},${row}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(point);
    else buckets.set(key, [point]);
  }
  return vertices.sort(byPosition);
}

function makeConnections(
  sticks: Segment[],
  vertices: MatchPoint[],
  tolerance: number,
) {
  const connections = vertices.map(() => new Map<number, string[]>());
  for (const stick of sticks) {
    const pointsOnStick: { index: number; projection: number }[] = [];
    for (const [index, point] of vertices.entries()) {
      const dx = point.x - stick.start.x;
      const dy = point.y - stick.start.y;
      const projection = (stick.dx * dx + stick.dy * dy) / stick.length;
      const offset = Math.abs(stick.dx * dy - stick.dy * dx) / stick.length;
      if (
        projection >= -tolerance &&
        projection <= stick.length + tolerance &&
        offset <= tolerance
      ) {
        pointsOnStick.push({ index, projection });
      }
    }

    pointsOnStick.sort((a, b) => a.projection - b.projection);
    for (let step = 1; step < pointsOnStick.length; step++) {
      const a = pointsOnStick[step - 1].index;
      const b = pointsOnStick[step].index;
      const existing = connections[a].get(b);
      if (existing) existing.push(stick.id);
      else {
        const ids = [stick.id];
        connections[a].set(b, ids);
        connections[b].set(a, ids);
      }
    }
  }
  return connections;
}

function traceStraightSides(
  vertices: MatchPoint[],
  connections: Map<number, string[]>[],
  tolerance: number,
) {
  return vertices.map((origin, start) => {
    const sides = new Map<number, StraightPath>();
    for (const [neighbor, sticks] of connections[start]) {
      sides.set(neighbor, { vertex: neighbor, sticks });
    }

    // Newly reached endpoints enter the map's iteration queue. Every extension advances away from the origin.
    for (const [end, previous] of sides) {
      const point = vertices[end];
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      for (const [next, sticks] of connections[end]) {
        if (next === start || sides.has(next)) continue;
        const stepX = vertices[next].x - point.x;
        const stepY = vertices[next].y - point.y;
        if (stepX * dx + stepY * dy <= 0) continue;

        const nextX = dx + stepX;
        const nextY = dy + stepY;
        const limit = tolerance * Math.hypot(nextX, nextY);
        if (Math.abs(dx * stepY - dy * stepX) > limit) continue;

        // Measure against the entire proposed side so a chain of gentle bends cannot create an outline.
        let insideSide = true;
        for (let path = previous.previous; path; path = path.previous) {
          const vertex = vertices[path.vertex];
          const offset = Math.abs(
            nextX * (vertex.y - origin.y) - nextY * (vertex.x - origin.x),
          );
          if (offset > limit) {
            insideSide = false;
            break;
          }
        }
        if (insideSide) sides.set(next, { vertex: next, sticks, previous });
      }
    }
    return sides;
  });
}

function makeShape(
  kind: MatchShape['kind'],
  corners: number[],
  points: MatchPoint[],
  sides: Map<number, StraightPath>[],
): MatchShape {
  const vertices = corners.map((corner) => points[corner]);
  const spans = new Set<string[]>();
  const sideLengths = vertices.map((vertex, index) => {
    const next = (index + 1) % vertices.length;
    let path: StraightPath | undefined = sides[corners[index]].get(
      corners[next],
    );
    while (path) {
      spans.add(path.sticks);
      path = path.previous;
    }
    return distance(vertex, vertices[next]);
  });

  return {
    id: `${kind}:${[...corners].sort((a, b) => a - b).join('-')}`,
    kind,
    vertices,
    stickIds: [...new Set([...spans].flat())].sort(),
    sideLength:
      kind === 'square'
        ? sideLengths.reduce((sum, value) => sum + value, 0) / 4
        : Math.max(...sideLengths),
    requiredSpans: [...spans],
  };
}

export function findMatchShapes(
  sticks: readonly MatchStick[],
  options?: { tolerance?: number },
): MatchShape[] {
  const segments = sticks
    .map((stick) => ({
      ...stick,
      dx: stick.end.x - stick.start.x,
      dy: stick.end.y - stick.start.y,
      length: distance(stick.start, stick.end),
    }))
    .filter(({ length }) => Number.isFinite(length) && length > 0);
  if (segments.length < 3) return [];

  const lengths = segments.map(({ length }) => length).sort((a, b) => a - b);
  const typicalLength = lengths[Math.floor(lengths.length / 2)];
  const tolerance = Math.max(
    typicalLength * 1e-8,
    options?.tolerance ?? typicalLength * 0.035,
  );
  const points = makeVertices(segments, tolerance);
  const sides = traceStraightSides(
    points,
    makeConnections(segments, points, tolerance),
    tolerance,
  );
  const results = new Map<string, MatchShape>();

  for (const [a, origin] of points.entries()) {
    const neighbors = [...sides[a].keys()]
      .filter((vertex) => vertex > a)
      .sort((x, y) => x - y);
    for (const [first, b] of neighbors.entries()) {
      const bx = points[b].x - origin.x;
      const by = points[b].y - origin.y;
      const ab = Math.hypot(bx, by);
      for (let second = first + 1; second < neighbors.length; second++) {
        const c = neighbors[second];
        const cx = points[c].x - origin.x;
        const cy = points[c].y - origin.y;
        const ac = Math.hypot(cx, cy);
        const across = Math.abs(bx * cy - by * cx) / Math.max(ab, ac);
        if (across <= tolerance * 2) continue;

        if (sides[b].has(c) && sides[c].has(a)) {
          const shape = makeShape('triangle', [a, b, c], points, sides);
          results.set(shape.id, shape);
        }

        const squareTolerance = tolerance * 1.65;
        const perpendicularError =
          Math.abs(bx * cx + by * cy) / Math.max(ab, ac);
        if (
          Math.abs(ab - ac) > squareTolerance ||
          perpendicularError > squareTolerance
        )
          continue;

        const opposite = { x: points[b].x + cx, y: points[b].y + cy };
        for (const d of sides[b].keys()) {
          if (d <= a || d === c || !sides[d].has(c) || !sides[c].has(a))
            continue;
          if (distance(opposite, points[d]) > squareTolerance) continue;
          const shape = makeShape('square', [a, b, d, c], points, sides);
          results.set(shape.id, shape);
        }
      }
    }
  }

  return [...results.values()].sort(
    (a, b) => a.sideLength - b.sideLength || a.id.localeCompare(b.id),
  );
}

export function analyzeMatchRemoval(
  shapes: readonly MatchShape[],
  removedIds: ReadonlySet<string>,
) {
  const remaining: MatchShape[] = [];
  const lost: MatchShape[] = [];
  for (const shape of shapes) {
    const broken = shape.requiredSpans
      ? shape.requiredSpans.some((span) =>
          span.every((id) => removedIds.has(id)),
        )
      : shape.stickIds.some((id) => removedIds.has(id));
    (broken ? lost : remaining).push(shape);
  }
  return { remaining, lost };
}

export function makeSquareGrid(columns: number, rows: number): MatchStick[] {
  const sticks: MatchStick[] = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const start = { x, y };
      if (x < columns)
        sticks.push({ id: `h-${x}-${y}`, start, end: { x: x + 1, y } });
      if (y < rows)
        sticks.push({ id: `v-${x}-${y}`, start, end: { x, y: y + 1 } });
    }
  }
  return sticks;
}

export function makeTriangleGrid(size: number): MatchStick[] {
  const sticks: MatchStick[] = [];
  const point = (row: number, column: number) => ({
    x: (size - row) / 2 + column,
    y: row * triangleRowHeight,
  });

  for (let row = 0; row <= size; row++) {
    for (let column = 0; column <= row; column++) {
      const start = point(row, column);
      if (column < row) {
        sticks.push({
          id: `h-${row}-${column}`,
          start,
          end: point(row, column + 1),
        });
      }
      if (row < size) {
        sticks.push({
          id: `l-${row}-${column}`,
          start,
          end: point(row + 1, column),
        });
        sticks.push({
          id: `r-${row}-${column}`,
          start,
          end: point(row + 1, column + 1),
        });
      }
    }
  }
  return sticks;
}
