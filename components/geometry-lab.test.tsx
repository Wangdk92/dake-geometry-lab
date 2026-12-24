// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initialDocument } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import { GeometryLab } from './geometry-lab';

vi.mock('./cube-workbench', () => ({ CubeWorkbench: () => <p>方块工作台</p> }));
vi.mock('./net-workbench', () => ({ NetWorkbench: () => <p>展开图工作台</p> }));
vi.mock('./polyhedron-workbench', () => ({ PolyhedronWorkbench: () => <p>多面体工作台</p> }));
vi.mock('./composite-workbench', () => ({ CompositeWorkbench: () => <p>组合工作台</p> }));
vi.mock('./solid-workbench', () => ({ SolidWorkbench: () => <p>立体工作台</p> }));
vi.mock('./soma-workbench', () => ({ SomaWorkbench: () => <p>七巧板工作台</p> }));
vi.mock('./tiling-workbench', () => ({ TilingWorkbench: () => <p>密铺工作台</p> }));

beforeEach(() => {
  localStorage.clear();
  useLabStore.setState({ ...initialDocument(), netSource: null });
  useLabStore.temporal.getState().clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function stepTotal(label: string) {
  const row = screen.getByRole('rowheader', { name: label }).closest('tr')!;
  return within(row).getAllByRole('cell').at(-1)?.textContent;
}

it('opens matchsticks from the existing navigation, preserves trial moves across tabs, and isolates undo', async () => {
  await act(async () => { render(<GeometryLab />); });
  expect(screen.getByText('方块工作台')).toBeTruthy();
  await act(async () => { useLabStore.getState().addCube([8, 8, 8]); });
  const cubes = useLabStore.getState().cubes;
  fireEvent.click(screen.getByRole('button', { name: '切换到火柴棍' }));
  expect(await screen.findByRole('heading', { name: '火柴棍实验' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '正方形拼图' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '开始试拆' }));
  expect(screen.getAllByRole('button', { name: /^取走第/ })).toHaveLength(12);
  expect(stepTotal('原来')).toBe('5');
  fireEvent.click(screen.getByRole('button', { name: '取走第 1 根火柴' }));
  fireEvent.click(screen.getByRole('button', { name: '取走第 3 根火柴' }));
  expect(screen.getAllByRole('button', { name: /^取走第/ })).toHaveLength(10);
  expect(stepTotal('第 2 步')).toBe('2−1');
  expect(screen.getAllByRole('button', { name: '撤销' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '切换到密铺' }));
  expect(await screen.findByText('密铺工作台')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '切换到火柴棍' }));
  expect(stepTotal('第 2 步')).toBe('2−1');
  fireEvent.keyDown(screen.getByRole('group', { name: '可操作的火柴图形' }), { key: 'z', ctrlKey: true });
  expect(stepTotal('第 1 步')).toBe('3−2');
  expect(screen.queryByRole('rowheader', { name: '第 2 步' })).toBeNull();
  expect(useLabStore.getState().activeTool).toBe('matchsticks');
  expect(useLabStore.getState().cubes).toEqual(cubes);
  expect(screen.getByLabelText('拍摄火柴题照片').getAttribute('capture')).toBe('environment');
  expect(screen.getByLabelText('选择火柴题照片').getAttribute('accept')).toBe('image/*');
});
