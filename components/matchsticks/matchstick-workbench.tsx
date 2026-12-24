'use client';

import {
  Camera,
  Crop,
  Eye,
  EyeOff,
  Grid3X3,
  Hand,
  ImagePlus,
  Maximize,
  Minus,
  PencilRuler,
  Plus,
  RotateCcw,
  Trash2,
  Triangle,
  Undo2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  analyzeMatchRemoval,
  findMatchShapes,
  makeSquareGrid,
  makeTriangleGrid,
  type MatchPoint,
  type MatchShape,
  type MatchStick,
  type MatchStickColor,
} from '@/lib/matchsticks/geometry';
import { paddedMatchstickView } from '@/lib/matchsticks/layout';
import { groupMatchShapes } from '@/lib/matchsticks/size-groups';
import {
  MatchstickBoard,
  type BoardMode,
  type BoardView,
} from './matchstick-board';
import styles from './matchstick-workbench.module.css';

const PRESETS = [
  { id: 'squares', label: '正方形拼图', icon: Grid3X3 },
  { id: 'triangles', label: '三角形拼图', icon: Triangle },
  { id: 'custom', label: '自定义', icon: PencilRuler },
] as const;

type Preset = (typeof PRESETS)[number]['id'];
const CUSTOM_GRIDS = [
  { id: 'customSquares', label: '方格', icon: Grid3X3 },
  { id: 'customTriangles', label: '三角格', icon: Triangle },
] as const;
type CustomGrid = (typeof CUSTOM_GRIDS)[number]['id'];
type BoardId = Exclude<Preset, 'custom'> | CustomGrid | 'photo';

const STICK_COLORS = [
  { id: 'red', label: '红色' },
  { id: 'blue', label: '蓝色' },
] as const;

type Photo = {
  file: File;
  url: string;
  width: number;
  height: number;
  region?: BoardView;
};

type TrialStep = {
  removed: ReadonlySet<string>;
  action: 'remove' | 'restore' | 'restore-all';
  id?: string;
};

type Workspace = {
  layouts: MatchStick[][];
  steps: TrialStep[];
  mode: BoardMode;
  grid: boolean;
  view?: BoardView;
};

const NO_REMOVALS: ReadonlySet<string> = new Set();
const NO_SHAPES: MatchShape[] = [];
const TRIANGLE_HEIGHT = Math.sqrt(3) / 2;
const EMPTY_VIEW = { x: -4, y: -3, width: 8, height: 6 };

function makeWorkspace(
  sticks: MatchStick[],
  grid: boolean,
  mode: BoardMode = 'add',
): Workspace {
  return { layouts: [sticks], steps: [], mode, grid };
}

function initialWorkspaces(): Record<BoardId, Workspace> {
  // Start the odd-sized triangle on the same lattice as the repeating guides.
  const triangle = makeTriangleGrid(3).map(({ id, start, end }) => ({
    id,
    start: { x: start.x - 0.5, y: start.y },
    end: { x: end.x - 0.5, y: end.y },
  }));
  return {
    squares: makeWorkspace(makeSquareGrid(2, 2), true),
    triangles: makeWorkspace(triangle, true),
    customSquares: makeWorkspace([], true),
    customTriangles: makeWorkspace([], true),
    photo: makeWorkspace([], false),
  };
}

function fillCanvas(view: BoardView, ratio: number | undefined): BoardView {
  if (!ratio) return view;
  const width = Math.max(view.width, view.height * ratio);
  const height = Math.max(view.height, view.width / ratio);
  return {
    x: view.x - (width - view.width) / 2,
    y: view.y - (height - view.height) / 2,
    width,
    height,
  };
}

function pointDistance(a: MatchPoint, b: MatchPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function fitSticks(sticks: readonly MatchStick[]): BoardView {
  if (!sticks.length) return EMPTY_VIEW;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { start, end } of sticks) {
    left = Math.min(left, start.x, end.x);
    right = Math.max(right, start.x, end.x);
    top = Math.min(top, start.y, end.y);
    bottom = Math.max(bottom, start.y, end.y);
  }
  return paddedMatchstickView(
    { x: left, y: top, width: right - left, height: bottom - top },
    1.25,
  );
}

function photoView(photo: Photo, crop: boolean): BoardView {
  if (!photo.region || crop)
    return { x: 0, y: 0, width: photo.width, height: photo.height };
  const { x, y, width, height } = photo.region;
  return {
    x: x * photo.width,
    y: y * photo.height,
    width: width * photo.width,
    height: height * photo.height,
  };
}

function fitPhotoSticks(
  sticks: readonly MatchStick[],
  photo: Photo,
): BoardView {
  if (!sticks.length) return photoView(photo, false);
  const bounds = fitSticks(sticks);
  const pad = Math.max(bounds.width, bounds.height) * 0.09;
  return {
    x: bounds.x - pad,
    y: bounds.y - pad,
    width: bounds.width + 2 * pad,
    height: bounds.height + 2 * pad,
  };
}

function snapToGrid(point: MatchPoint, triangle: boolean): MatchPoint {
  if (!triangle) return { x: Math.round(point.x), y: Math.round(point.y) };
  const nearestRow = Math.round(point.y / TRIANGLE_HEIGHT);
  const candidates = [nearestRow - 1, nearestRow, nearestRow + 1].map((row) => {
    const offset = Math.abs(row % 2) / 2;
    return {
      x: Math.round(point.x - offset) + offset,
      y: row * TRIANGLE_HEIGHT,
    };
  });
  return candidates.reduce((best, candidate) =>
    pointDistance(point, candidate) < pointDistance(point, best)
      ? candidate
      : best,
  );
}

function snapToPhoto(
  point: MatchPoint,
  sticks: readonly MatchStick[],
  tolerance: number,
) {
  let closest = point;
  let minDistance = tolerance;
  for (const { start, end } of sticks) {
    for (const candidate of [start, end]) {
      const distance = pointDistance(point, candidate);
      if (distance < minDistance) {
        closest = candidate;
        minDistance = distance;
      }
    }
  }
  return closest;
}

function containsSegment(
  sticks: readonly MatchStick[],
  start: MatchPoint,
  end: MatchPoint,
) {
  const samePoint = (a: MatchPoint, b: MatchPoint) =>
    pointDistance(a, b) < 1e-6;
  return sticks.some(
    (stick) =>
      (samePoint(stick.start, start) && samePoint(stick.end, end)) ||
      (samePoint(stick.start, end) && samePoint(stick.end, start)),
  );
}

function toggleRemoval(removed: ReadonlySet<string>, id: string): TrialStep {
  const next = new Set(removed);
  const restoring = next.delete(id);
  if (!restoring) next.add(id);
  return { removed: next, id, action: restoring ? 'restore' : 'remove' };
}

function countShapes(shapes: readonly MatchShape[]) {
  const square = shapes.filter(({ kind }) => kind === 'square').length;
  return { square, triangle: shapes.length - square };
}

function describeStep(step: TrialStep, sticks: readonly MatchStick[]) {
  if (step.action === 'restore-all') return '全部放回';
  const number = sticks.findIndex(({ id }) => id === step.id) + 1;
  return (step.action === 'restore' ? '放回' : '取走') + '第 ' + number + ' 根';
}

function MatchstickStats({
  sticks,
  shapes,
  steps,
  remaining,
}: {
  sticks: readonly MatchStick[];
  shapes: readonly MatchShape[];
  steps: readonly TrialStep[];
  remaining: readonly MatchShape[];
}) {
  const groups = useMemo(
    () => groupMatchShapes(shapes, sticks),
    [shapes, sticks],
  );
  const removed = steps.at(-1)?.removed ?? NO_REMOVALS;
  const original = countShapes(shapes);
  const current = countShapes(remaining);
  const metrics = [
    {
      label: '火柴',
      count: sticks.length - removed.size,
      initial: sticks.length,
      unit: '根',
    },
    {
      label: '正方形',
      count: current.square,
      initial: original.square,
      unit: '个',
    },
    {
      label: '三角形',
      count: current.triangle,
      initial: original.triangle,
      unit: '个',
    },
  ];
  function rowCounts(excluded: ReadonlySet<string>) {
    const bySize = groups.map(
      ({ shapes: group }) =>
        analyzeMatchRemoval(group, excluded).remaining.length,
    );
    return [
      sticks.length - excluded.size,
      ...bySize,
      bySize.reduce((sum, count) => sum + count, 0),
    ];
  }
  const initialCounts = rowCounts(NO_REMOVALS);
  const rows = [
    { label: '原来', action: '', counts: initialCounts },
    ...(steps.length
      ? steps.map((step, index) => ({
          label: '第 ' + (index + 1) + ' 步',
          action: describeStep(step, sticks),
          counts: rowCounts(step.removed),
        }))
      : [{ label: '当前', action: '', counts: initialCounts }]),
  ];

  return (
    <aside className={styles.results} aria-label="图形统计">
      <div className={styles.counts}>
        <h2>当前数量</h2>
        <dl className={styles.metrics} aria-live="polite" aria-atomic="true">
          {metrics.map(({ label, count, initial, unit }) => (
            <div key={label} className={styles.metric}>
              <dt>{label}</dt>
              <dd className={styles.metricValue + ' dake-number'}>
                {count}
                <span>{unit}</span>
              </dd>
              {count !== initial && (
                <dd className={styles.delta}>少了 {initial - count}</dd>
              )}
            </div>
          ))}
        </dl>
      </div>
      <section
        className={styles.shapeCounts}
        aria-labelledby="matchstick-size-title"
      >
        <h3 id="matchstick-size-title">按尺寸统计</h3>
        <div className={styles.sizeTableScroll}>
          <table
            className={styles.sizeTable}
            aria-labelledby="matchstick-size-title"
          >
            <thead>
              <tr>
                <th scope="col">步骤</th>
                <th scope="col">火柴</th>
                {groups.map(({ key, label }) => (
                  <th key={key} scope="col">
                    {label}
                  </th>
                ))}
                <th scope="col">合计</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, action, counts }, index) => (
                <tr key={label} data-selected={index === rows.length - 1}>
                  <th scope="row" aria-label={label}>
                    {label}
                    {action && <small>{action}</small>}
                  </th>
                  {counts.map((count, column) => {
                    const change =
                      count - (rows[index - 1]?.counts[column] ?? count);
                    return (
                      <td key={column} className="dake-number">
                        {count}
                        {change !== 0 && (
                          <span
                            className={styles.change}
                            data-direction={change < 0 ? 'loss' : 'gain'}
                          >
                            {change < 0 ? '−' : '+'}
                            {Math.abs(change)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </aside>
  );
}

async function readPhotoSize(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return { width: image.naturalWidth, height: image.naturalHeight };
}

export function MatchstickWorkbench() {
  const [preset, setPreset] = useState<Preset>('squares');
  const [customGrid, setCustomGrid] = useState<CustomGrid>('customSquares');
  const [stickColor, setStickColor] = useState<MatchStickColor>('red');
  const [boards, setBoards] = useState(initialWorkspaces);
  const [photo, setPhoto] = useState<Photo>();
  const [showPhoto, setShowPhoto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<MatchPoint>();
  const [panMode, setPanMode] = useState(false);
  const [canvasRatio, setCanvasRatio] = useState<number>();
  const canvasSurface = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const uploadId = useRef(0);
  const manualId = useRef(0);

  useEffect(
    () => () => {
      if (photo?.url) URL.revokeObjectURL(photo.url);
    },
    [photo?.url],
  );
  useEffect(
    () => () => {
      uploadId.current += 1;
    },
    [],
  );
  useEffect(() => {
    const surface = canvasSurface.current;
    if (!surface || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width && contentRect.height) {
        setCanvasRatio(contentRect.width / contentRect.height);
      }
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);

  const active = photo ? 'photo' : preset === 'custom' ? customGrid : preset;
  const workspace = boards[active];
  const { mode, grid, steps, layouts } = workspace;
  const custom = active === 'customSquares' || active === 'customTriangles';
  const triangularGrid = active === 'triangles' || active === 'customTriangles';
  const sticks = layouts[layouts.length - 1];
  const trial = mode === 'try';
  const cropping = mode === 'crop';
  const visiblePhoto = photo && (showPhoto || !trial) ? photo : undefined;
  const baseView = useMemo(() => {
    if (!photo) return fitSticks(sticks);
    return visiblePhoto
      ? photoView(photo, cropping)
      : fitPhotoSticks(sticks, photo);
  }, [sticks, photo, visiblePhoto, cropping]);
  const view = fillCanvas(
    cropping ? baseView : (workspace.view ?? baseView),
    canvasRatio,
  );
  const lastStep = steps.at(-1);
  const removed = lastStep?.removed ?? NO_REMOVALS;
  const shapes = useMemo(
    () => (custom ? NO_SHAPES : findMatchShapes(sticks)),
    [custom, sticks],
  );
  const { remaining } = useMemo(
    () => analyzeMatchRemoval(shapes, removed),
    [shapes, removed],
  );
  const canUndo = trial ? steps.length > 0 : layouts.length > 1;
  const gridStep = photo ? Math.max(photo.width, photo.height) / 12 : 1;

  function updateBoard(update: (current: Workspace) => Partial<Workspace>) {
    setBoards((current) => ({
      ...current,
      [active]: { ...current[active], ...update(current[active]) },
    }));
  }

  function resetPointerState() {
    setPending(undefined);
    setPanMode(false);
  }

  function changeMode(next: BoardMode) {
    resetPointerState();
    setMessage('');
    updateBoard(() => ({
      mode: next,
      steps: [],
      ...(next === 'crop' ? { view: undefined } : {}),
    }));
  }

  function selectPreset(next: Preset) {
    if (next === preset && !photo && !busy) return;
    uploadId.current += 1;
    setBusy(false);
    setPreset(next);
    setPhoto(undefined);
    setMessage('');
    resetPointerState();
  }

  function selectCustomGrid(next: CustomGrid) {
    if (next === customGrid) return;
    setCustomGrid(next);
    setMessage('');
    resetPointerState();
  }

  function commitLayout(next: MatchStick[]) {
    updateBoard((current) => ({
      layouts: [...current.layouts, next],
      view: current.view ?? view,
    }));
    setMessage('');
  }

  function undo() {
    if (!canUndo || busy) return;
    updateBoard((current) =>
      trial
        ? { steps: current.steps.slice(0, -1) }
        : { layouts: current.layouts.slice(0, -1) },
    );
    setPending(undefined);
    setMessage('');
  }

  function addTrialStep(step: TrialStep) {
    updateBoard((current) => ({ steps: [...current.steps, step] }));
  }

  function activateStick(id: string) {
    if (busy || panMode) return;
    if (mode === 'delete') {
      commitLayout(sticks.filter((stick) => stick.id !== id));
    } else if (trial) {
      addTrialStep(toggleRemoval(removed, id));
    }
  }

  async function loadPhoto(file: File, region?: BoardView) {
    const request = ++uploadId.current;
    const url = URL.createObjectURL(file);
    setBusy(true);
    setMessage('');
    let retained = false;

    function applyPhoto(
      size: { width: number; height: number },
      detected: MatchStick[],
      status: string,
    ) {
      if (request !== uploadId.current) return;
      retained = true;
      setPhoto({ file, url, ...size, region });
      setShowPhoto(true);
      setBoards((current) => ({
        ...current,
        photo: makeWorkspace(
          detected,
          current.photo.grid,
          detected.length ? 'try' : 'add',
        ),
      }));
      resetPointerState();
      setMessage(status);
    }

    try {
      const { recognizeMatchstickPhoto } =
        await import('@/lib/matchsticks/photo');
      const result = await recognizeMatchstickPhoto(file, { crop: region });
      const status = result.sticks.length
        ? [
            '识别到 ' + result.sticks.length + ' 根火柴。',
            ...result.warnings,
          ].join(' ')
        : '未识别到清晰的火柴。可以手动补画，或框选重识别。';
      applyPhoto(result, result.sticks, status);
    } catch {
      try {
        const size = await readPhotoSize(url);
        applyPhoto(size, [], '可以沿原图点选两个端点，逐根补上火柴。');
      } catch {
        if (request === uploadId.current)
          setMessage('无法读取这张照片。请换一张 JPG、PNG 或 WebP 图片。');
      }
    } finally {
      if (!retained) URL.revokeObjectURL(url);
      if (request === uploadId.current) setBusy(false);
    }
  }

  function activatePoint(point: MatchPoint, vertexTolerance = 0.15) {
    if (busy || panMode || (mode !== 'add' && !cropping)) return;
    const bounds = cropping ? baseView : view;
    if (
      point.x < bounds.x ||
      point.x > bounds.x + bounds.width ||
      point.y < bounds.y ||
      point.y > bounds.y + bounds.height
    )
      return;
    const tolerance = Math.min(view.width, view.height) * 0.025;
    const end = cropping
      ? point
      : photo
        ? snapToPhoto(point, sticks, tolerance)
        : snapToGrid(point, triangularGrid);
    if (custom && pointDistance(point, end) > vertexTolerance) {
      setMessage('请点网格顶点。');
      return;
    }
    if (!pending) {
      setPending(end);
      setMessage('');
      return;
    }
    if (cropping && photo) {
      const region = {
        x: Math.min(pending.x, end.x) / photo.width,
        y: Math.min(pending.y, end.y) / photo.height,
        width: Math.abs(pending.x - end.x) / photo.width,
        height: Math.abs(pending.y - end.y) / photo.height,
      };
      setPending(undefined);
      if (region.width < 0.025 || region.height < 0.025) {
        setMessage('选框太小。请在图形的相对两个角各点一次。');
      } else {
        void loadPhoto(photo.file, region);
      }
      return;
    }

    const length = pointDistance(pending, end);
    if (custom && length === 0) {
      setPending(undefined);
      setMessage('');
      return;
    }
    if (photo ? length < tolerance * 0.4 : Math.abs(length - 1) > 1e-6) {
      setMessage(
        photo ? '请选择两个不同的端点。' : '请点相邻的格点来放一根火柴。',
      );
      return;
    }
    setPending(undefined);
    if (containsSegment(sticks, pending, end)) {
      setMessage('这两个端点之间已经有一根火柴。');
      return;
    }
    commitLayout([
      ...sticks,
      {
        id: 'manual-' + ++manualId.current,
        start: pending,
        end,
        ...(custom ? { color: stickColor } : {}),
      },
    ]);
  }

  function panBoard(dx: number, dy: number) {
    updateBoard((current) => {
      const previous = current.view ?? baseView;
      return { view: { ...previous, x: previous.x + dx, y: previous.y + dy } };
    });
  }

  function zoomBoard(factor: number, anchor?: MatchPoint) {
    if (cropping || busy) return;
    updateBoard((current) => {
      const previous = current.view ?? baseView;
      const minimum = photo ? Math.max(photo.width, photo.height) / 32 : 1.2;
      const maximum = photo ? Math.max(photo.width, photo.height) * 4 : 100;
      const span = Math.max(previous.width, previous.height);
      const scale = Math.min(maximum, Math.max(minimum, span / factor)) / span;
      const center = anchor ?? {
        x: previous.x + previous.width / 2,
        y: previous.y + previous.height / 2,
      };
      return {
        view: {
          x: center.x + (previous.x - center.x) * scale,
          y: center.y + (previous.y - center.y) * scale,
          width: previous.width * scale,
          height: previous.height * scale,
        },
      };
    });
  }

  const boardHint = panMode
    ? '按住画布拖动。'
    : {
        try: '点火柴取走或放回，右侧会记录每一步。',
        add: pending
          ? custom
            ? '再点一个相邻的顶点。'
            : '再点火柴的另一端。'
          : photo
            ? '沿原图点选火柴的两个端点。'
            : '点两个相邻的网格顶点，加一根火柴。',
        delete: '点选要删除的火柴。',
        crop: pending
          ? '点图形外侧的对角，开始重识别。'
          : '点图形外侧的一角，再点对角。',
      }[mode];

  return (
    <section
      className={styles.workbench}
      aria-labelledby="matchsticks-title"
      onKeyDown={(event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'z'
        ) {
          event.preventDefault();
          undo();
        }
      }}
    >
      <header className={styles.header}>
        <h1 id="matchsticks-title">火柴棍实验</h1>
        {!custom && (
          <div className={styles.actions}>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <ImagePlus aria-hidden="true" /> 选照片
            </Button>
            <Button
              disabled={busy}
              onClick={() => cameraInput.current?.click()}
            >
              <Camera aria-hidden="true" /> 拍照建模
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              aria-label="选择火柴题照片"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void loadPhoto(file);
                event.currentTarget.value = '';
              }}
            />
            <input
              ref={cameraInput}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="拍摄火柴题照片"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void loadPhoto(file);
                event.currentTarget.value = '';
              }}
            />
          </div>
        )}
      </header>
      <div className={styles.presets} role="group" aria-label="拼图类型">
        {PRESETS.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            variant={preset === id && !photo ? 'secondary' : 'outline'}
            aria-pressed={preset === id && !photo}
            onClick={() => selectPreset(id)}
          >
            <Icon aria-hidden="true" /> {label}
          </Button>
        ))}
      </div>

      <div className={styles.layout} data-free={custom}>
        <div className={styles.workspace}>
          <div className={styles.boardHeader}>
            <div>
              <h2>
                {custom
                  ? '自定义拼图'
                  : photo
                    ? '照片模型'
                    : trial
                      ? '试拆拼图'
                      : '编辑拼图'}
              </h2>
              <p>{boardHint}</p>
            </div>
            {custom && (
              <span className={styles.stickCount} aria-live="polite">
                当前 {sticks.length} 根火柴
              </span>
            )}
          </div>

          {custom && (
            <div className={styles.canvasToolbar + ' ' + styles.customToolbar}>
              <div
                className={styles.customOptions}
                role="group"
                aria-label="自定义网格"
              >
                {CUSTOM_GRIDS.map(({ id, label, icon: Icon }) => (
                  <Button
                    key={id}
                    variant={id === customGrid ? 'secondary' : 'outline'}
                    aria-pressed={id === customGrid}
                    onClick={() => selectCustomGrid(id)}
                  >
                    <Icon aria-hidden="true" /> {label}
                  </Button>
                ))}
              </div>
              <div
                className={styles.customOptions}
                role="group"
                aria-label="火柴颜色"
              >
                {STICK_COLORS.map(({ id, label }) => (
                  <Button
                    key={id}
                    variant={id === stickColor ? 'secondary' : 'outline'}
                    aria-pressed={id === stickColor}
                    onClick={() => setStickColor(id)}
                  >
                    <span
                      className={styles.colorSwatch}
                      data-color={id}
                      aria-hidden="true"
                    />
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div
            className={styles.canvasToolbar}
            role="group"
            aria-label="画布操作"
          >
            <Button
              variant={grid ? 'secondary' : 'outline'}
              aria-pressed={grid}
              disabled={cropping}
              onClick={() =>
                updateBoard((current) => ({ grid: !current.grid }))
              }
            >
              <Grid3X3 aria-hidden="true" /> 底纹
            </Button>
            <Button
              variant="outline"
              aria-label="缩小"
              title="缩小"
              disabled={cropping || busy}
              onClick={() => zoomBoard(0.8)}
            >
              <Minus aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              aria-label="放大"
              title="放大"
              disabled={cropping || busy}
              onClick={() => zoomBoard(1.25)}
            >
              <Plus aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              aria-label="适应画布"
              title="适应画布"
              disabled={cropping || busy}
              onClick={() => updateBoard(() => ({ view: undefined }))}
            >
              <Maximize aria-hidden="true" />
            </Button>
            <Button
              variant={panMode ? 'secondary' : 'outline'}
              aria-pressed={panMode}
              disabled={cropping || busy}
              onClick={() => {
                setPending(undefined);
                setPanMode(!panMode);
              }}
            >
              <Hand aria-hidden="true" /> 拖动画布
            </Button>
            {photo && trial && (
              <Button
                variant="outline"
                aria-pressed={showPhoto}
                onClick={() => {
                  setShowPhoto(!showPhoto);
                  updateBoard(() => ({ view: undefined }));
                }}
              >
                {showPhoto ? (
                  <Eye aria-hidden="true" />
                ) : (
                  <EyeOff aria-hidden="true" />
                )}{' '}
                原图
              </Button>
            )}
          </div>

          <div
            className={styles.canvasToolbar}
            role="group"
            aria-label="火柴操作"
          >
            {trial ? (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => changeMode('add')}
                >
                  <PencilRuler aria-hidden="true" />{' '}
                  {photo ? '校正模型' : '编辑拼图'}
                </Button>
                <Button
                  variant="ghost"
                  disabled={!removed.size || busy}
                  onClick={() =>
                    addTrialStep({
                      removed: NO_REMOVALS,
                      action: 'restore-all',
                    })
                  }
                >
                  <RotateCcw aria-hidden="true" /> 全部放回
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant={mode === 'add' && !panMode ? 'secondary' : 'outline'}
                  aria-pressed={mode === 'add' && !panMode}
                  disabled={busy}
                  onClick={() => changeMode('add')}
                >
                  <Plus aria-hidden="true" /> {photo ? '补画' : '加火柴'}
                </Button>
                <Button
                  variant={
                    mode === 'delete' && !panMode ? 'secondary' : 'outline'
                  }
                  aria-pressed={mode === 'delete' && !panMode}
                  disabled={!sticks.length || busy}
                  onClick={() => changeMode('delete')}
                >
                  <Trash2 aria-hidden="true" /> {photo ? '删误识' : '删火柴'}
                </Button>
                {custom ? (
                  <Button
                    variant="ghost"
                    disabled={!sticks.length}
                    onClick={() => {
                      commitLayout([]);
                      changeMode('add');
                    }}
                  >
                    清空画板
                  </Button>
                ) : (
                  <>
                    {photo && (
                      <Button
                        variant={cropping ? 'secondary' : 'outline'}
                        aria-pressed={cropping}
                        disabled={busy}
                        onClick={() => changeMode('crop')}
                      >
                        <Crop aria-hidden="true" /> 框选重识别
                      </Button>
                    )}
                    <Button
                      disabled={!sticks.length || busy}
                      onClick={() => changeMode('try')}
                    >
                      {photo ? '完成校正' : '开始试拆'}
                    </Button>
                  </>
                )}
              </>
            )}
            <Button variant="ghost" disabled={!canUndo || busy} onClick={undo}>
              <Undo2 aria-hidden="true" /> 撤销
            </Button>
          </div>

          <div
            ref={canvasSurface}
            className={styles.boardSurface}
            aria-busy={busy}
            data-photo={Boolean(visiblePhoto)}
          >
            <MatchstickBoard
              view={view}
              photo={visiblePhoto}
              sticks={sticks}
              removed={removed}
              mode={mode}
              pending={pending}
              pendingColor={custom ? stickColor : undefined}
              gridStep={(custom || grid) && !cropping ? gridStep : undefined}
              gridKind={triangularGrid ? 'triangle' : 'square'}
              showVertices={custom}
              showGridLines={grid}
              selectedStick={trial ? lastStep?.id : undefined}
              onPoint={activatePoint}
              onActivate={activateStick}
              onPan={cropping || busy ? undefined : panBoard}
              onZoom={cropping || busy ? undefined : zoomBoard}
              panMode={panMode}
            />
          </div>
          {(busy || message) && (
            <output className={styles.photoStatus}>
              {busy ? (
                <>
                  <span className={styles.spinner} aria-hidden="true" />
                  正在识别火柴并建模…
                </>
              ) : (
                message
              )}
            </output>
          )}
        </div>

        {!custom && (
          <MatchstickStats
            sticks={sticks}
            shapes={shapes}
            steps={steps}
            remaining={remaining}
          />
        )}
      </div>
    </section>
  );
}
