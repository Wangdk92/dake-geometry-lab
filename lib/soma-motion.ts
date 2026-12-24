import { Vector3 } from 'three';
import type { SomaCell, SomaPieceId, SomaPieceState } from './soma';

const EPS = 1e-8;
type Axis = 'x' | 'y' | 'z';
const axisIndex = { x: 0, y: 1, z: 2 } as const;

/** Exact continuous test for two unit cubes, one translated along a straight segment.
 * Face/edge contact is allowed; a nonzero interval of interior overlap is not. */
export function translationSweepsCube(start: SomaCell, delta: SomaCell, obstacle: SomaCell) {
  let enter = 0, exit = 1;
  for (let axis = 0; axis < 3; axis++) {
    const relative = start[axis] - obstacle[axis], speed = delta[axis];
    if (Math.abs(speed) < EPS) {
      if (Math.abs(relative) >= 1 - EPS) return false;
      continue;
    }
    const a = (-1 - relative) / speed, b = (1 - relative) / speed;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter >= exit - EPS) return false;
  }
  return exit - enter > EPS;
}

export function somaTranslationIssue(pieces: SomaPieceState[], id: SomaPieceId, delta: SomaCell): string | null {
  const piece = pieces.find(piece => piece.id === id);
  if (!piece) return '请先选择拼块。';
  const obstacles = pieces.filter(piece => piece.id !== id).flatMap(piece => piece.cells);
  if (piece.cells.some(cell => obstacles.some(obstacle => translationSweepsCube(cell, delta, obstacle)))) {
    return '移动途中会碰到其他拼块，请先抬高或绕开，再移动。';
  }
  return null;
}

function turn(point: Vector3, axis: Axis, angle: number) {
  return point.clone().applyAxisAngle(new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0), angle);
}

/** The square cross-section rotates in one plane. Four SAT axes are complete. */
function separatingGap(cell: SomaCell, obstacle: SomaCell, anchor: SomaCell, axis: Axis, angle: number) {
  const direction = new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
  const center = turn(new Vector3(...cell).sub(new Vector3(...anchor)), axis, angle).add(new Vector3(...anchor));
  const difference = center.sub(new Vector3(...obstacle));
  const basis = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].filter(v => v.dot(direction) === 0);
  const rotated = basis.map(v => turn(v, axis, angle));
  return Math.max(...[...basis, ...rotated].map(normal => {
    const movingRadius = .5 * rotated.reduce((sum, v) => sum + Math.abs(v.dot(normal)), 0);
    const fixedRadius = .5 * basis.reduce((sum, v) => sum + Math.abs(v.dot(normal)), 0);
    return Math.abs(difference.dot(normal)) - movingRadius - fixedRadius;
  }));
}

/** Conservative continuous quarter-turn test, not a fixed set of snapshots.
 * An interval is clear only when a separating plane has more clearance than
 * the maximum possible displacement of every vertex over that whole interval.
 * Sub-microradian unresolved contact is blocked, never accepted as collision-free. */
export function rotationSweepsCube(cell: SomaCell, obstacle: SomaCell, anchor: SomaCell, axis: Axis) {
  const invariant = axisIndex[axis];
  if (Math.abs(cell[invariant] - obstacle[invariant]) >= 1 - EPS) return false;
  let radius = 0;
  for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) {
    const v = new Vector3(cell[0] + x - anchor[0], cell[1] + y - anchor[1], cell[2] + z - anchor[2]);
    v.setComponent(invariant, 0); radius = Math.max(radius, v.length());
  }
  const stack: [number, number][] = [[0, Math.PI / 2]];
  while (stack.length) {
    const [start, end] = stack.pop()!, middle = (start + end) / 2;
    const gap = separatingGap(cell, obstacle, anchor, axis, middle);
    if (gap < -EPS) return true;
    const displacement = 2 * radius * Math.sin((end - start) / 4);
    if (gap > displacement + EPS) continue;
    if (end - start < 1e-6) return true;
    stack.push([start, middle], [middle, end]);
  }
  return false;
}

function quarterTurnRange(a: number, b: number): [number, number] {
  const values = [a, b];
  const stationary = Math.atan2(b, a);
  for (const theta of [stationary, stationary + Math.PI, stationary - Math.PI]) {
    if (theta > 0 && theta < Math.PI / 2) values.push(a * Math.cos(theta) + b * Math.sin(theta));
  }
  return [Math.min(...values), Math.max(...values)];
}

export function somaRotationIssue(pieces: SomaPieceState[], id: SomaPieceId, axis: Axis): string | null {
  const piece = pieces.find(piece => piece.id === id);
  if (!piece) return '请先选择拼块。';
  const anchor = piece.cells[0], invariant = axisIndex[axis];
  const bounds = [[-12.5, 12.5], [-.5, 12.5], [-12.5, 12.5]];
  for (const cell of piece.cells) for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) {
    const relative = new Vector3(cell[0] + x - anchor[0], cell[1] + y - anchor[1], cell[2] + z - anchor[2]);
    const quarter = turn(relative, axis, Math.PI / 2);
    for (let index = 0; index < 3; index++) {
      if (index === invariant) continue;
      const [min, max] = quarterTurnRange(relative.getComponent(index), quarter.getComponent(index));
      if (min + anchor[index] < bounds[index][0] - EPS || max + anchor[index] > bounds[index][1] + EPS) {
        return index === 1 && min + anchor[index] < -.5 - EPS
          ? '旋转时边角会碰到地面，请先向上移动一格或更多，再旋转。'
          : '旋转途中会超出工作区，请先向中间移动。';
      }
    }
  }
  const obstacles = pieces.filter(piece => piece.id !== id).flatMap(piece => piece.cells);
  if (piece.cells.some(cell => obstacles.some(obstacle => rotationSweepsCube(cell, obstacle, anchor, axis)))) {
    return '转动空间不足或贴得太近，请先抬高并移到空处，再旋转。';
  }
  return null;
}
