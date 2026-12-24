'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { pointsString, tilePoints, type PolygonTile, type VertexCluster } from '@/lib/geometry';

interface TileCanvasProps<T extends PolygonTile> {
  tiles: T[];
  selectedId: string | null;
  overlaps?: Set<string>;
  clusters?: VertexCluster[];
  ariaLabel: string;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<T>, snap?: boolean) => void;
  allowDetachGesture?: boolean;
  showNumbers?: boolean;
  releasedEdges?: [number,number][][];
  annotations?:ReactNode;
}

function visiblePosition(tile: PolygonTile, x: number, y: number): [number, number] {
  const points = tilePoints(tile);
  const offsetsX = points.map(point => point[0] - tile.x);
  const offsetsY = points.map(point => point[1] - tile.y);
  const constrain = (value: number, offsets: number[], span: number) => {
    const low = 8 - Math.min(...offsets);
    const high = span - 8 - Math.max(...offsets);
    return low <= high ? Math.max(low, Math.min(high, value)) : span / 2;
  };
  return [constrain(x, offsetsX, 800), constrain(y, offsetsY, 600)];
}

export function TileCanvas<T extends PolygonTile>({ tiles, selectedId, overlaps = new Set(), clusters = [], ariaLabel, onSelect, onUpdate, allowDetachGesture = false, showNumbers = false, releasedEdges = [],annotations }: TileCanvasProps<T>) {
  const gridId = useId().replaceAll(':', '');
  const dragRef = useRef<{ id: string; pointerId: number; tile: T; pointer: [number, number]; screen:[number,number]; detach:boolean } | null>(null);
  const holdTimer=useRef<ReturnType<typeof setTimeout> | null>(null);
  const [detaching,setDetaching]=useState(false);
  const [dragging,setDragging]=useState(false);
  const clearHold=()=>{if(holdTimer.current) clearTimeout(holdTimer.current);holdTimer.current=null;};
  useEffect(()=>()=>{if(holdTimer.current) clearTimeout(holdTimer.current);},[]);
  const toSvgPoint = (event: React.PointerEvent<SVGElement>): [number, number] => {
    const svg = event.currentTarget.ownerSVGElement ?? (event.currentTarget as SVGSVGElement);
    const matrix = svg.getScreenCTM?.();
    if (matrix && typeof DOMPoint !== 'undefined') {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      return [point.x, point.y];
    }
    // Preserve the default xMidYMid meet letterboxing in older SVG engines.
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / 800, rect.height / 600) || 1;
    return [(event.clientX - rect.left - (rect.width - 800 * scale) / 2) / scale, (event.clientY - rect.top - (rect.height - 600 * scale) / 2) / scale];
  };

  const beginDrag = (event: React.PointerEvent<SVGPolygonElement>, tile: T) => {
    if (event.button > 0 || dragRef.current) return;
    event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: tile.id, pointerId: event.pointerId, tile, pointer: toSvgPoint(event), screen:[event.clientX,event.clientY],detach:allowDetachGesture && event.shiftKey };
    setDetaching(dragRef.current.detach);setDragging(true);
    if(allowDetachGesture) holdTimer.current=setTimeout(()=>{if(dragRef.current){dragRef.current.detach=true;setDetaching(true);}},550);
    onSelect(tile.id);
  };

  const moveDrag = (event: React.PointerEvent<SVGPolygonElement>) => {
    const drag = dragRef.current; if (!drag || drag.pointerId !== event.pointerId) return;
    if(Math.hypot(event.clientX-drag.screen[0],event.clientY-drag.screen[1])>6) clearHold();
    const [pointerX, pointerY] = toSvgPoint(event);
    const [x,y] = visiblePosition(drag.tile, drag.tile.x + pointerX - drag.pointer[0], drag.tile.y + pointerY - drag.pointer[1]);
    const dx = x - drag.tile.x; const dy = y - drag.tile.y;
    event.currentTarget.parentElement?.setAttribute('transform', `translate(${dx} ${dy})`);
  };

  const finishDrag = (event: React.PointerEvent<SVGPolygonElement>) => {
    const drag = dragRef.current; if (!drag || drag.pointerId !== event.pointerId) return;
    const [pointerX, pointerY] = toSvgPoint(event);
    const [x,y] = visiblePosition(drag.tile, drag.tile.x + pointerX - drag.pointer[0], drag.tile.y + pointerY - drag.pointer[1]);
    const dx = x - drag.tile.x; const dy = y - drag.tile.y;
    clearHold();setDetaching(false);setDragging(false);
    if (Number.isFinite(dx) && Number.isFinite(dy) && Math.hypot(dx, dy) > 2) onUpdate(drag.id, { x: drag.tile.x + dx, y: drag.tile.y + dy } as Partial<T>, !drag.detach);
    dragRef.current = null;
    event.currentTarget.parentElement?.removeAttribute('transform');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const cancelDrag = (event: React.PointerEvent<SVGPolygonElement>) => {
    const drag = dragRef.current; if (!drag || drag.pointerId !== event.pointerId) return;
    clearHold();setDetaching(false);setDragging(false);
    dragRef.current = null; event.currentTarget.parentElement?.removeAttribute('transform');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div className="relative h-full min-h-0 w-full">
    <svg viewBox="0 0 800 600" role="application" aria-roledescription="可拖动多边形画布" aria-label={ariaLabel} className="h-full min-h-0 w-full touch-none select-none bg-background" onContextMenu={event=>{if(allowDetachGesture) event.preventDefault();}} onPointerDown={() => onSelect(null)}>
      <title>{ariaLabel}</title>
      <defs>
        <pattern id={`${gridId}-minor`} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--rule)" strokeWidth="1" /></pattern>
        <pattern id={`${gridId}-major`} width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill={`url(#${gridId}-minor)`} /><path d="M100 0H0V100" fill="none" stroke="var(--rule-strong)" strokeWidth="1.2" /></pattern>
      </defs>
      <rect width="800" height="600" fill={`url(#${gridId}-major)`} />
      {tiles.map((tile,index) => {
        const selected = tile.id === selectedId; const overlap = overlaps.has(tile.id);
        return (
          <g key={tile.id}><polygon
            points={pointsString(tilePoints(tile))}
            fill={allowDetachGesture ? tile.color : overlap ? 'var(--cinnabar-wash)' : tile.color}
            fillOpacity={allowDetachGesture ? 1 : selected ? .82 : .64}
            stroke={overlap ? 'var(--cinnabar)' : selected ? 'var(--action-deep)' : 'var(--ink-1)'}
            strokeWidth={selected ? 4 : overlap ? 3 : 1.6}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            strokeDasharray={overlap ? '8 5' : undefined}
            tabIndex={0}
            aria-label={`${showNumbers ? `第 ${index+1} 面，` : ''}${tile.localPoints?.length ? '' : '正'}${tile.sides}边形${allowDetachGesture ? '，长按后拖动可断开' : ''}`}
            onFocus={() => onSelect(tile.id)}
            onPointerDown={(event) => beginDrag(event, tile)}
            onPointerMove={moveDrag}
            onPointerUp={finishDrag}
            onPointerCancel={cancelDrag}
            onLostPointerCapture={(event) => {
              const drag = dragRef.current; if (!drag || drag.pointerId !== event.pointerId) return;
              clearHold();setDetaching(false);setDragging(false);
              dragRef.current = null; event.currentTarget.parentElement?.removeAttribute('transform');
            }}
            onKeyDown={(event) => {
              if (event.key.startsWith('Arrow')) {
                event.preventDefault(); const dx = event.key === 'ArrowLeft' ? -5 : event.key === 'ArrowRight' ? 5 : 0; const dy = event.key === 'ArrowUp' ? -5 : event.key === 'ArrowDown' ? 5 : 0;
                const [x,y] = visiblePosition(tile, tile.x + dx, tile.y + dy);
                // Arrow keys are precise nudges; automatic snapping would undo
                // a small move immediately when the tile starts on a shared edge.
                onUpdate(tile.id, { x, y } as Partial<T>, false);
              }
            }}
            className="cursor-grab outline-none focus-visible:stroke-primary active:cursor-grabbing"
          />{selected && allowDetachGesture && <polygon points={pointsString(tilePoints(tile))} fill="none" stroke="var(--paper-1)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none" />}{showNumbers && <text x={tile.x} y={tile.y+5} pointerEvents="none" className="dake-number" textAnchor="middle" fontSize="16" fill="var(--ink-1)">{index+1}</text>}</g>
        );
      })}
      {releasedEdges.map((points,index)=><polyline key={index} points={pointsString(points)} fill="none" stroke="var(--ochre)" strokeWidth="5" strokeDasharray="8 6" pointerEvents="none" />)}
      {clusters.map((cluster, index) => {
        const color = cluster.status === 'closed' ? 'var(--pine)' : cluster.status === 'gap' ? 'var(--ochre)' : 'var(--cinnabar)';
        return <g key={`${cluster.x}-${cluster.y}-${index}`} pointerEvents="none"><circle cx={cluster.x} cy={cluster.y} r="9" fill="white" stroke={color} strokeWidth="3" /><text x={cluster.x + 13} y={cluster.y - 10} fill={color} fontSize="13" fontWeight="600">{Math.round(cluster.angle)}°</text></g>;
      })}
    {!dragging && annotations}
    </svg>
    {allowDetachGesture && <div className={`pointer-events-none absolute inset-x-4 bottom-4 rounded-lg px-3 py-2 text-center text-small ${detaching ? 'bg-accent text-primary' : 'bg-card text-muted-foreground'}`}>{detaching ? '已松开，拖到空处放下。' : '长按后拖走可断开 · 电脑可按 Shift 拖动'}</div>}
    </div>
  );
}
