// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW } from '@/lib/camera-views';
import { initialDocument, rotateCubes, type Vec3 } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import { InteractionLockContext } from '@/components/interaction-lock';
import { CubeWorkbench } from './cube-workbench';

const scene = vi.hoisted(() => ({ props: null as null | { onBusyChange: (value: boolean) => void; onAdd: (target: Vec3) => void } }));
vi.mock('@/components/lab-scenes', () => ({ CubeScene: (props: NonNullable<typeof scene.props>) => { scene.props = props; return <div>测试三维画布</div>; } }));
vi.mock('@/components/camera-controls', () => ({
  useCameraView: () => { const [view, setView] = useState(DEFAULT_VIEW); return { view, setView, fit: vi.fn() }; },
  ViewToolbar: () => <button type="button">主视图切换</button>,
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: query !== '(min-width: 1000px)', addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  useLabStore.setState({ ...initialDocument(), selectedCube: null, addTarget: null });
  scene.props = null;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('cube animation command serialization', () => {
  it('blocks rapid different-axis rotations and releases controls only when the scene settles', () => {
    const report = vi.fn();
    const before = useLabStore.getState().cubes;
    render(<InteractionLockContext.Provider value={report}><CubeWorkbench webglAvailable onCapture={vi.fn()} onExportPng={vi.fn()} /></InteractionLockContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' }));
    const notify = scene.props!.onBusyChange;
    const x = screen.getByRole('button', { name: 'X' });
    const z = screen.getByRole('button', { name: 'Z' });
    act(() => { x.click(); z.click(); });
    expect(useLabStore.getState().cubes).toEqual(rotateCubes(before, 'x'));
    expect((z as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '添加方块' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '主视图切换' }) as HTMLButtonElement).disabled).toBe(false);
    expect(scene.props!.onBusyChange).toBe(notify);
    expect(report.mock.calls.some(([, value]) => value === true)).toBe(true);
    act(() => notify(false));
    expect((z as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(z);
    expect(useLabStore.getState().cubes).toEqual(rotateCubes(rotateCubes(before, 'x')!, 'z'));
  });

  it('blocks a second mutation even when commands arrive before the disabled UI is painted', () => {
    render(<CubeWorkbench webglAvailable onCapture={vi.fn()} onExportPng={vi.fn()} />);
    const add = scene.props!.onAdd;
    act(() => { add([3, 0, 0]); add([4, 0, 0]); });
    expect(useLabStore.getState().cubes.some((cube) => cube.x === 3)).toBe(true);
    expect(useLabStore.getState().cubes.some((cube) => cube.x === 4)).toBe(false);
    act(() => scene.props!.onBusyChange(false));
    act(() => scene.props!.onAdd([4, 0, 0]));
    expect(useLabStore.getState().cubes.some((cube) => cube.x === 4)).toBe(true);
  });

  it('requires an exploded structure to finish folding back before whole rotation', () => {
    render(<CubeWorkbench webglAvailable onCapture={vi.fn()} onExportPng={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' }));
    fireEvent.click(screen.getByRole('button', { name: '第 1 层' }));
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => scene.props!.onBusyChange(false));
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '显示全部层' }));
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => scene.props!.onBusyChange(false));
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not deadlock on rejected additions, empty structures, or no WebGL', () => {
    const view = render(<CubeWorkbench webglAvailable onCapture={vi.fn()} onExportPng={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' }));
    fireEvent.click(screen.getByRole('button', { name: '添加方块' })); // (0,0,0) already exists
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(false);
    view.rerender(<CubeWorkbench webglAvailable={false} onCapture={vi.fn()} onExportPng={vi.fn()} />);
    const before = useLabStore.getState().cubes;
    fireEvent.click(screen.getByRole('button', { name: 'X' }));
    fireEvent.click(screen.getByRole('button', { name: 'Z' }));
    expect(useLabStore.getState().cubes).toEqual(rotateCubes(rotateCubes(before, 'x')!, 'z'));
    expect((screen.getByRole('button', { name: '添加方块' }) as HTMLButtonElement).disabled).toBe(false);
    act(() => useLabStore.setState({ cubes: [] }));
    expect((screen.getByRole('button', { name: 'X' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '添加方块' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
