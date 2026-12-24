import type { MatchPoint, MatchShape, MatchStick } from './geometry';

export type MatchShapeGroup = {
  key: string;
  label: string;
  note?: string;
  shapes: MatchShape[];
};

const length = (a: MatchPoint, b: MatchPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function inferMatchLength(sticks: readonly MatchStick[]) {
  const lengths = sticks
    .map(({ start, end }) => length(start, end))
    .filter((value) => value > 0 && Number.isFinite(value))
    .sort((a, b) => a - b);

  // Use the dominant cluster of physical match lengths so stray short or
  // overlapping matches in a photo do not define the unit.
  let start = 0;
  let bestStart = 0;
  let bestCount = 0;
  for (let end = 0; end < lengths.length; end++) {
    while (lengths[end] > lengths[start] * 1.12) start++;
    const count = end - start + 1;
    if (count > bestCount) {
      bestStart = start;
      bestCount = count;
    }
  }
  if (!bestCount || bestCount <= lengths.length / 2) return undefined;

  const lower = bestStart + Math.floor((bestCount - 1) / 2);
  const upper = bestStart + Math.floor(bestCount / 2);
  return (lengths[lower] + lengths[upper]) / 2;
}

function classifyShape(shape: MatchShape, matchLength: number | undefined) {
  const { kind, vertices } = shape;
  const sides = vertices.map((point, index) =>
    length(point, vertices[(index + 1) % vertices.length]),
  );
  const average = sides.reduce((sum, side) => sum + side, 0) / sides.length;
  if (
    kind === 'triangle' &&
    Math.max(...sides) - Math.min(...sides) > average * 0.08
  ) {
    return {
      key: 'triangle:non-equilateral',
      label: '非等边三角形',
      size: Infinity,
    };
  }

  const measuredSize = matchLength ? average / matchLength : 0;
  const size = Math.round(measuredSize);
  if (
    matchLength &&
    size > 0 &&
    sides.every(
      (side) =>
        Math.abs(side / matchLength - size) <= Math.min(0.1 * size, 0.25),
    )
  ) {
    return {
      key: `${kind}:${size}`,
      label:
        kind === 'square' ? `${size}×${size} 正方形` : `边长 ${size} 的三角形`,
      note:
        kind === 'triangle' && size > 1
          ? `面积相当于 ${size * size} 个最小三角形`
          : undefined,
      size,
    };
  }

  return {
    key: `${kind}:custom`,
    label: kind === 'square' ? '其他尺寸的正方形' : '其他尺寸的等边三角形',
    size: Infinity,
  };
}

export function groupMatchShapes(
  shapes: readonly MatchShape[],
  sticks: readonly MatchStick[],
): MatchShapeGroup[] {
  const matchLength = inferMatchLength(sticks);
  const groups = new Map<
    string,
    MatchShapeGroup & {
      kind: MatchShape['kind'];
      size: number;
    }
  >();

  for (const shape of shapes) {
    const { key, label, note, size } = classifyShape(shape, matchLength);
    const group = groups.get(key);
    if (group) {
      group.shapes.push(shape);
    } else {
      groups.set(key, {
        key,
        label,
        note,
        size,
        kind: shape.kind,
        shapes: [shape],
      });
    }
  }

  return [...groups.values()]
    .sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) ||
        a.size - b.size ||
        a.key.localeCompare(b.key),
    )
    .map(({ key, label, note, shapes: members }) => ({
      key,
      label,
      note,
      shapes: members,
    }));
}
