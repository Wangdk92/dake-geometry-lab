import { describe, expect, it } from 'vitest';

import {
  SOMA_PIECE_IDS,
  SOMA_SOLUTIONS,
  createInitialSomaState,
  createSomaSolutionState,
  isSomaPieceShape,
  rotateSomaCells,
  somaMetrics,
  somaPlacementIssue,
} from './soma';

describe('Soma cube', () => {
  it('contains 240 symmetry-distinct complete solutions', () => {
    expect(SOMA_SOLUTIONS).toHaveLength(240);
    expect(new Set(SOMA_SOLUTIONS)).toHaveLength(240);

    SOMA_SOLUTIONS.forEach((solution) => {
      expect(solution).toHaveLength(27);
      expect(solution.split('').filter((id) => id === 'V')).toHaveLength(3);
      SOMA_PIECE_IDS.filter((id) => id !== 'V').forEach((id) => {
        expect(solution.split('').filter((value) => value === id)).toHaveLength(4);
      });
    });
  });

  it('decodes every solution into seven valid pieces and a 3×3×3 cube', () => {
    for (let index = 0; index < SOMA_SOLUTIONS.length; index += 1) {
      const state = createSomaSolutionState(index);
      expect(state.pieces.every((piece) => isSomaPieceShape(piece.id, piece.cells))).toBe(true);
      expect(somaMetrics(state.pieces)).toMatchObject({
        pieceCount: 7,
        cellCount: 27,
        occupiedCount: 27,
        overlapCount: 0,
        complete: true,
        bounds: { size: [3, 3, 3] },
      });
    }
  });

  it('keeps a piece unchanged after four quarter turns', () => {
    const original = createInitialSomaState().pieces[1].cells;
    for (const axis of ['x', 'y', 'z'] as const) {
      let cells = original;
      for (let turn = 0; turn < 4; turn += 1) cells = rotateSomaCells(cells, axis);
      expect(cells).toEqual(original);
    }
  });

  it('rejects collisions and cells below the ground', () => {
    const state = createSomaSolutionState(0);
    const moving = state.pieces[0];
    const target = state.pieces[1];
    const collided = moving.cells.map((_, index) => target.cells[index % target.cells.length]);
    expect(somaPlacementIssue(state.pieces, moving.id, collided)).not.toBeNull();

    const initial = createInitialSomaState();
    const v = initial.pieces.find((piece) => piece.id === 'V')!;
    expect(somaPlacementIssue(initial.pieces, 'V', v.cells.map(([x, y, z]) => [x, y - 2, z]))).toContain('地面');
  });
});
