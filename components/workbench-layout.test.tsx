// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkbenchLayout } from './workbench-layout';
const workbench = () => <WorkbenchLayout left={<input aria-label="保留的输入" defaultValue="2" />} center={<p>画布</p>} right={<p>数据</p>} />;
beforeEach(() => { localStorage.clear(); vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('workbench display modes', () => {
  it('shows the full workspace on a fresh visit', () => {
    render(workbench());
    expect(document.querySelector('.lab-workbench')?.getAttribute('data-focused')).toBe('false');
    expect(screen.getByRole('heading', { level: 1, name: '单位方块' })).toBeTruthy();
  });
  it('restores saved focus with the panel closed and tool switching available', () => {
    localStorage.setItem('geometry-lab-focused-v1', 'true');
    render(workbench()); expect(document.querySelector('.lab-workbench')?.getAttribute('data-focused')).toBe('true');
    expect(screen.getByLabelText('保留的输入').closest('aside')?.hasAttribute('inert')).toBe(true);
    expect(screen.getByRole('combobox', { name: '切换工作台' })).toBeTruthy();
  });
  it('opens the panel while staying focused, preserves input and remembers focus across remounts', () => {
    const page = render(workbench());
    fireEvent.click(screen.getByRole('button', { name: '专注画布' }));
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' }));
    const input = screen.getByLabelText('保留的输入') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '7' } });
    expect(input.closest('aside')?.hasAttribute('inert')).toBe(false);
    expect(document.querySelector('.lab-workbench')?.getAttribute('data-focused')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' }));
    fireEvent.click(screen.getByRole('button', { name: '显示或收起操作面板' })); expect(input.value).toBe('7');
    fireEvent.click(screen.getByRole('button', { name: '退出专注' }));
    page.unmount(); render(workbench()); expect(screen.getByRole('button', { name: '专注画布' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '专注画布' }));
    cleanup(); render(workbench()); expect(screen.getByRole('button', { name: '退出专注' })).toBeTruthy();
  });
  it('keeps the canvas expanded and explains the limitation when fullscreen is unavailable', async () => {
    render(workbench()); fireEvent.click(screen.getByRole('button', { name: '全屏' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());
    expect(document.querySelector('.lab-workbench')?.getAttribute('data-focused')).toBe('true');
  });
});
