// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { initialDocument } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import { CUT_CORNER_DEMO } from '@/lib/photo-examples';
import { PolyhedronWorkbench } from './polyhedron-workbench';

vi.mock('@/lib/composite-net-worker?worker', () => ({
  default: class {
    onmessage?: (message: { data: unknown }) => void;
    postMessage() {
      this.onmessage?.({ data: { nets: [{ faces: [], panels: [], viewBox: [0, 0, 100, 100] }] } });
    }
    terminate() {}
  },
}));
vi.mock('./lab-scenes', () => ({ NetPreviewScene: () => null }));
vi.mock('./camera-controls', () => ({
  useCameraView: () => ({ view: {}, setView: () => {} }),
  ViewToolbar: () => null,
}));
vi.mock('./workbench-layout', () => ({
  WorkbenchLayout: ({ center }: { center: React.ReactNode }) => center,
  PanelHeading: () => null,
  MetricCard: () => null,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('previews multiple slider positions and records only the final released position', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const documentState = initialDocument();
  useLabStore.setState({ ...documentState, net: { ...documentState.net, foldProgress: 0 } });
  useLabStore.temporal.getState().clear();

  render(<PolyhedronWorkbench data={CUT_CORNER_DEMO.polyhedron!} webglAvailable={false} onCapture={() => {}} onExportSvg={() => {}} />);
  const slider = screen.getByRole('group', { name: '题图折叠进度' });
  const track = slider.firstElementChild!;
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 20));
  const sliderValue = () => Number(slider.querySelector('input[type="range"]')?.getAttribute('aria-valuenow'));

  fireEvent(track, new MouseEvent('pointerdown', { bubbles: true, clientX: 25, button: 0, buttons: 1 }));
  const start = sliderValue();
  expect(start).toBeGreaterThan(0);
  fireEvent(document, new MouseEvent('pointermove', { bubbles: true, clientX: 60, buttons: 1 }));
  const end = sliderValue();
  expect(end).toBeGreaterThan(start);
  expect(screen.getByText(`折叠 ${end}%`)).toBeTruthy();
  expect(useLabStore.getState().net.foldProgress).toBe(0);
  expect(useLabStore.temporal.getState().pastStates).toHaveLength(0);

  fireEvent(document, new MouseEvent('pointerup', { bubbles: true, clientX: 60 }));
  expect(useLabStore.getState().net.foldProgress).toBe(end / 100);
  expect(useLabStore.temporal.getState().pastStates).toHaveLength(1);
});
