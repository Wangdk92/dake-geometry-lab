import { Matrix4, Quaternion, Vector3 } from 'three';
import { SOMA_PIECE_DEFINITIONS, rotateSomaCells, type SomaCell, type SomaPieceState } from './soma';
import { somaRotationIssue, somaTranslationIssue } from './soma-motion';

// Only proper rotations: a left-handed piece can never become its mirror image.
const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const rotations = directions.flatMap((x) => directions.flatMap((y) => {
  const u = new Vector3(...x); const v = new Vector3(...y);
  if (u.dot(v) !== 0) return [];
  const matrix = new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v));
  return [{ matrix, quaternion: new Quaternion().setFromRotationMatrix(matrix) }];
}));

export interface SomaPose { position: Vector3; quaternion: Quaternion }

/** Only an individually checked physical move is animated as an assembly move.
 * Loading a solution, import, or interrupted undo is shown as a scene replacement. */
export function somaTransitionKind(from: SomaPieceState[], to: SomaPieceState[]): 'same' | 'motion' | 'replace' {
  if (from.length !== to.length || from.some((piece, index) => piece.id !== to[index].id)) return 'replace';
  const changed = from.filter((piece, index) => piece.cells.some((cell, i) => cell.some((value, a) => value !== to[index].cells[i]?.[a])) || piece.cells.length !== to[index].cells.length);
  if (!changed.length) return 'same';
  if (changed.length !== 1) return 'replace';
  const before = changed[0], after = to.find(piece => piece.id === before.id)!;
  const equal = (cells: SomaCell[]) => cells.every((cell, i) => cell.every((value, a) => value === after.cells[i]?.[a]));
  const delta = after.cells[0].map((value, axis) => value - before.cells[0][axis]) as SomaCell;
  if (equal(before.cells.map(cell => cell.map((value, axis) => value + delta[axis]) as SomaCell))) {
    return somaTranslationIssue(from, before.id, delta) ? 'replace' : 'motion';
  }
  for (const axis of ['x', 'y', 'z'] as const) {
    if (equal(rotateSomaCells(before.cells, axis))) return somaRotationIssue(from, before.id, axis) ? 'replace' : 'motion';
    // Undo travels along the already-checked inverse path.
    if (equal(rotateSomaCells(rotateSomaCells(rotateSomaCells(before.cells, axis), axis), axis))) {
      return somaRotationIssue(to, before.id, axis) ? 'replace' : 'motion';
    }
  }
  return 'replace';
}

export function somaPose(piece: SomaPieceState, previous?: { piece: SomaPieceState; pose: SomaPose } | null): SomaPose {
  // Manual moves preserve cell order. Match each physical cell to itself so
  // symmetric pieces still turn around the axis the learner actually chose.
  if (previous && previous.piece.id === piece.id) {
    for (const rotation of rotations) {
      const offset = new Vector3(...piece.cells[0]).sub(new Vector3(...previous.piece.cells[0]).applyMatrix4(rotation.matrix));
      if (previous.piece.cells.every((cell, index) => {
        const transformed = new Vector3(...cell).applyMatrix4(rotation.matrix).add(offset);
        return transformed.distanceToSquared(new Vector3(...piece.cells[index])) < 0.000001;
      })) {
        return {
          position: previous.pose.position.clone().applyMatrix4(rotation.matrix).add(offset),
          quaternion: rotation.quaternion.clone().multiply(previous.pose.quaternion),
        };
      }
    }
  }
  const canonical = SOMA_PIECE_DEFINITIONS[piece.id].cells;
  const target = new Set(piece.cells.map((cell) => cell.join(',')));
  for (const rotation of rotations) {
    const cells = canonical.map((cell) => new Vector3(...cell).applyMatrix4(rotation.matrix).toArray() as SomaCell);
    for (const anchor of piece.cells) {
      const position = new Vector3(...anchor).sub(new Vector3(...cells[0]));
      if (cells.every((cell) => target.has(cell.map((value, axis) => Math.round(value + position.getComponent(axis))).join(',')))) {
        return { position, quaternion: rotation.quaternion.clone() };
      }
    }
  }
  throw new Error('无法确定七巧板拼块方向。');
}
