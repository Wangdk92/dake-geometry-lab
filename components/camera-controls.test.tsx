// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { CameraRig } from './camera-controls';
import { VIEW_CHANGE_MS } from '@/lib/learning-motion';

const rig = vi.hoisted(() => ({ state: null as any, frames: new Map<() => void, number>() }));
vi.mock('@react-three/fiber', async () => {
  const React = await import('react');
  return {
    useThree: (selector?: (s: any) => any) => selector ? selector(rig.state) : rig.state,
    useFrame: (callback: () => void, priority = 0) => React.useLayoutEffect(() => { rig.frames.set(callback, priority); return () => { rig.frames.delete(callback); }; }, [callback, priority]),
  };
});
vi.mock('@react-three/drei', async () => {
  const React = await import('react');
  const { OrbitControls } = await import('three-stdlib');
  return { OrbitControls: React.forwardRef(({ camera, target }: any, ref: any) => {
    React.useLayoutEffect(() => {
      const controls = new OrbitControls(camera); controls.target.copy(target); controls.enableRotate = false; controls.update();
      const previous = rig.state.controls; rig.state.controls = controls; ref(controls);
      return () => { ref(null); rig.state.controls = previous; };
    }, [camera, target, ref]);
    return null;
  }) };
});

let now = 1000;
let element: HTMLDivElement;
const bounds = new Box3(new Vector3(8, 0, -2), new Vector3(12, 4, 2));
const view = { preset: 'free' as const, projection: 'perspective' as const, revision: 0 };
function frame(elapsed = 0) {
  act(() => { now += elapsed; [...rig.frames].sort((a, b) => a[1] - b[1]).forEach(([callback]) => callback()); });
}
function pointer(type: string, id: number, x: number, y: number) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' }, isPrimary: { value: id === 1 } });
  act(() => { (type === 'pointerdown' ? element : window).dispatchEvent(event); }); frame();
}
function panAndRoll() {
  rig.state.controls.twoFingerRoll = true;
  pointer('pointerdown', 1, 220, 200); pointer('pointerdown', 2, 380, 200);
  pointer('pointermove', 1, 330, 130); pointer('pointermove', 2, 330, 290);
  pointer('pointerup', 2, 330, 290); pointer('pointerup', 1, 330, 130);
  rig.state.controls.twoFingerRoll = false;
  pointer('pointerdown', 1, 220, 200); pointer('pointerdown', 2, 380, 200);
  pointer('pointermove', 1, 250, 220); pointer('pointermove', 2, 410, 220);
  pointer('pointerup', 2, 410, 220); pointer('pointerup', 1, 250, 220);
}
beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  element = document.createElement('div'); document.body.appendChild(element);
  Object.defineProperty(element, 'getBoundingClientRect', { value: () => ({ left: 0, top: 0, right: 600, bottom: 400, width: 600, height: 400 }) });
  const state: any = { camera: new PerspectiveCamera(), controls: null, events: { enabled: true }, gl: { domElement: element }, size: { width: 600, height: 400 }, invalidate: vi.fn() };
  state.get = () => state; state.set = (patch: any) => Object.assign(state, patch); state.setEvents = (patch: any) => Object.assign(state.events, patch);
  rig.state = state;
});
afterEach(() => { cleanup(); element.remove(); rig.frames.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('camera controls across view changes', () => {
  it('keeps the live panned and rolled pose at the beginning of a standard-view transition', () => {
    const page = render(<CameraRig view={view} bounds={bounds} />);
    frame();
    expect(rig.state.camera.getWorldDirection(new Vector3()).dot(bounds.getCenter(new Vector3()).sub(rig.state.camera.position).normalize())).toBeCloseTo(1, 8);
    panAndRoll();
    const position = rig.state.camera.position.clone(), quaternion = rig.state.camera.quaternion.clone();
    page.rerender(<CameraRig view={{ preset: 'front', projection: 'orthographic', revision: 1 }} bounds={bounds} />);
    frame();
    expect(rig.state.camera.position.distanceTo(position)).toBeLessThan(.00001);
    expect(rig.state.camera.quaternion.angleTo(quaternion)).toBeLessThan(.00001);
    frame(VIEW_CHANGE_MS);
    expect(rig.state.camera.isOrthographicCamera).toBe(true);
    expect(rig.state.camera.getWorldDirection(new Vector3()).distanceTo(new Vector3(0, 0, -1))).toBeLessThan(.00001);
    expect(rig.state.controls.enabled).toBe(true);
    const front=rig.state.camera.quaternion.clone();
    pointer('pointerdown',1,250,200);pointer('pointermove',1,290,230);pointer('pointerup',1,290,230);
    expect(rig.state.camera.quaternion.angleTo(front)).toBeGreaterThan(.01);
    expect(element.style.pointerEvents).toBe('');
  });

  it('preserves a rolled orientation after a viewport resize and restores input afterward', () => {
    const page = render(<CameraRig view={view} bounds={bounds} />); frame(); panAndRoll();
    rig.state.controls.zoomBy(1.7);
    const quaternion = rig.state.camera.quaternion.clone(), position = rig.state.camera.position.clone(), target = rig.state.controls.target.clone();
    rig.state.size = { width: 420, height: 700 };
    page.rerender(<CameraRig view={view} bounds={bounds} />); frame(VIEW_CHANGE_MS);
    expect(rig.state.camera.quaternion.angleTo(quaternion)).toBeLessThan(.00001);
    expect(rig.state.camera.position.toArray()).toEqual(position.toArray());
    expect(rig.state.controls.target.toArray()).toEqual(target.toArray());
    expect(rig.state.controls.enabled).toBe(true);
    expect(element.style.pointerEvents).toBe('');
    pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 330, 230); pointer('pointerup', 1, 330, 230);
    expect(rig.state.camera.quaternion.angleTo(quaternion)).toBeGreaterThan(.01);
  });
  it('keeps the camera still across folding frames and accepts touch while the model changes',()=>{
    const page=render(<CameraRig view={view} bounds={bounds}/>);frame();panAndRoll();
    const position=rig.state.camera.position.toArray(),quaternion=rig.state.camera.quaternion.toArray();
    for(let i=0;i<20;i++){
      page.rerender(<CameraRig view={view} bounds={new Box3(new Vector3(-i,-i,0),new Vector3(5,5,i))}/>);frame(16);
      expect(rig.state.camera.position.toArray()).toEqual(position);expect(rig.state.camera.quaternion.toArray()).toEqual(quaternion);
      expect(element.style.pointerEvents).not.toBe('none');
    }
    pointer('pointerdown',1,220,200);pointer('pointermove',1,300,250);pointer('pointerup',1,300,250);
    expect(rig.state.camera.quaternion.toArray()).not.toEqual(quaternion);
    const after=rig.state.camera.quaternion.toArray();for(let i=0;i<120;i++)frame(16);expect(rig.state.camera.quaternion.toArray()).toEqual(after);
  });

});
