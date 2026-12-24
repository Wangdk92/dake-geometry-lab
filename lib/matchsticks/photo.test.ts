import { describe, expect, it } from 'vitest';
import {
  findMatchShapes,
  makeSquareGrid,
  makeTriangleGrid,
  type MatchStick,
} from './geometry';
import { recognizeMatchstickPixels } from './photo';

function fixture(
  sticks: MatchStick[],
  options: {
    angle?: number;
    color?: number[];
    spacing?: number;
    gap?: number;
    withNoise?: boolean;
    outlined?: boolean;
    warmBorder?: boolean;
    skew?: number;
  } = {},
) {
  const width = 430;
  const height = 380;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gray = 243 - Math.round(x * 0.055 + y * 0.06) + ((x * y) % 7);
      data.set([gray, gray, gray, 255], (y * width + x) * 4);
    }
  }
  const angle = options.angle ?? 0;
  const spacing = options.spacing ?? 82;
  const skew = options.skew ?? 0;
  const rotate = ({ x, y }: { x: number; y: number }) => ({
    x:
      155 +
      (x * Math.cos(angle) - y * Math.sin(angle) + x * y * skew) * spacing,
    y:
      97 +
      (x * Math.sin(angle) + y * Math.cos(angle) + (y * (x + y) * skew) / 2) *
        spacing,
  });
  function stroke(
    a: ReturnType<typeof rotate>,
    b: ReturnType<typeof rotate>,
    color: number[],
    radius: number,
  ) {
    const u = b.x - a.x;
    const v = b.y - a.y;
    const length2 = u * u + v * v;
    for (
      let y = Math.max(0, Math.floor(Math.min(a.y, b.y) - radius));
      y <= Math.min(height - 1, Math.ceil(Math.max(a.y, b.y) + radius));
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(Math.min(a.x, b.x) - radius));
        x <= Math.min(width - 1, Math.ceil(Math.max(a.x, b.x) + radius));
        x++
      ) {
        const t = Math.max(
          0,
          Math.min(1, ((x - a.x) * u + (y - a.y) * v) / length2),
        );
        if (Math.hypot(x - a.x - u * t, y - a.y - v * t) <= radius)
          data.set(color, (y * width + x) * 4);
      }
    }
  }
  for (const { start, end } of sticks) {
    const a = rotate(start);
    const b = rotate(end);
    const gap = options.gap ?? 0;
    const startPaint = {
      x: a.x + (b.x - a.x) * gap,
      y: a.y + (b.y - a.y) * gap,
    };
    const endPaint = { x: b.x + (a.x - b.x) * gap, y: b.y + (a.y - b.y) * gap };
    stroke(
      startPaint,
      endPaint,
      options.color ?? [25, 30, 36, 255],
      options.outlined ? 6 : 3,
    );
    if (options.outlined) {
      const inner = 0.028;
      stroke(
        {
          x: startPaint.x + (b.x - a.x) * inner,
          y: startPaint.y + (b.y - a.y) * inner,
        },
        {
          x: endPaint.x + (a.x - b.x) * inner,
          y: endPaint.y + (a.y - b.y) * inner,
        },
        [240, 240, 240, 255],
        3.7,
      );
    }
    if (options.color)
      stroke(
        startPaint,
        {
          x: startPaint.x + (b.x - a.x) * 0.065,
          y: startPaint.y + (b.y - a.y) * 0.065,
        },
        [148, 53, 42, 255],
        4,
      );
  }
  if (options.withNoise)
    stroke({ x: 20, y: 28 }, { x: 390, y: 28 }, [15, 15, 15, 255], 3);
  if (options.warmBorder) {
    stroke({ x: 22, y: 118 }, { x: 29, y: 35 }, [180, 80, 62, 255], 12);
    stroke({ x: 29, y: 35 }, { x: 357, y: 42 }, [180, 80, 62, 255], 12);
    stroke({ x: 357, y: 42 }, { x: 414, y: 28 }, [180, 80, 62, 255], 12);
  }
  return { width, height, data };
}

describe('matchstick photo recognition', () => {
  it('finds the 12 sticks, four small squares and the large square in a rotated worksheet', () => {
    const photo = fixture(makeSquareGrid(2, 2), { angle: -0.17 });
    const { sticks } = recognizeMatchstickPixels(photo);
    expect(sticks).toHaveLength(12);
    expect(findMatchShapes(sticks).map((shape) => shape.kind)).toEqual(
      Array(5).fill('square'),
    );
  });

  it('finds the nine sticks and both orientations in a spaced colored triangle layout', () => {
    const photo = fixture(makeTriangleGrid(2), {
      color: [204, 162, 100, 255],
      angle: 0.12,
      gap: 0.075,
    });
    const { sticks } = recognizeMatchstickPixels(photo);
    expect(sticks).toHaveLength(9);
    expect(findMatchShapes(sticks).map((shape) => shape.kind)).toEqual(
      Array(5).fill('triangle'),
    );
  });

  it('preserves full image coordinates when recognizing a crop', () => {
    const photo = fixture(makeSquareGrid(1, 1), { withNoise: true });
    const crop = { x: 0.25, y: 0.15, width: 0.42, height: 0.55 };
    const { sticks, width, height } = recognizeMatchstickPixels(photo, {
      crop,
    });
    expect({ width, height }).toEqual({
      width: photo.width,
      height: photo.height,
    });
    expect(sticks).toHaveLength(4);
    expect(
      sticks
        .flatMap(({ start, end }) => [start, end])
        .every(({ x, y }) => x > 145 && x < 250 && y > 88 && y < 190),
    ).toBeTruthy();
    expect(findMatchShapes(sticks)).toHaveLength(1);
  });

  it('leaves a genuinely missing stick open even when two nearby edges meet at that point', () => {
    const model = makeSquareGrid(2, 2).filter(
      ({ start, end }) =>
        !(start.y === 0 && end.y === 0 && Math.max(start.x, end.x) === 1),
    );
    const result = recognizeMatchstickPixels(
      fixture(model, { angle: -0.12, spacing: 70 }),
    );
    expect(result.sticks).toHaveLength(11);
    expect(findMatchShapes(result.sticks).map((shape) => shape.kind)).toEqual(
      Array(3).fill('square'),
    );
  });

  it('keeps separate squares and triangles from one region', () => {
    const triangle = makeTriangleGrid(1).map(({ id, start, end }) => ({
      id,
      start: { x: start.x + 2.5, y: start.y },
      end: { x: end.x + 2.5, y: end.y },
    }));
    const result = recognizeMatchstickPixels(
      fixture([...makeSquareGrid(1, 1), ...triangle], { spacing: 64 }),
    );
    expect(result.sticks).toHaveLength(7);
    expect(
      findMatchShapes(result.sticks)
        .map((shape) => shape.kind)
        .sort(),
    ).toEqual(['square', 'triangle']);
  });

  it('treats both edges of an outlined printed match as one stick', () => {
    const result = recognizeMatchstickPixels(
      fixture(makeSquareGrid(1, 1), {
        angle: -0.18,
        gap: 0.06,
        outlined: true,
      }),
    );
    expect(result.sticks).toHaveLength(4);
    expect(findMatchShapes(result.sticks).map((shape) => shape.kind)).toEqual([
      'square',
    ]);
  });

  it('isolates a large warm match pattern from the similarly colored page border', () => {
    const cells = new Set<string>();
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        if (Math.abs(x - 2) + Math.abs(y - 2) <= 2) cells.add(`${x}-${y}`);
      }
    }
    const model = makeSquareGrid(5, 5).filter(({ start, end }) => {
      const x = Math.min(start.x, end.x);
      const y = Math.min(start.y, end.y);
      return start.x === end.x
        ? cells.has(`${x}-${y}`) || cells.has(`${x - 1}-${y}`)
        : cells.has(`${x}-${y}`) || cells.has(`${x}-${y - 1}`);
    });
    const photo = fixture(model, {
      color: [174, 94, 66, 255],
      spacing: 39,
      gap: 0.072,
      skew: 0.013,
      warmBorder: true,
    });
    const { sticks } = recognizeMatchstickPixels(photo);
    expect(sticks).toHaveLength(36);
    expect(findMatchShapes(sticks).map((shape) => shape.kind)).toEqual(
      Array(18).fill('square'),
    );
  });

  it('returns a correction prompt for a blank image', () => {
    const photo = fixture([]);
    const result = recognizeMatchstickPixels(photo);
    expect(result.sticks).toHaveLength(0);
    expect(result.warnings).toHaveLength(1);
  });
});
