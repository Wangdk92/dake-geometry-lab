import { Matrix4 } from 'three';

export const VIEW_CHANGE_MS = 1200;
export const LAYER_CHANGE_MS = VIEW_CHANGE_MS;
export const MATERIAL_CHANGE_MS = 700;
export const BUILD_CHANGE_MS = 850;
export const easeObservation = (progress: number) => .5 - .5 * Math.cos(Math.PI * Math.max(0, Math.min(1, progress)));

// Normalize clip-space w at the target plane before blending projections.
// The endpoints exactly match real orthographic and perspective cameras.
export function observationProjection(aspect: number, halfHeight: number, distance: number, perspective: number, near: number, far: number, out = new Matrix4()) {
  const p = Math.max(0, Math.min(1, perspective));
  const a = -(p * (far + near) / distance + 2 * (1 - p)) / (far - near);
  const b = -(2 * p * far * near / distance + (1 - p) * (far + near)) / (far - near);
  return out.set(1 / (aspect * halfHeight), 0, 0, 0, 0, 1 / halfHeight, 0, 0, 0, 0, a, b, 0, 0, -p / distance, 1 - p);
}
