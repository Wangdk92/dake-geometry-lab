// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ViewToolbar, useCameraView } from './camera-controls';
import { VIEW_PRESETS } from '@/lib/camera-views';
function Toolbar(){return <ViewToolbar {...useCameraView()} />;}
afterEach(cleanup);
describe('visible camera commands',()=>{
  it('keeps named views, projection labels and orbit lock guidance consistent',()=>{
    render(<Toolbar />);
    for(const preset of VIEW_PRESETS.filter(p=>p.id!=='free')){
      fireEvent.click(screen.getByRole('button',{name:preset.label}));
      expect(screen.getByRole('button',{name:preset.label}).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button',{name:'正交投影'}).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('单指旋转 · 双指平移 / 缩放 · 松手即停')).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button',{name:'自由视角'}));
    expect(screen.getByRole('button',{name:'透视投影'}).getAttribute('aria-pressed')).toBe('true');
  });
  it('uses fingers directly and does not expose rotation-mode buttons',()=>{
    render(<Toolbar />);
    fireEvent.click(screen.getByText('手势'));
    expect(screen.queryByRole('checkbox',{name:'双指改为拧转'})).toBeNull();
    expect(screen.queryByRole('button',{name:'观察旋转'})).toBeNull();
    expect(screen.getByText('单指旋转，双指平移，捏合缩放。折叠时也能操作。')).toBeTruthy();
  });
});
