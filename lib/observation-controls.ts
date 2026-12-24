import { EventDispatcher, MathUtils, OrthographicCamera, Quaternion, Vector2, Vector3, type PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three-stdlib';

type Camera = OrthographicCamera | PerspectiveCamera;
type Point = { x: number; y: number; type: string };
type Pose = { position: Vector3; target: Vector3; quaternion: Quaternion; zoom: number; distance: number };
type Gesture = { pose: Pose; points: Point[]; action: 'rotate' | 'pan' | 'zoom' | 'pan-zoom' | 'roll'; moved: boolean };

/** Screen-space trackball: no inertia or camera mutations between input events.
 * Every gesture starts from one immutable pose. Two-finger pan/zoom NEVER
 * writes the quaternion, even when the fingers drift, cross or release apart.
 */
export class ScreenObservationControls extends EventDispatcher<{ change: {}; start: {}; end: {} }> {
  readonly target = new Vector3();
  minDistance = .5;
  maxDistance: number;
  minZoom = .05;
  maxZoom = 2000;
  private active = true;
  private roll = false;
  private pointers = new Map<number, Point>();
  private gesture: Gesture | null = null;
  private previousTouchAction: string;
  private view: Window;

  constructor(readonly camera: Camera, readonly element: HTMLElement, target: Vector3, maxDistance: number) {
    super();
    this.target.copy(target);
    this.maxDistance = maxDistance;
    this.view = element.ownerDocument.defaultView!;
    this.previousTouchAction = element.style.touchAction;
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', this.onDown);
    element.addEventListener('lostpointercapture', this.onCancel);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    element.addEventListener('contextmenu', this.onContextMenu);
    // Window listeners also finish a drag released outside the canvas.
    this.view.addEventListener('pointermove', this.onMove, { passive: false });
    this.view.addEventListener('pointerup', this.onUp);
    this.view.addEventListener('pointercancel', this.onCancel);
    this.view.addEventListener('blur', this.cancel);
    this.view.addEventListener('resize', this.cancel);
    element.ownerDocument.addEventListener('visibilitychange', this.onVisibility);
  }

  get enabled() { return this.active; }
  set enabled(value: boolean) { if (!value) this.cancel(); this.active = value; }
  get twoFingerRoll() { return this.roll; }
  set twoFingerRoll(value: boolean) { if (value !== this.roll) this.cancel(); this.roll = value; }

  // Shared interface with OrbitControls. Idle frames must be exactly inert.
  update() {}

  private snapshot(): Pose {
    return { position: this.camera.position.clone(), target: this.target.clone(), quaternion: this.camera.quaternion.clone(), zoom: this.camera.zoom, distance: this.camera.position.distanceTo(this.target) };
  }
  private point(event: PointerEvent): Point { return { x: event.clientX, y: event.clientY, type: event.pointerType }; }
  private valid(event: MouseEvent) { return Number.isFinite(event.clientX) && Number.isFinite(event.clientY); }
  private begin(action: Gesture['action']) {
    this.gesture = { pose: this.snapshot(), points: [...this.pointers.values()].map(p => ({ ...p })), action, moved: false };
  }
  private onDown = (event: PointerEvent) => {
    if (!this.active || !this.valid(event) || event.button > 2) return;
    const first = this.pointers.values().next().value as Point | undefined;
    if (first && (first.type !== 'touch' || event.pointerType !== 'touch')) return;
    this.pointers.set(event.pointerId, this.point(event));
    try { this.element.setPointerCapture(event.pointerId); } catch { /* WebViews may not expose capture. */ }
    if (this.pointers.size === 1) {
      this.begin(event.button === 1 ? 'zoom' : event.button === 2 || event.shiftKey || event.ctrlKey || event.metaKey ? 'pan' : 'rotate');
      this.dispatchEvent({ type: 'start' });
    } else if (this.pointers.size === 2) this.begin(this.roll ? 'roll' : 'pan-zoom');
    else this.gesture = null; // A third finger pauses observation until released.
  };
  private onMove = (event: PointerEvent) => {
    if (!this.active || !this.pointers.has(event.pointerId) || !this.valid(event)) return;
    if (event.pointerType !== 'touch' && event.buttons === 0) { this.cancel(); return; }
    if (event.cancelable) event.preventDefault();
    this.pointers.set(event.pointerId, this.point(event));
    const gesture = this.gesture;
    if (!gesture) return;
    const points = [...this.pointers.values()];
    if (points.length !== gesture.points.length) return;
    const dx = points[0].x - gesture.points[0].x, dy = points[0].y - gesture.points[0].y;
    if (points.length === 1) {
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return; // Taps select, they do not rotate.
      gesture.moved = true;
      if (gesture.action === 'rotate') this.rotate(gesture.pose, dx, dy);
      else this.panZoom(gesture.pose, gesture.points[0], points[0], gesture.action === 'zoom' ? Math.exp(MathUtils.clamp(-dy * .008, -8, 8)) : 1, gesture.action === 'pan');
    } else if (gesture.action === 'roll') {
      const from = new Vector2(gesture.points[1].x - gesture.points[0].x, gesture.points[1].y - gesture.points[0].y);
      const to = new Vector2(points[1].x - points[0].x, points[1].y - points[0].y);
      if (Math.min(from.length(), to.length()) < 12) return;
      const angle = Math.atan2(from.cross(to), from.dot(to));
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1).applyQuaternion(gesture.pose.quaternion), angle);
      this.applyRotation(gesture.pose, turn);
    } else {
      const start = { x: (gesture.points[0].x + gesture.points[1].x) / 2, y: (gesture.points[0].y + gesture.points[1].y) / 2 };
      const current = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
      const initialDistance = Math.hypot(gesture.points[1].x - gesture.points[0].x, gesture.points[1].y - gesture.points[0].y);
      const distance = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
      this.panZoom(gesture.pose, start, current, Math.max(12, distance) / Math.max(12, initialDistance));
    }
    this.camera.updateMatrixWorld();
    this.dispatchEvent({ type: 'change' });
  };
  private rotate(pose: Pose, dx: number, dy: number) {
    const length = Math.hypot(dx, dy);
    if (!length) return;
    const rect = this.element.getBoundingClientRect();
    // Screen-up for horizontal drags; screen-right for vertical drags.
    // Touching the canvas rim must not change the rotation axis.
    const axis = new Vector3(-dy, -dx, 0).normalize().applyQuaternion(pose.quaternion);
    this.applyRotation(pose, new Quaternion().setFromAxisAngle(axis, length * Math.PI / Math.max(1, Math.min(rect.width, rect.height))));
  }
  private applyRotation(pose: Pose, turn: Quaternion) {
    this.target.copy(pose.target);
    this.camera.position.copy(pose.position).sub(pose.target).applyQuaternion(turn).add(pose.target);
    this.camera.quaternion.copy(pose.quaternion).premultiply(turn).normalize();
    this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
  }
  private panZoom(pose: Pose, start: { x: number; y: number }, end: { x: number; y: number }, factor: number, pan = true) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const rect = this.element.getBoundingClientRect();
    const height = Math.max(1, rect.height);
    let before: number, after: number;
    const offset = pose.position.clone().sub(pose.target);
    if (this.camera instanceof OrthographicCamera) {
      this.camera.zoom = MathUtils.clamp(pose.zoom * factor, this.minZoom, this.maxZoom);
      before = (this.camera.top - this.camera.bottom) / pose.zoom / height;
      after = (this.camera.top - this.camera.bottom) / this.camera.zoom / height;
      this.camera.updateProjectionMatrix();
    } else {
      const distance = MathUtils.clamp(pose.distance / factor, this.minDistance, this.maxDistance);
      before = 2 * pose.distance * Math.tan(this.camera.fov * Math.PI / 360) / pose.zoom / height;
      after = 2 * distance * Math.tan(this.camera.fov * Math.PI / 360) / pose.zoom / height;
      offset.setLength(distance);
    }
    const right = new Vector3(1, 0, 0).applyQuaternion(pose.quaternion);
    const up = new Vector3(0, 1, 0).applyQuaternion(pose.quaternion);
    const shift = new Vector3();
    if (pan) {
      // Keep the point under the two-finger midpoint anchored while pinching.
      shift.addScaledVector(right, (start.x - rect.left - rect.width / 2) * (before - after) - (end.x - start.x) * after);
      shift.addScaledVector(up, -(start.y - rect.top - rect.height / 2) * (before - after) + (end.y - start.y) * after);
    }
    this.target.copy(pose.target).add(shift);
    this.camera.position.copy(this.target).add(offset);
    // Deliberately do not call lookAt or touch quaternion/up during pan/zoom.
  }
  zoomBy(factor: number) {
    if (!this.active || this.pointers.size) return;
    const rect = this.element.getBoundingClientRect(), center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    this.panZoom(this.snapshot(), center, center, factor, false);
    this.camera.updateMatrixWorld(); this.dispatchEvent({ type: 'change' });
  }
  private onWheel = (event: WheelEvent) => {
    if (!this.active || !Number.isFinite(event.deltaY)) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.element.clientHeight || 400 : 1;
    this.zoomBy(Math.exp(MathUtils.clamp(-event.deltaY * unit * .002, -2, 2)));
  };
  private onUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.delete(event.pointerId);
    this.gesture = null;
    this.release(event.pointerId);
    if (!this.pointers.size) this.dispatchEvent({ type: 'end' });
    else if (this.pointers.size === 2) this.begin(this.roll ? 'roll' : 'pan-zoom');
    // After a pinch, the last finger MUST lift before a new one-finger rotation.
  };
  private release(id: number) { try { if (this.element.hasPointerCapture(id)) this.element.releasePointerCapture(id); } catch { /* Already released. */ } }
  cancel = () => {
    const ids = [...this.pointers.keys()];
    this.pointers.clear(); this.gesture = null;
    ids.forEach(id => this.release(id));
    if (ids.length) this.dispatchEvent({ type: 'end' });
  };
  private onCancel = (event: PointerEvent) => { if (this.pointers.has(event.pointerId)) this.cancel(); };
  private onVisibility = () => { if (this.element.ownerDocument.hidden) this.cancel(); };
  private onContextMenu = (event: MouseEvent) => { if (this.active) event.preventDefault(); };
  dispose() {
    this.cancel();
    this.element.style.touchAction = this.previousTouchAction;
    this.element.removeEventListener('pointerdown', this.onDown);
    this.element.removeEventListener('lostpointercapture', this.onCancel);
    this.element.removeEventListener('wheel', this.onWheel);
    this.element.removeEventListener('contextmenu', this.onContextMenu);
    this.view.removeEventListener('pointermove', this.onMove);
    this.view.removeEventListener('pointerup', this.onUp);
    this.view.removeEventListener('pointercancel', this.onCancel);
    this.view.removeEventListener('blur', this.cancel);
    this.view.removeEventListener('resize', this.cancel);
    this.element.ownerDocument.removeEventListener('visibilitychange', this.onVisibility);
  }
}

export type ObservationControls = ScreenObservationControls | OrbitControls;
export function createFreeObservationControls(camera: Camera, element: HTMLElement, target: Vector3, maxDistance: number) {
  return new ScreenObservationControls(camera, element, target, maxDistance);
}
export function readObservationTarget(controls: ObservationControls, out: Vector3) { return out.copy(controls.target); }
