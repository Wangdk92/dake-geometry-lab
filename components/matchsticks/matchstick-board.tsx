import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { MatchPoint, MatchStick } from '@/lib/matchsticks/geometry';
import styles from './matchstick-workbench.module.css';

export type BoardView = { x: number; y: number; width: number; height: number };
export type BoardMode = 'try' | 'add' | 'delete' | 'crop';

const STICK_COLORS = {
  natural: {
    edge: 'var(--ochre)',
    body: 'var(--ochre-wash)',
    head: 'var(--cinnabar)',
  },
  red: { edge: '#8a241d', body: 'var(--matchstick-red)', head: '#64130d' },
  blue: { edge: '#194481', body: 'var(--matchstick-blue)', head: '#0e2e60' },
};

function interpolate(
  start: MatchPoint,
  end: MatchPoint,
  ratio: number,
): MatchPoint {
  return {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
  };
}

function line(start: MatchPoint, end: MatchPoint) {
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

type CanvasPointer = {
  currentTarget: SVGSVGElement;
  clientX: number;
  clientY: number;
};

function boardPoint({
  currentTarget: board,
  clientX,
  clientY,
}: CanvasPointer): MatchPoint | undefined {
  const transform = board.getScreenCTM();
  if (!transform) return;
  const pointer = board.createSVGPoint();
  pointer.x = clientX;
  pointer.y = clientY;
  return pointer.matrixTransform(transform.inverse());
}

function pointTolerance(board: SVGSVGElement) {
  const inverse = board.getScreenCTM()?.inverse();
  const scale = inverse && Math.hypot(inverse.a, inverse.b);
  return scale ? Math.min(scale * 12, 0.24) : 0.12;
}

type PanGesture = {
  pointerId: number;
  clientX: number;
  clientY: number;
  dragged: boolean;
};

function insideView(point: MatchPoint, view: BoardView) {
  return (
    point.x >= view.x &&
    point.x <= view.x + view.width &&
    point.y >= view.y &&
    point.y <= view.y + view.height
  );
}

function movedBeyondTap(event: CanvasPointer, origin: PanGesture) {
  return (
    Math.hypot(
      event.clientX - origin.clientX,
      event.clientY - origin.clientY,
    ) >= 6
  );
}

function gridVertices(width: number, height: number, triangle: boolean) {
  const vertices = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];
  if (triangle) vertices.push([width / 2, height / 2]);
  return vertices;
}

export function MatchstickBoard({
  view,
  photo,
  sticks,
  removed,
  mode,
  selectedStick,
  pending,
  pendingColor,
  gridStep,
  gridKind = 'square',
  showVertices = false,
  showGridLines = true,
  panMode = false,
  onPoint,
  onActivate,
  onPan,
  onZoom,
}: {
  view: BoardView;
  photo?: { url: string; width: number; height: number };
  sticks: readonly MatchStick[];
  removed: ReadonlySet<string>;
  mode: BoardMode;
  selectedStick?: string;
  pending?: MatchPoint;
  pendingColor?: MatchStick['color'];
  gridStep?: number;
  gridKind?: 'square' | 'triangle';
  showVertices?: boolean;
  showGridLines?: boolean;
  panMode?: boolean;
  onPoint: (point: MatchPoint, tolerance?: number) => void;
  onActivate: (id: string) => void;
  onPan?: (dx: number, dy: number) => void;
  onZoom?: (factor: number, anchor: MatchPoint) => void;
}) {
  const frameId = useId();
  const gridPatternId = `${frameId}-grid`;
  const boardRef = useRef<SVGSVGElement>(null);
  const gestureRef = useRef<PanGesture | undefined>(undefined);
  const suppressClick = useRef(false);
  const [panning, setPanning] = useState(false);
  const clickSticks = !panMode && (mode === 'try' || mode === 'delete');
  const pan = panMode || mode !== 'crop' ? onPan : undefined;
  const zoom = panMode || mode !== 'crop' ? onZoom : undefined;
  // Radius follows the view box so a zoomed-in diagram cannot cover the canvas.
  const markerRadius = Math.min(view.width, view.height) / 160;
  const triangle = gridKind === 'triangle';
  const gridHeight = gridStep && gridStep * (triangle ? Math.sqrt(3) : 1);

  useEffect(() => {
    const board = boardRef.current;
    if (!board || !zoom) return;
    const handleWheel = (event: WheelEvent) => {
      if (!event.deltaY) return;
      const anchor = boardPoint({
        currentTarget: board,
        clientX: event.clientX,
        clientY: event.clientY,
      });
      if (!anchor) return;
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? board.clientHeight
            : 1;
      const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
      zoom(Math.exp(-delta / 360), anchor);
    };
    board.addEventListener('wheel', handleWheel, { passive: false });
    return () => board.removeEventListener('wheel', handleWheel);
  }, [zoom]);

  function clearGesture(pointerId: number) {
    if (gestureRef.current?.pointerId !== pointerId) return;
    gestureRef.current = undefined;
    setPanning(false);
  }

  function startGesture(event: ReactPointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || (event.button !== 0 && event.button !== 1)) return;
    suppressClick.current = false;
    if (!pan) return;
    const { pointerId, clientX, clientY } = event;
    const explicitPan = panMode || event.shiftKey || event.button === 1;
    if (
      !explicitPan &&
      clickSticks &&
      (event.target as Element).closest('[data-match-id]')
    )
      return;
    gestureRef.current = { pointerId, clientX, clientY, dragged: false };
    event.currentTarget.setPointerCapture?.(pointerId);
    if (explicitPan) event.preventDefault();
  }

  function moveGesture(event: ReactPointerEvent<SVGSVGElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.dragged && !movedBeyondTap(event, gesture)) return;
    const point = boardPoint(event);
    const previous = boardPoint({
      currentTarget: event.currentTarget,
      clientX: gesture.clientX,
      clientY: gesture.clientY,
    });
    if (!point || !previous) return;
    if (!gesture.dragged) setPanning(true);
    gesture.clientX = event.clientX;
    gesture.clientY = event.clientY;
    gesture.dragged = true;
    pan?.(previous.x - point.x, previous.y - point.y);
  }

  function finishGesture(event: ReactPointerEvent<SVGSVGElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    clearGesture(event.pointerId);
    suppressClick.current = gesture.dragged || movedBeyondTap(event, gesture);
  }

  return (
    <svg
      ref={boardRef}
      role="group"
      aria-label="可操作的火柴图形"
      className={styles.board}
      data-mode={mode}
      data-pan-mode={panMode}
      data-panning={panning}
      style={pan ? { touchAction: 'none' } : undefined}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      onClickCapture={(event) => {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.stopPropagation();
      }}
      onClick={(event) => {
        if (panMode || clickSticks || event.shiftKey) return;
        const point = boardPoint(event);
        if (point && insideView(point, view)) {
          onPoint(
            point,
            showVertices ? pointTolerance(event.currentTarget) : undefined,
          );
        }
      }}
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={(event) => clearGesture(event.pointerId)}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) clearGesture(event.pointerId);
      }}
    >
      {photo && (
        <>
          <defs>
            <clipPath id={frameId}>
              <rect {...view} />
            </clipPath>
          </defs>
          <image
            href={photo.url}
            x={0}
            y={0}
            width={photo.width}
            height={photo.height}
            clipPath={`url(#${frameId})`}
            className={styles.photo}
            pointerEvents="none"
          />
        </>
      )}
      {gridStep && gridHeight && (
        <g
          data-grid-guides={showGridLines ? true : undefined}
          aria-hidden="true"
          pointerEvents="none"
          opacity={0.85}
        >
          <defs>
            <pattern
              id={gridPatternId}
              width={gridStep}
              height={gridHeight}
              patternUnits="userSpaceOnUse"
            >
              {showGridLines && (
                <path
                  d={
                    triangle
                      ? `M 0 0 H ${gridStep} M 0 ${gridHeight / 2} H ${gridStep}
                              M 0 ${gridHeight} H ${gridStep} M 0 0 L ${gridStep} ${gridHeight}
                              M ${gridStep} 0 L 0 ${gridHeight}`
                      : `M ${gridStep} 0 H 0 V ${gridHeight}`
                  }
                  fill="none"
                  stroke="var(--rule-strong)"
                  strokeWidth={Math.min(view.width, view.height) / 380}
                />
              )}
              {showVertices && (
                <g data-grid-vertices fill="var(--ink-2)">
                  {gridVertices(gridStep, gridHeight, triangle).map(
                    ([x, y]) => (
                      <circle
                        key={`${x},${y}`}
                        cx={x}
                        cy={y}
                        r={Math.min(markerRadius * 0.72, gridStep * 0.09)}
                      />
                    ),
                  )}
                </g>
              )}
            </pattern>
          </defs>
          <rect {...view} fill={`url(#${gridPatternId})`} />
        </g>
      )}
      {sticks.map(({ id, start, end, color }, index) => {
        const isRemoved = mode === 'try' && removed.has(id);
        const selected = mode === 'try' && selectedStick === id;
        const action = mode === 'delete' ? '删除' : isRemoved ? '放回' : '取走';
        const accessibleName = `${action}第 ${index + 1} 根火柴`;
        const palette = STICK_COLORS[color ?? 'natural'];

        return (
          <g
            key={id}
            data-match-id={id}
            data-stick-color={color}
            className={styles.stick}
            data-removed={isRemoved}
            data-selected={selected}
            pointerEvents="none"
            role={clickSticks ? 'button' : undefined}
            tabIndex={clickSticks ? 0 : undefined}
            aria-label={clickSticks ? accessibleName : undefined}
            onPointerDown={
              clickSticks
                ? (event) => {
                    // Pointer focus can draw a native outline in SVG units.
                    if (event.button === 0) event.preventDefault();
                  }
                : undefined
            }
            onClick={clickSticks ? () => onActivate(id) : undefined}
            onKeyDown={
              clickSticks
                ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onActivate(id);
                  }
                : undefined
            }
          >
            <title>
              {clickSticks ? accessibleName : `第 ${index + 1} 根火柴`}
            </title>
            {isRemoved ? (
              <line
                {...line(start, end)}
                stroke={selected ? 'var(--cinnabar)' : 'var(--ink-2)'}
                strokeWidth={selected ? 3.5 : 2.5}
                strokeLinecap="round"
                strokeDasharray="5 5"
                opacity={selected ? 1 : 0.65}
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <g strokeLinecap="round">
                <line
                  {...line(
                    interpolate(start, end, 0.045),
                    interpolate(start, end, 0.955),
                  )}
                  stroke={palette.edge}
                  strokeWidth={8}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  {...line(
                    interpolate(start, end, 0.045),
                    interpolate(start, end, 0.955),
                  )}
                  stroke={palette.body}
                  strokeWidth={6}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  {...line(
                    interpolate(start, end, 0.062),
                    interpolate(start, end, 0.145),
                  )}
                  stroke={palette.head}
                  strokeWidth={9}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )}
            {clickSticks && (
              <>
                <line
                  {...line(start, end)}
                  className={styles.stickFocus}
                  stroke="transparent"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  {...line(start, end)}
                  className={styles.stickInput}
                  stroke="transparent"
                  strokeWidth={28}
                  strokeLinecap="round"
                  pointerEvents="stroke"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </g>
        );
      })}
      {pending && (
        <circle
          cx={pending.x}
          cy={pending.y}
          r={markerRadius}
          aria-hidden="true"
          fill="none"
          stroke={
            pendingColor ? STICK_COLORS[pendingColor].body : 'var(--action)'
          }
          strokeWidth={2}
          pointerEvents="none"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
