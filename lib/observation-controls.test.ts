// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createFreeObservationControls, readObservationTarget } from './observation-controls';

let element: HTMLDivElement;
let controls: ReturnType<typeof createFreeObservationControls>;
let camera: OrthographicCamera | PerspectiveCamera;
function setup(orthographic = false, rolled = false) {
  camera = orthographic ? new OrthographicCamera(-6, 6, 4, -4, .01, 1000) : new PerspectiveCamera(42, 1.5, .01, 1000);
  camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0);
  if (rolled) { camera.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), .7)); camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion); }
  camera.updateMatrixWorld(); controls = createFreeObservationControls(camera, element, new Vector3(), 100);
}
function pointer(type: string, id: number, x: number, y: number, pointerType = 'touch', button = 0, buttons = 1) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, button, buttons, bubbles: true, cancelable: true });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: pointerType }, isPrimary: { value: id === 1 } });
  (type === 'pointerdown' || type === 'lostpointercapture' ? element : window).dispatchEvent(event);
  controls.update(); camera.updateMatrixWorld();
}
function pair() { pointer('pointerdown', 1, 220, 200); pointer('pointerdown', 2, 380, 200); }
function release() { pointer('pointerup', 2, 380, 200); pointer('pointerup', 1, 220, 200); }
const focus = () => readObservationTarget(controls, new Vector3());
const distance = () => camera.position.distanceTo(focus());
const pose = () => [...camera.position, ...camera.up, ...camera.quaternion, camera.zoom, ...focus()];
const finiteCamera = () => { expect(pose().every(Number.isFinite)).toBe(true); expect(camera.quaternion.length()).toBeCloseTo(1, 8); };
const idle = () => { const before = pose(); for (let i = 0; i < 600; i++) controls.update(); expect(pose()).toEqual(before); };
beforeEach(() => {
  element = document.createElement('div'); document.body.appendChild(element);
  Object.defineProperty(element, 'getBoundingClientRect', { value: () => ({ left: 0, top: 0, right: 600, bottom: 400, width: 600, height: 400 }) });
});
afterEach(() => { controls?.dispose(); element.remove(); });

for (const orthographic of [false, true]) describe(`${orthographic ? 'orthographic' : 'perspective'} observation`, () => {
  it('rotates past the poles and stops immediately, with the same axes at the canvas edge', () => {
    setup(orthographic);
    pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 300, -80); pointer('pointerup', 1, 300, -80);
    expect(camera.up.y).toBeLessThan(0); expect(distance()).toBeCloseTo(10, 8); idle();
    controls.dispose(); setup(orthographic);
    pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 350, 200); pointer('pointerup', 1, 350, 200);
    const center = camera.quaternion.clone(); controls.dispose(); setup(orthographic);
    pointer('pointerdown', 1, 500, 40); pointer('pointermove', 1, 550, 40); pointer('pointerup', 1, 550, 40);
    expect(camera.quaternion.angleTo(center)).toBeLessThan(1e-7); finiteCamera();
  });
  it('locks orientation throughout an uneven diagonal pinch, including after a previous roll', () => {
    setup(orthographic, true); const before = camera.quaternion.toArray(); pair();
    for (let i = 1; i <= 20; i++) {
      pointer('pointermove', 1, 220 - i * 2, 200 - i * .6); expect(camera.quaternion.toArray()).toEqual(before);
      pointer('pointermove', 2, 380 + i * 3, 200 + i * 1.4); expect(camera.quaternion.toArray()).toEqual(before);
    }
    expect(orthographic ? camera.zoom > 1 : distance() < 10).toBe(true);
    release(); idle(); finiteCamera();
  });
  it('pans parallel fingers without changing orientation, scale or depth', () => {
    setup(orthographic); const before = camera.quaternion.toArray(); pair();
    pointer('pointermove', 1, 250, 230); pointer('pointermove', 2, 410, 230);
    expect(focus().length()).toBeGreaterThan(.1); expect(camera.quaternion.toArray()).toEqual(before);
    expect(distance()).toBeCloseTo(10, 8); expect(camera.zoom).toBeCloseTo(1, 8);
    release(); idle();
  });
  it('keeps the pinch anchor beneath the fingers and does not accumulate pan error', () => {
    setup(orthographic); const anchor = new Vector3(1, .5, 0), before = anchor.clone().project(camera);
    const x = (before.x + 1) * 300, y = (1 - before.y) * 200;
    pointer('pointerdown', 1, x - 50, y); pointer('pointerdown', 2, x + 50, y);
    pointer('pointermove', 1, x - 100, y); pointer('pointermove', 2, x + 100, y);
    const after = anchor.clone().project(camera);
    expect(after.x).toBeCloseTo(before.x, 8); expect(after.y).toBeCloseTo(before.y, 8); release();
  });
  it('never interprets the last finger of a pinch as a rotation', () => {
    setup(orthographic); pair(); pointer('pointermove', 2, 450, 230); pointer('pointerup', 2, 450, 230);
    const before = pose(); pointer('pointermove', 1, 580, 70); expect(pose()).toEqual(before);
    pointer('pointerup', 1, 580, 70); pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 350, 220); pointer('pointerup', 1, 350, 220);
    expect(pose()).not.toEqual(before); idle();
  });
  it('supports explicit two-finger roll without also zooming or panning', () => {
    setup(orthographic); controls.twoFingerRoll = true; pair();
    pointer('pointermove', 1, 300, 100); pointer('pointermove', 2, 300, 300);
    expect(Math.abs(camera.up.x)).toBeGreaterThan(.999); expect(Math.abs(camera.up.y)).toBeLessThan(.001);
    expect(distance()).toBeCloseTo(10, 8); expect(camera.zoom).toBe(1); expect(focus().length()).toBe(0);
    release(); idle();
  });
  it('clamps repeated wheel zoom at both limits and never spins, even on idle frames', () => {
    setup(orthographic, true); const quaternion = camera.quaternion.toArray();
    for (const deltaY of [-1000, 1000]) {
      for (let i = 0; i < 80; i++) element.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
      if (orthographic) expect(camera.zoom).toBeCloseTo(deltaY < 0 ? controls.maxZoom : controls.minZoom, 8);
      else expect(distance()).toBeCloseTo(deltaY < 0 ? controls.minDistance : controls.maxDistance, 8);
      expect(camera.quaternion.toArray()).toEqual(quaternion); finiteCamera(); idle();
    }
  });
  it('does not move on taps, double taps or touch jitter', () => {
    setup(orthographic); const before = pose();
    for (let i = 0; i < 2; i++) { pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 301, 201); pointer('pointerup', 1, 301, 201); }
    expect(pose()).toEqual(before); idle();
  });
  it.each(['pointercancel', 'lostpointercapture', 'blur', 'resize', 'disabled'])('clears an interrupted gesture on %s and recovers cleanly', reason => {
    setup(orthographic); pair(); pointer('pointermove', 1, 180, 160);
    if (reason === 'blur' || reason === 'resize') window.dispatchEvent(new Event(reason));
    else if (reason === 'disabled') { controls.enabled = false; controls.enabled = true; }
    else pointer(reason, 1, 180, 160);
    const before = pose(); pointer('pointermove', 1, 500, 100); pointer('pointermove', 2, 100, 300); expect(pose()).toEqual(before);
    pointer('pointerdown', 1, 300, 200); pointer('pointermove', 1, 340, 220); pointer('pointerup', 1, 340, 220);
    expect(pose()).not.toEqual(before); finiteCamera(); idle();
  });
  it('pauses for a third finger and returns to two-finger zoom without a jump', () => {
    setup(orthographic); pair(); pointer('pointerdown', 3, 300, 250); const before = pose();
    pointer('pointermove', 1, 150, 130); expect(pose()).toEqual(before); pointer('pointerup', 3, 300, 250); expect(pose()).toEqual(before);
    pointer('pointermove', 2, 480, 220); expect(pose()).not.toEqual(before); finiteCamera(); release(); idle();
  });
  it('handles right-button pan and a lost mouse-up without continued rotation', () => {
    setup(orthographic); const quaternion = camera.quaternion.toArray();
    pointer('pointerdown', 1, 300, 200, 'mouse', 2, 2); pointer('pointermove', 1, 340, 220, 'mouse', 2, 2); pointer('pointerup', 1, 340, 220, 'mouse', 2, 0);
    expect(camera.quaternion.toArray()).toEqual(quaternion); expect(focus().length()).toBeGreaterThan(.1);
    pointer('pointerdown', 1, 300, 200, 'mouse'); pointer('pointermove', 1, 340, 220, 'mouse');
    const before = pose(); pointer('pointermove', 1, 500, 80, 'mouse', 0, 0); expect(pose()).toEqual(before); idle();
  });
  it('repeated mounting never leaves duplicate gesture listeners', () => {
    setup(orthographic); for (let i = 0; i < 5; i++) { controls.dispose(); controls = createFreeObservationControls(camera, element, new Vector3(), 100); }
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
    expect(orthographic ? camera.zoom : 10 / distance()).toBeCloseTo(Math.exp(.2), 8); finiteCamera();
  });
});
