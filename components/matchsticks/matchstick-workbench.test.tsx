// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  makeSquareGrid,
  makeTriangleGrid,
  type MatchPoint,
} from '@/lib/matchsticks/geometry';
import { recognizeMatchstickPhoto } from '@/lib/matchsticks/photo';
import { MatchstickWorkbench } from './matchstick-workbench';

vi.mock('@/lib/matchsticks/photo', () => ({
  recognizeMatchstickPhoto: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function board() {
  return screen.getByRole('group', { name: '可操作的火柴图形' });
}

function useBoardCoordinates(canvas: HTMLElement) {
  Object.defineProperties(canvas, {
    getScreenCTM: { value: () => ({ inverse: () => null }) },
    createSVGPoint: {
      value: () => ({
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      }),
    },
  });
}

function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

function clickPoint(canvas: HTMLElement, { x, y }: MatchPoint) {
  fireEvent.click(canvas, { clientX: x, clientY: y });
}

function drag(
  canvas: HTMLElement,
  from: MatchPoint,
  to: MatchPoint,
  pointerType: 'mouse' | 'touch',
) {
  const pointer = { pointerId: 1, pointerType, isPrimary: true, button: 0 };
  fireEvent.pointerDown(canvas, {
    ...pointer,
    clientX: from.x,
    clientY: from.y,
  });
  fireEvent.pointerMove(canvas, { ...pointer, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(canvas, { ...pointer, clientX: to.x, clientY: to.y });
}

function metric(label: string) {
  const summary = within(
    screen.getByRole('complementary', { name: '图形统计' }),
  );
  const term = summary.getByText(label, { selector: 'dt' });
  return term.nextElementSibling?.textContent;
}

function sizeCells(label: string) {
  const table = within(screen.getByRole('table', { name: '按尺寸统计' }));
  const columns = table.getAllByRole('columnheader');
  const column = table.getByRole('columnheader', { name: label });
  const index = columns.indexOf(column) - 1;
  return table.getAllByRole('rowheader').map((rowHeader) => {
    const row = rowHeader.closest('tr')!;
    return within(row).getAllByRole('cell')[index].textContent;
  });
}

function stickLines() {
  return [
    ...board().querySelectorAll('g[data-removed] > g > line:first-child'),
  ];
}

describe('matchstick workbench', () => {
  it('starts with the square editor and only shows counts and step changes during a trial', () => {
    render(<MatchstickWorkbench />);
    const choices = within(screen.getByRole('group', { name: '拼图类型' }));
    expect(
      choices
        .getAllByRole('button')
        .map(({ textContent }) => textContent?.trim()),
    ).toEqual(['正方形拼图', '三角形拼图', '自定义']);
    expect(
      choices
        .getByRole('button', { name: '正方形拼图' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.queryByText('载入刚才的三步')).toBeNull();
    expect(screen.queryByRole('button', { name: /^取走第/ })).toBeNull();
    expect(board().querySelector('g[data-grid-guides]')).toBeTruthy();

    press('开始试拆');
    const sticks = within(board());
    expect(sticks.getAllByRole('button', { name: /^取走第/ })).toHaveLength(12);
    expect(metric('火柴')).toBe('12根');
    expect(metric('正方形')).toBe('5个');
    expect(metric('三角形')).toBe('0个');
    expect(sizeCells('合计')).toEqual(['5', '5']);

    fireEvent.click(sticks.getByRole('button', { name: '取走第 1 根火柴' }));
    expect(metric('火柴')).toBe('11根');
    expect(metric('正方形')).toBe('3个');
    expect(sizeCells('火柴')).toEqual(['12', '11−1']);
    expect(sizeCells('1×1 正方形')).toEqual(['4', '3−1']);
    expect(sizeCells('2×2 正方形')).toEqual(['1', '0−1']);
    expect(sizeCells('合计')).toEqual(['5', '3−2']);
    expect(board().querySelector('polygon')).toBeNull();
    expect(
      sticks
        .getByRole('button', { name: '放回第 1 根火柴' })
        .getAttribute('data-removed'),
    ).toBe('true');
    const summary = within(
      screen.getByRole('complementary', { name: '图形统计' }),
    );
    expect(summary.queryByText(/大小图形一起数|现有图形|全部消失/)).toBeNull();

    fireEvent.keyDown(sticks.getByRole('button', { name: '放回第 1 根火柴' }), {
      key: 'Enter',
    });
    expect(metric('正方形')).toBe('5个');
    expect(sizeCells('合计')).toEqual(['5', '3−2', '5+2']);
    press('撤销');
    expect(metric('正方形')).toBe('3个');
    expect(sizeCells('合计')).toEqual(['5', '3−2']);
  });

  it.each([
    ['正方形拼图', makeSquareGrid(2, 2), '正方形', '5个'],
    ['三角形拼图', makeTriangleGrid(3), '三角形', '13个'],
  ] as const)(
    'allows editing %s before starting a trial',
    (preset, grid, shape, total) => {
      render(<MatchstickWorkbench />);
      press(preset);
      const canvas = board();
      const sticks = within(canvas);
      useBoardCoordinates(canvas);
      expect(canvas.querySelector('g[data-grid-guides]')).toBeTruthy();

      press('删火柴');
      const firstStick = sticks.getByRole('button', {
        name: '删除第 1 根火柴',
      });
      const hitLine = firstStick.querySelector(':scope > line')!;
      const start = {
        x: Number(hitLine.getAttribute('x1')),
        y: Number(hitLine.getAttribute('y1')),
      };
      const end = {
        x: Number(hitLine.getAttribute('x2')),
        y: Number(hitLine.getAttribute('y2')),
      };
      fireEvent.click(firstStick);
      expect(metric('火柴')).toBe(String(grid.length - 1) + '根');

      press('加火柴');
      clickPoint(canvas, start);
      clickPoint(canvas, end);
      press('开始试拆');
      expect(sticks.getAllByRole('button', { name: /^取走第/ })).toHaveLength(
        grid.length,
      );
      expect(metric(shape)).toBe(total);

      press('编辑拼图');
      clickPoint(canvas, { x: -1, y: 0 });
      clickPoint(canvas, { x: 0, y: 0 });
      press('开始试拆');
      expect(sticks.getAllByRole('button', { name: /^取走第/ })).toHaveLength(
        grid.length + 1,
      );
      expect(metric(shape)).toBe(total);
    },
  );

  it('shows triangle counts by side length and gives the square and triangle guides separate switches', () => {
    render(<MatchstickWorkbench />);
    press('底纹');
    expect(board().querySelector('g[data-grid-guides]')).toBeNull();

    press('三角形拼图');
    const guides = board().querySelector('g[data-grid-guides]');
    expect(guides).toBeTruthy();
    expect(guides?.querySelector('pattern, line')).toBeTruthy();
    press('开始试拆');
    expect(sizeCells('边长 1 的三角形')).toEqual(['9', '9']);
    expect(sizeCells('边长 2 的三角形')).toEqual(['3', '3']);
    expect(sizeCells('边长 3 的三角形')).toEqual(['1', '1']);

    const index = makeTriangleGrid(3).findIndex(({ id }) => id === 'h-1-0') + 1;
    press('取走第 ' + index + ' 根火柴');
    expect(sizeCells('边长 1 的三角形')).toEqual(['9', '7−2']);
    expect(sizeCells('边长 2 的三角形')).toEqual(['3', '3']);
    expect(board().querySelector('polygon')).toBeNull();
    expect(
      within(board())
        .getByRole('button', { name: '放回第 ' + index + ' 根火柴' })
        .getAttribute('data-removed'),
    ).toBe('true');

    press('正方形拼图');
    expect(board().querySelector('g[data-grid-guides]')).toBeNull();
  });

  it('edits the square lattice with only a stick count and rejects off-grid or nonadjacent endpoints', () => {
    render(<MatchstickWorkbench />);
    press('自定义');
    const canvas = board();
    useBoardCoordinates(canvas);

    expect(
      screen.getByRole('button', { name: '方格' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(canvas.querySelector('g[data-grid-guides]')).toBeTruthy();
    expect(
      screen.queryByRole('complementary', { name: '图形统计' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '开始试拆' })).toBeNull();
    expect(screen.queryByRole('button', { name: '旋转火柴' })).toBeNull();

    clickPoint(canvas, { x: 0.4, y: 0.47 });
    clickPoint(canvas, { x: 1.4, y: 0.47 });
    expect(stickLines()).toHaveLength(0);
    expect(screen.getByText('请点网格顶点。')).toBeTruthy();
    clickPoint(canvas, { x: 0.03, y: 0.02 });
    expect(stickLines()).toHaveLength(0);
    clickPoint(canvas, { x: 1.02, y: 0.03 });
    expect(stickLines()).toHaveLength(1);
    expect(screen.getByText('当前 1 根火柴')).toBeTruthy();
    clickPoint(canvas, { x: 0, y: 1 });
    clickPoint(canvas, { x: 2, y: 1 });
    expect(stickLines()).toHaveLength(1);
    expect(screen.getByText('请点相邻的格点来放一根火柴。')).toBeTruthy();
    clickPoint(canvas, { x: 1, y: 2 });
    expect(stickLines()).toHaveLength(1);

    press('删火柴');
    press('删除第 1 根火柴');
    expect(stickLines()).toHaveLength(0);
    press('撤销');
    expect(stickLines()).toHaveLength(1);
    press('清空画板');
    expect(stickLines()).toHaveLength(0);
    press('撤销');
    expect(stickLines()).toHaveLength(1);
    press('底纹');
    expect(canvas.querySelector('[data-grid-guides] path')).toBeNull();
    expect(canvas.querySelector('[data-grid-vertices] circle')).toBeTruthy();
  });

  it('places adjacent triangular-grid edges and keeps independent drafts for both lattices', () => {
    render(<MatchstickWorkbench />);
    press('自定义');
    const canvas = board();
    useBoardCoordinates(canvas);

    clickPoint(canvas, { x: 0, y: 0 });
    clickPoint(canvas, { x: 1, y: 0 });
    expect(stickLines()).toHaveLength(1);

    press('三角格');
    expect(board().querySelector('g[data-grid-guides]')).toBeTruthy();
    expect(stickLines()).toHaveLength(0);
    const rowHeight = Math.sqrt(3) / 2;
    clickPoint(canvas, { x: 0, y: 0 });
    clickPoint(canvas, { x: 0.5, y: rowHeight });
    clickPoint(canvas, { x: 0.5, y: rowHeight });
    clickPoint(canvas, { x: 1, y: 0 });
    expect(stickLines()).toHaveLength(2);
    expect(stickLines()[0].getAttribute('y1')).not.toBe(
      stickLines()[0].getAttribute('y2'),
    );

    press('方格');
    expect(stickLines()).toHaveLength(1);
    expect(stickLines()[0].getAttribute('y1')).toBe(
      stickLines()[0].getAttribute('y2'),
    );
    press('三角格');
    expect(stickLines()).toHaveLength(2);
    press('正方形拼图');
    press('自定义');
    expect(
      screen
        .getByRole('button', { name: '三角格' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(stickLines()).toHaveLength(2);
  });

  it('changes the color of new custom sticks while preserving the colors already placed', () => {
    render(<MatchstickWorkbench />);
    press('自定义');
    const canvas = board();
    useBoardCoordinates(canvas);
    const colors = within(screen.getByRole('group', { name: '火柴颜色' }));
    const red = colors.getByRole('button', { name: '红色' });
    const blue = colors.getByRole('button', { name: '蓝色' });
    const placedColors = () =>
      [...canvas.querySelectorAll('[data-match-id]')].map((stick) =>
        stick.getAttribute('data-stick-color'),
      );

    expect(red.getAttribute('aria-pressed')).toBe('true');
    clickPoint(canvas, { x: 0, y: 0 });
    clickPoint(canvas, { x: 1, y: 0 });
    expect(placedColors()).toEqual(['red']);

    fireEvent.click(blue);
    expect(blue.getAttribute('aria-pressed')).toBe('true');
    clickPoint(canvas, { x: 1, y: 0 });
    clickPoint(canvas, { x: 1, y: 1 });
    expect(placedColors()).toEqual(['red', 'blue']);

    press('三角格');
    expect(placedColors()).toEqual([]);
    press('方格');
    expect(placedColors()).toEqual(['red', 'blue']);
  });

  it.each(['正方形拼图', '三角形拼图', '自定义'])(
    'zooms and pans the %s canvas without editing any sticks',
    (preset) => {
      render(<MatchstickWorkbench />);
      press(preset);
      const canvas = board();
      useBoardCoordinates(canvas);
      const view = () =>
        canvas.getAttribute('viewBox')!.split(/\s+/).map(Number);
      const initial = view();
      const count = stickLines().length;

      press('放大');
      const zoomedWidth = view()[2];
      expect(zoomedWidth).toBeLessThan(initial[2]);
      press('缩小');
      expect(view()[2]).toBeGreaterThan(zoomedWidth);

      const beforeWheel = view()[2];
      fireEvent.wheel(canvas, { deltaY: -80, clientX: 1, clientY: 1 });
      expect(view()[2]).toBeLessThan(beforeWheel);

      press('拖动画布');
      const before = view();
      drag(
        canvas,
        { x: before[0] + 0.1, y: before[1] + 0.1 },
        { x: before[0] + 8.1, y: before[1] + 8.1 },
        'mouse',
      );
      expect(view()[0]).toBeLessThan(before[0]);
      expect(view()[1]).toBeLessThan(before[1]);
      expect(view()[2]).toBe(before[2]);
      expect(stickLines()).toHaveLength(count);

      press('适应画布');
      expect(view()).toEqual(initial);
    },
  );

  it('takes a photo through to an editable and recountable model', async () => {
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL() {
          return 'blob:matches';
        }
        static revokeObjectURL() {}
      },
    );
    const square = makeSquareGrid(1, 1).map(({ id, start, end }) => ({
      id,
      start: { x: 20 + start.x * 60, y: 20 + start.y * 60 },
      end: { x: 20 + end.x * 60, y: 20 + end.y * 60 },
    }));
    vi.mocked(recognizeMatchstickPhoto).mockResolvedValueOnce({
      sticks: square,
      width: 100,
      height: 100,
      warnings: [],
    });
    render(<MatchstickWorkbench />);
    fireEvent.change(screen.getByLabelText('选择火柴题照片'), {
      target: {
        files: [new File(['matches'], 'matches.png', { type: 'image/png' })],
      },
    });
    await screen.findByText(
      (_, element) =>
        element?.tagName === 'OUTPUT' &&
        element.textContent === '识别到 4 根火柴。',
    );
    expect(metric('正方形')).toBe('1个');

    press('校正模型');
    press('删误识');
    press('删除第 1 根火柴');
    press('完成校正');
    expect(
      within(board()).getAllByRole('button', { name: /^取走第/ }),
    ).toHaveLength(3);
    expect(metric('正方形')).toBe('0个');

    const canvas = board();
    useBoardCoordinates(canvas);
    press('校正模型');
    clickPoint(canvas, square[0].start);
    clickPoint(canvas, square[0].end);
    press('完成校正');
    expect(metric('正方形')).toBe('1个');

    press('取走第 1 根火柴');
    expect(canvas.querySelector('image')?.getAttribute('href')).toBe(
      'blob:matches',
    );
    expect(canvas.querySelector('polygon')).toBeNull();
    expect(
      within(canvas)
        .getByRole('button', { name: '放回第 1 根火柴' })
        .getAttribute('data-removed'),
    ).toBe('true');
    expect(metric('正方形')).toBe('0个');
    expect(canvas.querySelector('circle')).toBeNull();
  });
});
