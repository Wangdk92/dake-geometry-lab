// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpatialLearningPanel } from './spatial-learning-panel';

afterEach(cleanup);

describe('spatial classroom controls', () => {
  const cubes = [{ x: 0, y: 0, z: 0, color: '#fff' }, { x: 0, y: 2, z: 0, color: '#fff' }];

  it('keeps answers optional and opens the corresponding main camera view', () => {
    const onView = vi.fn();
    render(<SpatialLearningPanel cubes={cubes} selectedLayer={null} onLayer={vi.fn()} onView={onView} />);
    expect(screen.queryByText(/遮住 1 个/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '揭示每条视线有几个方块' }));
    expect(screen.getByText('2 个 − 看到 1 个 = 遮住 1 个')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '在大画布观察左视图' }));
    expect(onView).toHaveBeenCalledWith('left');
  });

  it('preserves true layer height and does not offer selecting an empty layer', () => {
    const onLayer = vi.fn();
    render(<SpatialLearningPanel cubes={cubes} selectedLayer={null} onLayer={onLayer} onView={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '分层数' }));
    expect((screen.getByRole('button', { name: /第 2 层/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /第 3 层/ }));
    expect(onLayer).toHaveBeenCalledWith(2);
    expect(screen.getByText('1 + 0 + 1 = 2 个')).toBeTruthy();
  });

  it('recomputes explanations when the actual model changes', () => {
    const props = { selectedLayer: null, onLayer: vi.fn(), onView: vi.fn() };
    const { rerender } = render(<SpatialLearningPanel {...props} cubes={cubes} />);
    fireEvent.click(screen.getByRole('button', { name: '表面积' }));
    fireEvent.click(screen.getByRole('button', { name: '我算好了，核对结果' }));
    expect(screen.getByText(/12 平方单位/)).toBeTruthy();
    rerender(<SpatialLearningPanel {...props} cubes={[cubes[0], { ...cubes[0], x: 1 }]} />);
    expect(screen.getByText(/10 平方单位/)).toBeTruthy();
  });
});
