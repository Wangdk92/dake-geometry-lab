import { readCubePhoto, type CubePhotoRegion } from './photo-input';
import type { MatchPoint, MatchStick } from './geometry';
import { rectifyOrthogonalMatches } from './photo-orthogonal';

type PhotoPixels = Pick<ImageData, 'width' | 'height' | 'data'>;

export interface MatchstickPhotoOptions {
  crop?: CubePhotoRegion;
  /** Length of one match in the coordinate space returned by recognition. */
  matchLength?: number;
}

export interface MatchstickPhotoResult {
  sticks: MatchStick[];
  width: number;
  height: number;
  warnings: string[];
}

interface Line {
  start: MatchPoint;
  end: MatchPoint;
  angle: number;
  length: number;
  score: number;
  support: MatchPoint[];
}

type Segment = Pick<MatchStick, 'start' | 'end'>;

interface MarkRaster {
  width: number;
  height: number;
  left: number;
  top: number;
  marks: Uint8Array;
  density: number;
  warmMarks: Uint8Array;
  warmDensity: number;
}

const PHOTO_EDGE = 680;
const ANGLES = Array.from({ length: 180 }, (_, degree) => {
  const angle = (degree * Math.PI) / 180;
  return { angle, cos: Math.cos(angle), sin: Math.sin(angle) };
});

export async function recognizeMatchstickPhoto(
  file: Blob,
  options?: MatchstickPhotoOptions,
): Promise<MatchstickPhotoResult> {
  const photo = await readCubePhoto(
    file instanceof File
      ? file
      : new File([file], 'photo', { type: file.type }),
  );
  const scale = Math.min(1, PHOTO_EDGE / Math.max(photo.width, photo.height));
  if (scale === 1) return recognizeMatchstickPixels(photo, options);

  const source = document.createElement('canvas');
  source.width = photo.width;
  source.height = photo.height;
  const target = document.createElement('canvas');
  target.width = Math.max(1, Math.round(photo.width * scale));
  target.height = Math.max(1, Math.round(photo.height * scale));
  const sourceContext = source.getContext('2d');
  const targetContext = target.getContext('2d', { willReadFrequently: true });
  if (!sourceContext || !targetContext)
    throw new Error('浏览器暂时无法处理这张照片。');
  sourceContext.putImageData(photo, 0, 0);
  targetContext.imageSmoothingQuality = 'high';
  targetContext.drawImage(source, 0, 0, target.width, target.height);
  return recognizeMatchstickPixels(
    targetContext.getImageData(0, 0, target.width, target.height),
    options,
  );
}

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));
const distance = (a: MatchPoint, b: MatchPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function rasterize(
  image: PhotoPixels,
  crop?: CubePhotoRegion,
): MarkRaster | null {
  const validCrop =
    crop && [crop.x, crop.y, crop.width, crop.height].every(Number.isFinite);
  const left = validCrop
    ? clamp(Math.floor(crop.x * image.width), 0, image.width)
    : 0;
  const top = validCrop
    ? clamp(Math.floor(crop.y * image.height), 0, image.height)
    : 0;
  const right = validCrop
    ? clamp(Math.ceil((crop.x + crop.width) * image.width), left, image.width)
    : image.width;
  const bottom = validCrop
    ? clamp(Math.ceil((crop.y + crop.height) * image.height), top, image.height)
    : image.height;
  const width = right - left;
  const height = bottom - top;
  if (
    Math.min(width, height) < 12 ||
    image.data.length < image.width * image.height * 4
  )
    return null;

  const gray = new Uint8Array(width * height);
  const chroma = new Uint8Array(gray.length);
  const warmMarks = new Uint8Array(gray.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = ((top + y) * image.width + left + x) * 4;
      const red = image.data[offset];
      const green = image.data[offset + 1];
      const blue = image.data[offset + 2];
      const alpha = image.data[offset + 3];
      const index = y * width + x;
      gray[index] =
        ((red * 0.213 + green * 0.715 + blue * 0.072) * alpha) / 255 +
        255 -
        alpha;
      chroma[index] =
        ((Math.max(red, green, blue) - Math.min(red, green, blue)) * alpha) /
        255;
      warmMarks[index] = Number(
        x > 0 &&
          x < width - 1 &&
          y > 0 &&
          y < height - 1 &&
          alpha >= 200 &&
          red >= 75 &&
          red - green >= 17 &&
          red - blue >= 36,
      );
    }
  }

  // A local paper/background estimate keeps broad shadows and paper gradients out of the strokes.
  const step = Math.max(16, Math.round(Math.max(width, height) / 10));
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;
  const tones = new Uint8Array(cols * rows);
  const colors = new Uint8Array(tones.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const samples: number[] = [];
      const colorSamples: number[] = [];
      const centerX = Math.min(width - 1, col * step);
      const centerY = Math.min(height - 1, row * step);
      for (
        let y = Math.max(0, centerY - step);
        y < Math.min(height, centerY + step);
        y += 3
      ) {
        for (
          let x = Math.max(0, centerX - step);
          x < Math.min(width, centerX + step);
          x += 3
        ) {
          samples.push(gray[y * width + x]);
          colorSamples.push(chroma[y * width + x]);
        }
      }
      samples.sort((a, b) => a - b);
      colorSamples.sort((a, b) => a - b);
      tones[row * cols + col] = samples[Math.floor(samples.length * 0.8)];
      colors[row * cols + col] =
        colorSamples[Math.floor(colorSamples.length * 0.5)];
    }
  }

  const marks = new Uint8Array(gray.length);
  let darkCount = 0;
  let warmCount = 0;
  function estimate(values: Uint8Array, index: number, dx: number, dy: number) {
    return (
      (values[index] * (1 - dx) + values[index + 1] * dx) * (1 - dy) +
      (values[index + cols] * (1 - dx) + values[index + cols + 1] * dx) * dy
    );
  }
  for (let y = 1; y < height - 1; y++) {
    const row = Math.floor(y / step);
    const dy = y / step - row;
    for (let x = 1; x < width - 1; x++) {
      const col = Math.floor(x / step);
      const dx = x / step - col;
      const index = y * width + x;
      const sample = row * cols + col;
      const background = estimate(tones, sample, dx, dy);
      const contrast = background - gray[index];
      const colorContrast = chroma[index] - estimate(colors, sample, dx, dy);
      marks[index] = Number(
        contrast >= 27 || (contrast >= 8 && colorContrast >= 24),
      );
      darkCount += marks[index];
      warmCount += warmMarks[index];
    }
  }
  return {
    width,
    height,
    left,
    top,
    marks,
    warmMarks,
    density: darkCount / gray.length,
    warmDensity: warmCount / gray.length,
  };
}

function visitComponents(
  raster: MarkRaster,
  marks: Uint8Array,
  value: number,
  visit: (
    pixels: Int32Array,
    size: number,
    bounds: { width: number; height: number; perimeter: boolean },
  ) => void,
) {
  const { width, height } = raster;
  const seen = new Uint8Array(marks.length);
  const queue = new Int32Array(marks.length);
  let size = 0;
  function enqueue(index: number) {
    if (seen[index] || marks[index] !== value) return;
    seen[index] = 1;
    queue[size++] = index;
  }
  for (let index = 0; index < marks.length; index++) {
    if (seen[index] || marks[index] !== value) continue;
    size = 0;
    enqueue(index);
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    for (let head = 0; head < size; head++) {
      const pixel = queue[head];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      minX = Math.min(x, minX);
      minY = Math.min(y, minY);
      maxX = Math.max(x, maxX);
      maxY = Math.max(y, maxY);
      if (x > 0) enqueue(pixel - 1);
      if (x < width - 1) enqueue(pixel + 1);
      if (y > 0) enqueue(pixel - width);
      if (y < height - 1) enqueue(pixel + width);
    }
    visit(queue, size, {
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      perimeter:
        minX === 0 || minY === 0 || maxX === width - 1 || maxY === height - 1,
    });
  }
}

function cleanWarmBorder(raster: MarkRaster) {
  const { width, height, warmMarks } = raster;
  const marks = warmMarks.slice();
  visitComponents(raster, marks, 1, (pixels, size, bounds) => {
    if (size < width * height * 0.018) return;
    const aspect =
      Math.max(bounds.width, bounds.height) /
      Math.min(bounds.width, bounds.height);
    if (
      aspect < 3.5 ||
      (bounds.width < width * 0.64 && bounds.height < height * 0.64)
    )
      return;
    for (let index = 0; index < size; index++) marks[pixels[index]] = 0;
  });
  return marks;
}

function fillOutlinedMarks(raster: MarkRaster, marks: Uint8Array) {
  const maxHoleThickness = Math.max(
    5,
    Math.min(raster.width, raster.height) * 0.032,
  );
  visitComponents(raster, marks, 0, (pixels, size, bounds) => {
    if (
      bounds.perimeter ||
      size < 5 ||
      size > Math.max(bounds.width, bounds.height) * maxHoleThickness * 1.6
    )
      return;
    let xSum = 0;
    let ySum = 0;
    let xxSum = 0;
    let yySum = 0;
    let xySum = 0;
    for (let index = 0; index < size; index++) {
      const x = pixels[index] % raster.width;
      const y = Math.floor(pixels[index] / raster.width);
      xSum += x;
      ySum += y;
      xxSum += x * x;
      yySum += y * y;
      xySum += x * y;
    }
    const varianceX = (xxSum - (xSum * xSum) / size) / size;
    const varianceY = (yySum - (ySum * ySum) / size) / size;
    const covariance = (xySum - (xSum * ySum) / size) / size;
    const spread = Math.hypot(varianceX - varianceY, 2 * covariance);
    const major = (varianceX + varianceY + spread) / 2;
    const minor = (varianceX + varianceY - spread) / 2;
    if (major < minor * 16 || minor > maxHoleThickness ** 2 / 12) return;
    for (let index = 0; index < size; index++) marks[pixels[index]] = 1;
  });
}

function traceCenterlines(raster: MarkRaster, source: Uint8Array) {
  const { width } = raster;
  const marks = source.slice();
  let foreground: number[] = [];
  for (let index = 0; index < marks.length; index++) {
    if (marks[index]) foreground.push(index);
  }

  // Zhang-Suen thinning retains branches and reduces each thick stroke to its centerline.
  for (let iteration = 0; iteration < 28; iteration++) {
    let removed = 0;
    for (let pass = 0; pass < 2; pass++) {
      const pending: number[] = [];
      for (const index of foreground) {
        const north = marks[index - width];
        const ne = marks[index - width + 1];
        const east = marks[index + 1];
        const se = marks[index + width + 1];
        const south = marks[index + width];
        const sw = marks[index + width - 1];
        const west = marks[index - 1];
        const nw = marks[index - width - 1];
        const neighbors = north + ne + east + se + south + sw + west + nw;
        if (neighbors < 2 || neighbors > 6) continue;
        const transitions =
          (1 - north) * ne +
          (1 - ne) * east +
          (1 - east) * se +
          (1 - se) * south +
          (1 - south) * sw +
          (1 - sw) * west +
          (1 - west) * nw +
          (1 - nw) * north;
        if (transitions !== 1) continue;
        const joins =
          pass === 0
            ? north * east * south + east * south * west
            : north * east * west + north * south * west;
        if (joins === 0) pending.push(index);
      }
      for (const index of pending) marks[index] = 0;
      if (pending.length)
        foreground = foreground.filter((index) => marks[index]);
      removed += pending.length;
    }
    if (removed === 0) break;
  }
  return foreground.map((index) => ({
    x: index % width,
    y: Math.floor(index / width),
  }));
}

function extend(line: Line, ratio: number): MatchPoint {
  return {
    x: line.start.x + (line.end.x - line.start.x) * ratio,
    y: line.start.y + (line.end.y - line.start.y) * ratio,
  };
}

function distanceFromLine(point: MatchPoint, line: Line): number {
  return Math.abs(
    (point.x - line.start.x) * Math.sin(line.angle) -
      (point.y - line.start.y) * Math.cos(line.angle),
  );
}

function parameter(point: MatchPoint, line: Line): number {
  return (
    ((point.x - line.start.x) * Math.cos(line.angle) +
      (point.y - line.start.y) * Math.sin(line.angle)) /
    line.length
  );
}

function lineFromRun(
  run: { point: MatchPoint; along: number }[],
  binAngle: number,
  minimumLength: number,
): Line | null {
  const span = run[run.length - 1].along - run[0].along;
  if (span < minimumLength || run.length / span < 0.67) return null;
  const center = run.reduce(
    (sum, { point }) => ({
      x: sum.x + point.x / run.length,
      y: sum.y + point.y / run.length,
    }),
    { x: 0, y: 0 },
  );
  let varianceX = 0;
  let varianceY = 0;
  let covariance = 0;
  for (const { point } of run) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    varianceX += dx * dx;
    varianceY += dy * dy;
    covariance += dx * dy;
  }
  let angle = Math.atan2(2 * covariance, varianceX - varianceY) / 2;
  if (Math.cos(angle - binAngle) < 0) angle += Math.PI;
  if (Math.abs(Math.sin(angle - binAngle)) > 0.19) return null;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let first = Infinity;
  let last = -Infinity;
  let error = 0;
  for (const { point } of run) {
    const x = point.x - center.x;
    const y = point.y - center.y;
    const along = x * cos + y * sin;
    first = Math.min(first, along);
    last = Math.max(last, along);
    error += (x * sin - y * cos) ** 2;
  }
  const residual = Math.sqrt(error / run.length);
  return {
    start: { x: center.x + first * cos, y: center.y + first * sin },
    end: { x: center.x + last * cos, y: center.y + last * sin },
    angle,
    length: last - first,
    score: span / (0.85 + residual),
    support: run.map(({ point }) => point),
  };
}

function overlapsLine(a: Line, b: Line) {
  if (Math.abs(Math.sin(a.angle - b.angle)) > 0.075) return false;
  const starts = Math.min(parameter(a.start, b), parameter(a.end, b));
  const ends = Math.max(parameter(a.start, b), parameter(a.end, b));
  if (
    (Math.min(ends, 1) - Math.max(starts, 0)) * b.length <
    Math.min(a.length, b.length) * 0.6
  )
    return false;
  return (
    distanceFromLine(extend(a, 0.2), b) <= 3.6 &&
    distanceFromLine(extend(a, 0.8), b) <= 3.6
  );
}

function findLines(
  points: MatchPoint[],
  raster: MarkRaster,
  minimumLength: number,
) {
  const radius = Math.ceil(Math.hypot(raster.width, raster.height) / 2) + 3;
  const bins = radius * 2 + 1;
  const votes = new Uint32Array(ANGLES.length * bins);
  const stride = Math.max(1, Math.ceil(points.length / 18_000));
  const minimumVotes = Math.max(7, Math.floor((minimumLength * 0.45) / stride));
  for (let degree = 0; degree < ANGLES.length; degree++) {
    const { sin, cos } = ANGLES[degree];
    const offset = degree * bins + radius;
    for (let index = 0; index < points.length; index += stride) {
      const { x, y } = points[index];
      votes[offset + Math.round((y * cos - x * sin) / 2)]++;
    }
  }

  const peaks: { degree: number; rho: number; score: number }[] = [];
  for (let degree = 0; degree < ANGLES.length; degree++) {
    const offset = degree * bins;
    for (let bin = 1; bin < bins - 1; bin++) {
      const score = votes[offset + bin];
      if (
        score < minimumVotes ||
        score < votes[offset + bin - 1] ||
        score < votes[offset + bin + 1]
      )
        continue;
      peaks.push({ degree, rho: (bin - radius) * 2, score });
    }
  }
  peaks.sort((a, b) => b.score - a.score);

  const candidates: Line[] = [];
  const examined: typeof peaks = [];
  for (const peak of peaks) {
    if (examined.length >= 220) break;
    if (
      examined.some(
        (prior) =>
          Math.abs(prior.degree - peak.degree) <= 2 &&
          Math.abs(prior.rho - peak.rho) <= 4,
      )
    )
      continue;
    examined.push(peak);
    const { angle, sin, cos } = ANGLES[peak.degree];
    const nearby: { point: MatchPoint; along: number }[] = [];
    for (const point of points) {
      if (Math.abs(point.y * cos - point.x * sin - peak.rho) <= 2.8) {
        nearby.push({ point, along: point.x * cos + point.y * sin });
      }
    }
    nearby.sort((a, b) => a.along - b.along);
    let runStart = 0;
    for (let index = 1; index <= nearby.length; index++) {
      if (
        index < nearby.length &&
        nearby[index].along - nearby[index - 1].along <= 4
      )
        continue;
      if (index - runStart >= 6) {
        const line = lineFromRun(
          nearby.slice(runStart, index),
          angle,
          minimumLength,
        );
        if (line) candidates.push(line);
      }
      runStart = index;
    }
  }

  const lines: Line[] = [];
  const explained = new Set<MatchPoint>();
  candidates.sort((a, b) => b.score - a.score);
  for (const line of candidates) {
    const independentPoints = line.support.filter(
      (point) => !explained.has(point),
    ).length;
    if (
      independentPoints <
      Math.max(line.support.length * 0.52, minimumLength * 0.48)
    )
      continue;
    if (lines.some((existing) => overlapsLine(line, existing))) continue;
    lines.push(line);
    for (const point of line.support) explained.add(point);
    if (lines.length === 84) break;
  }
  return lines;
}

function lineIntersection(a: Line, b: Line): MatchPoint | null {
  const ax = a.end.x - a.start.x;
  const ay = a.end.y - a.start.y;
  const bx = b.end.x - b.start.x;
  const by = b.end.y - b.start.y;
  const denominator = ax * by - ay * bx;
  if (Math.abs(denominator) < a.length * b.length * 0.22) return null;
  const abx = b.start.x - a.start.x;
  const aby = b.start.y - a.start.y;
  return extend(a, (abx * by - aby * bx) / denominator);
}

function intersectionBreaks(lines: Line[], slack: number): MatchPoint[][] {
  const breaks = lines.map((): MatchPoint[] => []);
  for (const [i, a] of lines.entries()) {
    for (let j = i + 1; j < lines.length; j++) {
      const b = lines[j];
      const joint = lineIntersection(a, b);
      if (!joint) continue;
      const alongA = parameter(joint, a) * a.length;
      const alongB = parameter(joint, b) * b.length;
      if (
        alongA < -slack ||
        alongA > a.length + slack ||
        alongB < -slack ||
        alongB > b.length + slack
      )
        continue;
      breaks[i].push(joint);
      breaks[j].push(joint);
    }
  }
  return breaks;
}

function divideLines(
  lines: Line[],
  breaks: MatchPoint[][],
  slack: number,
  minimumLength: number,
) {
  return lines.flatMap((line, index) => {
    const joints = breaks[index];
    if (!joints.some((point) => distance(point, line.start) <= slack))
      joints.push(line.start);
    if (!joints.some((point) => distance(point, line.end) <= slack))
      joints.push(line.end);
    joints.sort((a, b) => parameter(a, line) - parameter(b, line));
    const edges: { start: MatchPoint; end: MatchPoint }[] = [];
    for (const end of joints.slice(1)) {
      const start = edges.at(-1)?.end ?? joints[0];
      if (distance(start, end) >= minimumLength) edges.push({ start, end });
    }
    return edges;
  });
}

function commonMatchLength(segments: Segment[]) {
  if (segments.length < 5) return undefined;
  const lengths = segments
    .map(({ start, end }) => distance(start, end))
    .sort((a, b) => a - b);
  const candidates = lengths
    .map((length) => {
      const similar = lengths.filter(
        (other) => Math.abs(other / length - 1) < 0.14,
      );
      const multiples = lengths.filter((other) => {
        const ratio = other / length;
        return ratio >= 1.8 && Math.abs(ratio - Math.round(ratio)) < 0.15;
      });
      const score =
        similar.length >= 3 && multiples.length
          ? similar.length + multiples.length * 0.5
          : 0;
      return { length: similar[Math.floor(similar.length / 2)], score };
    })
    .sort((a, b) => b.score - a.score);
  return candidates[0]?.score > 0 ? candidates[0].length : undefined;
}

function snapSegments(segments: Segment[], slack: number) {
  const groups: { point: MatchPoint; count: number }[] = [];
  const groupFor = (point: MatchPoint) => {
    const existing = groups.find(
      (group) => distance(point, group.point) <= slack,
    );
    if (existing) {
      existing.count++;
      existing.point.x += (point.x - existing.point.x) / existing.count;
      existing.point.y += (point.y - existing.point.y) / existing.count;
      return existing;
    }
    const group = { point: { ...point }, count: 1 };
    groups.push(group);
    return group;
  };
  const pairs = segments.map(
    ({ start, end }) => [groupFor(start), groupFor(end)] as const,
  );
  return pairs.flatMap(([start, end], index) => {
    if (start === end) return [];
    if (
      pairs
        .slice(0, index)
        .some(
          ([a, b]) => (a === start && b === end) || (b === start && a === end),
        )
    )
      return [];
    return [{ start: start.point, end: end.point }];
  });
}

function connectedPatterns(segments: Segment[], joinGap: number) {
  const incidence = new Map<MatchPoint, Segment[]>();
  const anchors = new Map<MatchPoint, MatchPoint>();
  const findAnchor = (point: MatchPoint) => {
    const existing = anchors.get(point);
    if (existing) return existing;
    const anchor =
      [...incidence.keys()].find(
        (candidate) => distance(point, candidate) <= joinGap,
      ) ?? point;
    anchors.set(point, anchor);
    return anchor;
  };
  for (const segment of segments) {
    for (const point of [findAnchor(segment.start), findAnchor(segment.end)]) {
      const connected = incidence.get(point);
      if (connected) connected.push(segment);
      else incidence.set(point, [segment]);
    }
  }
  const visited = new Set<Segment>();
  const groups: { segments: Segment[]; hasCycle: boolean }[] = [];
  for (const start of segments) {
    if (visited.has(start)) continue;
    const queue = new Set([start]);
    const points = new Set<MatchPoint>();
    for (const segment of queue) {
      visited.add(segment);
      for (const point of [
        findAnchor(segment.start),
        findAnchor(segment.end),
      ]) {
        points.add(point);
        for (const connected of incidence.get(point) ?? [])
          queue.add(connected);
      }
    }
    groups.push({ segments: [...queue], hasCycle: queue.size >= points.size });
  }
  const largestCycleGroup = Math.max(
    0,
    ...groups
      .filter(({ hasCycle }) => hasCycle)
      .map((group) => group.segments.length),
  );
  if (!largestCycleGroup) return [];
  const active = groups.filter(
    (group) =>
      group.hasCycle ||
      group.segments.length >= Math.max(3, largestCycleGroup * 0.32),
  );
  return active.flatMap((group) => group.segments);
}

function hasNearbyMark(
  raster: MarkRaster,
  marks: Uint8Array,
  x: number,
  y: number,
  radius: number,
) {
  for (
    let row = Math.max(0, Math.ceil(y - radius));
    row <= Math.min(raster.height - 1, y + radius);
    row++
  ) {
    for (
      let col = Math.max(0, Math.ceil(x - radius));
      col <= Math.min(raster.width - 1, x + radius);
      col++
    ) {
      if (
        marks[row * raster.width + col] &&
        (col - x) ** 2 + (row - y) ** 2 <= radius ** 2
      )
        return true;
    }
  }
  return false;
}

function focusColorPattern(
  raster: MarkRaster,
  marks: Uint8Array,
  segments: Segment[],
  padding: number,
) {
  const points = segments.flatMap(({ start, end }) => [start, end]);
  const x = Math.max(
    0,
    Math.floor(Math.min(...points.map((point) => point.x)) - padding),
  );
  const y = Math.max(
    0,
    Math.floor(Math.min(...points.map((point) => point.y)) - padding),
  );
  const width =
    Math.min(
      raster.width,
      Math.ceil(Math.max(...points.map((point) => point.x)) + padding),
    ) - x;
  const height =
    Math.min(
      raster.height,
      Math.ceil(Math.max(...points.map((point) => point.y)) + padding),
    ) - y;
  if (width * height > raster.width * raster.height * 0.73) return null;
  const region = new Uint8Array(width * height);
  for (let row = 1; row < height - 1; row++) {
    const start = (y + row) * raster.width + x + 1;
    region.set(marks.subarray(start, start + width - 2), row * width + 1);
  }
  return {
    width,
    height,
    left: raster.left + x,
    top: raster.top + y,
    marks: region,
    warmMarks: region,
    density: raster.density,
    warmDensity: raster.warmDensity,
  };
}

export function recognizeMatchstickPixels(
  image: PhotoPixels,
  options: MatchstickPhotoOptions = {},
): MatchstickPhotoResult {
  const { width, height } = image;
  const warnings: string[] = [];
  const raster = rasterize(image, options.crop);
  if (!raster || (raster.density < 0.0004 && raster.warmDensity < 0.0004)) {
    return {
      sticks: [],
      width,
      height,
      warnings: ['没有找到清晰的火柴图案。试着正对图案拍照，或框选图案区域。'],
    };
  }
  const minimumLineLength = (source: MarkRaster) =>
    Math.max(12, Math.min(source.width, source.height) * 0.046);
  function detect(source: MarkRaster, marks: Uint8Array, colorOnly = false) {
    const minimumLength = minimumLineLength(source);
    const lines = findLines(
      traceCenterlines(source, marks),
      source,
      minimumLength,
    );
    const medianLength =
      lines.map((line) => line.length).sort((a, b) => a - b)[
        Math.floor(lines.length / 2)
      ] ?? minimumLength;
    const slack = Math.min(
      13,
      Math.max(4.5, medianLength * (colorOnly ? 0.17 : 0.092)),
    );
    return {
      lines,
      segments: snapSegments(
        divideLines(
          lines,
          intersectionBreaks(lines, slack),
          slack,
          minimumLength * 0.72,
        ),
        slack,
      ),
      joinGap: Math.min(17, medianLength * 0.28),
    };
  }
  const warm =
    raster.warmDensity > 0.001 && raster.warmDensity < 0.28
      ? cleanWarmBorder(raster)
      : null;
  const warmResult = warm ? detect(raster, warm, true) : null;
  const primary = warmResult
    ? connectedPatterns(warmResult.segments, warmResult.joinGap)
    : [];
  const fallback = () => {
    if (raster.density > 0.38) return { lines: [], segments: [] };
    fillOutlinedMarks(raster, raster.marks);
    return detect(raster, raster.marks);
  };
  const { lines, segments } =
    primary.length && warmResult
      ? { lines: warmResult.lines, segments: primary }
      : fallback();
  function rectify(source: MarkRaster, marks: Uint8Array, pattern: Segment[]) {
    return rectifyOrthogonalMatches(
      pattern.map((segment, index) => ({ ...segment, id: String(index) })),
      (x, y, radius) => hasNearbyMark(source, marks, x, y, radius),
    );
  }
  const rectified = (() => {
    if (
      !warm ||
      !warmResult ||
      !primary.length ||
      options.matchLength !== undefined
    )
      return null;
    const original = rectify(raster, warm, primary);
    if (options.crop) return original;
    const focus = focusColorPattern(
      raster,
      warm,
      primary,
      Math.max(12, warmResult.joinGap * 2.6),
    );
    if (!focus) return original;
    const focusedResult = detect(focus, focus.warmMarks, true);
    const focusedPattern = connectedPatterns(
      focusedResult.segments,
      focusedResult.joinGap,
    );
    const focusedModel = rectify(focus, focus.warmMarks, focusedPattern);
    if (!focusedModel || (original?.length ?? 0) > focusedModel.length)
      return original;
    const offset = ({ x, y }: MatchPoint) => ({
      x: x + focus.left - raster.left,
      y: y + focus.top - raster.top,
    });
    return focusedModel.map(({ id, start, end }) => ({
      id,
      start: offset(start),
      end: offset(end),
    }));
  })();
  const matchLength =
    Number.isFinite(options.matchLength) &&
    (options.matchLength ?? 0) >= minimumLineLength(raster) * 0.6
      ? options.matchLength
      : commonMatchLength(segments);
  let inferredJoins = false;
  const edges =
    rectified ??
    segments.flatMap((segment) => {
      if (!matchLength) return [segment];
      const ratio = distance(segment.start, segment.end) / matchLength;
      const count = Math.round(ratio);
      if (count < 2 || count > 12 || Math.abs(ratio - count) > 0.18)
        return [segment];
      inferredJoins = true;
      const pointAt = (index: number) => ({
        x:
          segment.start.x + ((segment.end.x - segment.start.x) * index) / count,
        y:
          segment.start.y + ((segment.end.y - segment.start.y) * index) / count,
      });
      return Array.from({ length: count }, (_, index) => ({
        start: pointAt(index),
        end: pointAt(index + 1),
      }));
    });

  if (!edges.length)
    warnings.push('没有找到清晰的火柴图案。试着正对图案拍照，或框选图案区域。');
  else if (!rectified && (lines.length === 84 || raster.density > 0.17))
    warnings.push('图案周围有较多线条，建议框选后重识别。');
  if (inferredJoins && options.matchLength === undefined)
    warnings.push('部分相连的火柴按常见长度分根，请对照原图核对。');
  const place = ({ x, y }: MatchPoint): MatchPoint => ({
    x: x + raster.left,
    y: y + raster.top,
  });
  const sticks = edges.map(({ start, end }, index) => ({
    id: `photo-${index + 1}`,
    start: place(start),
    end: place(end),
  }));
  return { sticks, width, height, warnings };
}
