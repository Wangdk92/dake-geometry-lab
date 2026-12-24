import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { isRoundSolid, type PieceInstance } from './geometry';

export type CameraPreset = 'free' | 'front' | 'left' | 'top' | 'right' | 'back' | 'bottom';
export type Projection = 'perspective' | 'orthographic';
export interface ViewState { preset: CameraPreset; projection: Projection; revision: number; twoFingerRoll?: boolean }
export const VIEW_PRESETS: { id: CameraPreset; label: string; short: string; direction: [number, number, number]; up: [number, number, number] }[] = [
  { id: 'free', label: '自由视角', short: '自由', direction: [1, .8, 1.2], up: [0, 1, 0] },
  { id: 'front', label: '主视图', short: '主视', direction: [0, 0, 1], up: [0, 1, 0] },
  { id: 'left', label: '左视图', short: '左视', direction: [-1, 0, 0], up: [0, 1, 0] },
  { id: 'top', label: '顶视图', short: '顶视', direction: [0, 1, 0], up: [0, 0, -1] },
  { id: 'right', label: '右视图', short: '右视', direction: [1, 0, 0], up: [0, 1, 0] },
  { id: 'back', label: '后视图', short: '后视', direction: [0, 0, -1], up: [0, 1, 0] },
  { id: 'bottom', label: '底视图', short: '底视', direction: [0, -1, 0], up: [0, 0, 1] },
];
export const DEFAULT_VIEW: ViewState = { preset: 'free', projection: 'perspective', revision: 0 };
export function selectCameraPreset(state: ViewState, preset: CameraPreset): ViewState {
  return { preset, projection: preset === 'free' ? 'perspective' : 'orthographic', revision: state.revision + 1 };
}
export function selectProjection(state: ViewState, projection: Projection): ViewState {
  return { ...state, preset: projection === 'perspective' ? 'free' : state.preset, projection, revision: state.revision + 1 };
}
export function boundsForCells(cells: number[][], padding = .5) {
  const bounds = new Box3();
  for (const cell of cells) { bounds.expandByPoint(new Vector3(cell[0] - padding, cell[1] - padding, cell[2] - padding)); bounds.expandByPoint(new Vector3(cell[0] + padding, cell[1] + padding, cell[2] + padding)); }
  return bounds.isEmpty() ? new Box3(new Vector3(-1,-1,-1), new Vector3(1,1,1)) : bounds;
}
export function boundsForSolids(pieces: PieceInstance[]) {
  const bounds = new Box3();
  for (const piece of pieces) {
    const radius = piece.kind==='cuboid'?Math.max(piece.base,piece.width??piece.base)/2:isRoundSolid(piece.kind) ? piece.base : piece.base / (2 * Math.sin(Math.PI / piece.sides));
    const quaternion = new Quaternion(...piece.quaternion);
    for (const x of [-radius,radius]) for (const y of [-piece.height/2,piece.height/2]) for (const z of [-radius,radius]) bounds.expandByPoint(new Vector3(x,y,z).applyQuaternion(quaternion).add(new Vector3(...piece.position)));
  }
  return bounds.isEmpty() ? boundsForCells([[0,1,0]],2) : bounds;
}
export function cameraPlan(bounds: Box3, preset: CameraPreset, width: number, height: number, orientation?: { quaternion: Quaternion; up: Vector3 }) {
  const definition = VIEW_PRESETS.find((entry) => entry.id === preset)!;
  const target = bounds.getCenter(new Vector3());
  const outward = orientation ? new Vector3(0,0,1).applyQuaternion(orientation.quaternion) : new Vector3(...definition.direction).normalize();
  const up = orientation ? orientation.up.clone() : new Vector3(...definition.up);
  const right = orientation ? new Vector3(1,0,0).applyQuaternion(orientation.quaternion) : new Vector3().crossVectors(up,outward).normalize();
  const screenUp = orientation ? new Vector3(0,1,0).applyQuaternion(orientation.quaternion) : new Vector3().crossVectors(outward,right).normalize();
  let halfWidth = 0, halfHeight = 0, halfDepth = 0;
  for (const x of [bounds.min.x,bounds.max.x]) for (const y of [bounds.min.y,bounds.max.y]) for (const z of [bounds.min.z,bounds.max.z]) {
    const relative = new Vector3(x,y,z).sub(target);
    halfWidth = Math.max(halfWidth, Math.abs(relative.dot(right)));
    halfHeight = Math.max(halfHeight, Math.abs(relative.dot(screenUp)));
    halfDepth = Math.max(halfDepth, Math.abs(relative.dot(outward)));
  }
  const w = Math.max(width,1), h = Math.max(height,1), aspect = w/h;
  const margin = 1.4, verticalFov = 42 * Math.PI / 180;
  const distance = Math.max(3, halfDepth + margin * Math.max(halfHeight / Math.tan(verticalFov/2), halfWidth / (Math.tan(verticalFov/2)*aspect)));
  const position = target.clone().addScaledVector(outward,distance);
  const maxDistance = Math.max(40,distance*12);
  return { target, position, up, quaternion: orientation?.quaternion.clone() ?? new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position,target,up)), zoom: Math.min(w / (Math.max(halfWidth, .5)*2*margin), h / (Math.max(halfHeight,.5)*2*margin)), near: .01, maxDistance, far: Math.max(100,maxDistance + bounds.getSize(new Vector3()).length() + 20) };
}
