// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TileCanvas } from './polygon-canvas';
import type { PolygonTile } from '@/lib/geometry';

const tile: PolygonTile = { id: 'square', sides: 4, side: 60, x: 200, y: 200, rotation: Math.PI / 4, color: '#7296e8' };
beforeEach(() => {
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; }
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('polygon canvas keyboard and pointer safety', () => {
  it('long press then drag releases a face without snapping it back',()=>{
    vi.useFakeTimers();
    const onUpdate=vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId="square" ariaLabel="断开测试" onSelect={vi.fn()} onUpdate={onUpdate} allowDetachGesture showNumbers />);
    const polygon=screen.getByLabelText(/第 1 面/);
    Object.defineProperty(polygon,'setPointerCapture',{value:vi.fn()});
    Object.defineProperty(polygon,'hasPointerCapture',{value:()=>false});
    fireEvent.pointerDown(polygon,{pointerId:1,clientX:200,clientY:200});
    act(()=>vi.advanceTimersByTime(600));
    expect(screen.getByText(/已松开/)).toBeTruthy();
    fireEvent.pointerUp(polygon,{pointerId:1,clientX:260,clientY:240});
    expect(onUpdate).toHaveBeenCalledWith('square',{x:260,y:240},false);
  });
  it('selects a focused tile and supports arrow-key movement', () => {
    const onSelect = vi.fn(); const onUpdate = vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId={null} ariaLabel="测试画布" onSelect={onSelect} onUpdate={onUpdate} />);
    const polygon = screen.getByLabelText('正4边形');
    fireEvent.focus(polygon);
    fireEvent.keyDown(polygon, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenCalledWith('square');
    expect(onUpdate).toHaveBeenCalledWith('square', { x: 205, y: 200 }, false);
  });

  it('drops local drag state on pointer cancellation without committing', () => {
    const onUpdate = vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId={null} ariaLabel="触控测试画布" onSelect={vi.fn()} onUpdate={onUpdate} />);
    const canvas = screen.getByRole('application'); const polygon = screen.getByLabelText('正4边形');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}) });
    Object.defineProperty(polygon, 'setPointerCapture', { value: vi.fn() });
    Object.defineProperty(polygon, 'hasPointerCapture', { value: () => false });
    fireEvent.pointerDown(polygon, { pointerId: 1, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(polygon, { pointerId: 1, clientX: 260, clientY: 240 });
    fireEvent.pointerCancel(polygon, { pointerId: 1 });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('uses letterboxed SVG coordinates and the final pointer-up position', () => {
    const onUpdate = vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId="square" ariaLabel="宽画布" onSelect={vi.fn()} onUpdate={onUpdate} />);
    const canvas = screen.getByRole('application'); const polygon = screen.getByLabelText('正4边形');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 300, width: 1000, height: 300, toJSON: () => ({}) });
    Object.defineProperty(polygon, 'setPointerCapture', { value: vi.fn() });
    Object.defineProperty(polygon, 'hasPointerCapture', { value: () => false });
    fireEvent.pointerDown(polygon, { pointerId: 1, clientX: 400, clientY: 100 });
    fireEvent.pointerMove(polygon, { pointerId: 1, clientX: 410, clientY: 110 });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(polygon.parentElement?.getAttribute('transform')).toBe('translate(20 20)');
    fireEvent.pointerUp(polygon, { pointerId: 1, clientX: 430, clientY: 120 });
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith('square', { x: 260, y: 240 }, true);
    expect(polygon.hasAttribute('transform')).toBe(false);
  });

  it('keeps a dragged face reachable within the visible canvas', () => {
    const onUpdate = vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId="square" ariaLabel="边界画布" onSelect={vi.fn()} onUpdate={onUpdate} />);
    const canvas = screen.getByRole('application'); const polygon = screen.getByLabelText('正4边形');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}) });
    Object.defineProperty(polygon, 'setPointerCapture', { value: vi.fn() });
    Object.defineProperty(polygon, 'hasPointerCapture', { value: () => false });
    fireEvent.pointerDown(polygon, { pointerId: 1, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(polygon, { pointerId: 1, clientX: 4000, clientY: 3000 });
    expect(onUpdate).toHaveBeenCalledWith('square', { x: 762, y: 562 }, true);
  });

  it('hides stationary annotations while an already-selected face is being dragged', () => {
    render(<TileCanvas tiles={[tile]} selectedId="square" ariaLabel="标注画布" onSelect={vi.fn()} onUpdate={vi.fn()} annotations={<text>顶点 A</text>} />);
    const polygon = screen.getByLabelText('正4边形');
    Object.defineProperty(polygon, 'setPointerCapture', { value: vi.fn() });
    Object.defineProperty(polygon, 'hasPointerCapture', { value: () => false });
    expect(screen.queryByText('顶点 A')).toBeTruthy();
    fireEvent.pointerDown(polygon, { pointerId: 1, clientX: 200, clientY: 200 });
    expect(screen.queryByText('顶点 A')).toBeNull();
    fireEvent.pointerCancel(polygon, { pointerId: 1 });
    expect(screen.queryByText('顶点 A')).toBeTruthy();
  });

  it('ignores a second pointer while a drag is active', () => {
    const onUpdate = vi.fn();
    render(<TileCanvas tiles={[tile]} selectedId="square" ariaLabel="双指画布" onSelect={vi.fn()} onUpdate={onUpdate} />);
    const polygon = screen.getByLabelText('正4边形');
    Object.defineProperty(polygon, 'setPointerCapture', { value: vi.fn() });
    Object.defineProperty(polygon, 'hasPointerCapture', { value: () => false });
    fireEvent.pointerDown(polygon, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(polygon, { pointerId: 2, clientX: 400, clientY: 400 });
    fireEvent.pointerUp(polygon, { pointerId: 2, clientX: 400, clientY: 400 });
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.pointerCancel(polygon, { pointerId: 1 });
  });
});
