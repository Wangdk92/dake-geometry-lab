import type { MatchPoint, MatchStick } from './geometry';

type LatticeAxis = { origin: number; pitch: number; score: number };
type MarkAt = (x: number, y: number, radius: number) => boolean;
const quarterTurn = Math.PI / 2;

function fitAxis(values: number[], unitLength: number): LatticeAxis {
  const base = Math.min(...values);
  let best = { origin: base, pitch: unitLength, score: -Infinity };
  for (let step = -22; step <= 22; step++) {
    const pitch = unitLength * (1 + step * 0.012);
    for (let phase = 0; phase < 24; phase++) {
      const origin = base + (phase * pitch) / 24;
      let score = 0;
      for (const value of values) {
        const units = (value - origin) / pitch;
        const error = Math.abs(units - Math.round(units));
        score += Math.max(0, 1 - (error / 0.23) ** 2);
      }
      score = score / values.length - Math.abs(step) * 0.001;
      if (score > best.score) best = { origin, pitch, score };
    }
  }
  return best;
}

function degreesFromAxis(angle: number, reference: number) {
  const difference = (angle - reference) / quarterTurn;
  return Math.abs(difference - Math.round(difference)) * 90;
}

function hasSquare(sticks: MatchStick[]) {
  const ids = new Set(sticks.map(({ id }) => id));
  for (const id of ids) {
    const parts = /^h-(-?\d+)-(-?\d+)$/.exec(id);
    if (!parts) continue;
    const x = Number(parts[1]);
    const y = Number(parts[2]);
    if (
      ids.has(`h-${x}-${y + 1}`) &&
      ids.has(`v-${x}-${y}`) &&
      ids.has(`v-${x + 1}-${y}`)
    )
      return true;
  }
  return false;
}

/**
 * Recover a common square lattice from a nearly front-on worksheet photo.
 * The image remains the reference for deciding which unit edges are present.
 */
export function rectifyOrthogonalMatches(
  sticks: MatchStick[],
  hasMark: MarkAt,
): MatchStick[] | null {
  if (sticks.length < 4) return null;
  const observations = sticks.map(({ start, end }) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    return {
      start,
      end,
      length: Math.hypot(dx, dy),
      angle: Math.atan2(dy, dx),
    };
  });
  const lengths = observations
    .map(({ length }) => length)
    .sort((a, b) => a - b);
  const roughLength = lengths[Math.floor(lengths.length / 2)];
  const directionSamples = observations.filter(
    ({ length }) => length >= roughLength * 0.58,
  );
  const angle =
    Math.atan2(
      directionSamples.reduce((sum, item) => sum + Math.sin(item.angle * 4), 0),
      directionSamples.reduce((sum, item) => sum + Math.cos(item.angle * 4), 0),
    ) / 4;
  const aligned = directionSamples.filter(
    (item) => degreesFromAxis(item.angle, angle) < 9,
  );
  if (aligned.length < 4 || aligned.length < directionSamples.length * 0.85)
    return null;

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotate = ({ x, y }: MatchPoint): MatchPoint => ({
    x: x * cos + y * sin,
    y: -x * sin + y * cos,
  });
  const unrotate = (x: number, y: number): MatchPoint => ({
    x: x * cos - y * sin,
    y: x * sin + y * cos,
  });
  const points = aligned.flatMap(({ start, end }) => [
    rotate(start),
    rotate(end),
  ]);
  const unitLengths = aligned.map(({ length }) => length).sort((a, b) => a - b);
  const unit = unitLengths[Math.floor(unitLengths.length * 0.42)];
  if (unit < 10) return null;

  const xAxis = fitAxis(
    points.map(({ x }) => x),
    unit,
  );
  const yAxis = fitAxis(
    points.map(({ y }) => y),
    unit,
  );
  if (
    Math.min(xAxis.score, yAxis.score) < 0.54 ||
    Math.abs(xAxis.pitch / yAxis.pitch - 1) > 0.17
  )
    return null;

  const cols = points.map(({ x }) =>
    Math.round((x - xAxis.origin) / xAxis.pitch),
  );
  const rows = points.map(({ y }) =>
    Math.round((y - yAxis.origin) / yAxis.pitch),
  );
  const left = Math.min(...cols);
  const right = Math.max(...cols);
  const top = Math.min(...rows);
  const bottom = Math.max(...rows);
  if (
    left === right ||
    top === bottom ||
    right - left > 24 ||
    bottom - top > 24
  )
    return null;

  const middleCol = (left + right) / 2;
  const middleRow = (top + bottom) / 2;
  const pitch = (xAxis.pitch + yAxis.pitch) / 2;
  const middleX = xAxis.origin + middleCol * xAxis.pitch;
  const middleY = yAxis.origin + middleRow * yAxis.pitch;
  const rectified = (col: number, row: number) =>
    unrotate(
      middleX + (col - middleCol) * pitch,
      middleY + (row - middleRow) * pitch,
    );
  const radius = Math.min(4.2, Math.max(1.8, pitch * 0.075));
  function inkOnEdge(col: number, row: number, dx: number, dy: number) {
    let samples = 0;
    for (let index = 0; index < 13; index++) {
      const t = 0.18 + (0.64 * index) / 12;
      const point = unrotate(
        xAxis.origin + (col + dx * t) * xAxis.pitch,
        yAxis.origin + (row + dy * t) * yAxis.pitch,
      );
      if (hasMark(point.x, point.y, radius)) samples++;
    }
    return samples >= 10;
  }

  const edges: MatchStick[] = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const start = rectified(x, y);
      if (x < right && inkOnEdge(x, y, 1, 0))
        edges.push({ id: `h-${x}-${y}`, start, end: rectified(x + 1, y) });
      if (y < bottom && inkOnEdge(x, y, 0, 1))
        edges.push({ id: `v-${x}-${y}`, start, end: rectified(x, y + 1) });
    }
  }
  if (
    edges.length < sticks.length * 0.67 ||
    edges.length > sticks.length * 1.37 ||
    !hasSquare(edges)
  )
    return null;
  return edges;
}
