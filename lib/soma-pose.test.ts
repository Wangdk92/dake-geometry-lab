import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { somaPose } from './soma-pose';
import { createInitialSomaState, createSomaSolutionState, rotateSomaCells, SOMA_PIECE_DEFINITIONS, SOMA_SOLUTION_COUNT, validateSomaState } from './soma';

describe('rigid animated Soma poses', () => {
  it('keeps each manual quarter-turn on the requested world axis, including symmetric pieces', () => {
    for (const original of createInitialSomaState().pieces) {
      for (const axis of ['x', 'y', 'z'] as const) {
        let piece = original; let pose = somaPose(piece);
        const direction = new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
        const turn = new Quaternion().setFromAxisAngle(direction, Math.PI / 2);
        for (let index = 0; index < 4; index++) {
          const next = { ...piece, cells: rotateSomaCells(piece.cells, axis) };
          const nextPose = somaPose(next, { piece, pose });
          expect(nextPose.quaternion.angleTo(turn.clone().multiply(pose.quaternion))).toBeLessThan(0.000001);
          piece = next; pose = nextPose;
        }
      }
    }
  });
  it('maps canonical geometry exactly onto all 240 solutions and initial pieces', () => {
    for (const state of [createInitialSomaState(), ...Array.from({ length: SOMA_SOLUTION_COUNT }, (_, index) => createSomaSolutionState(index))]) {
      for (const piece of state.pieces) {
        const pose = somaPose(piece);
        expect(pose.quaternion.length()).toBeCloseTo(1);
        const rendered = SOMA_PIECE_DEFINITIONS[piece.id].cells.map((cell) => new Vector3(...cell).applyQuaternion(pose.quaternion).add(pose.position).toArray().map(Math.round).join(',')).sort();
        expect(rendered).toEqual(piece.cells.map((cell) => cell.join(',')).sort());
      }
    }
  });
  it('rejects imported pieces below ground or beyond the same editing bounds', () => {
    for (const delta of [[0, -5, 0], [18, 0, 0]]) {
      const state = createSomaSolutionState(0);
      state.pieces.forEach((piece) => piece.cells.forEach((cell) => { cell[0] += delta[0]; cell[1] += delta[1]; }));
      expect(() => validateSomaState(state)).toThrow('坐标');
    }
  });
});
