import { describe, expect, it } from 'vitest';
import { createInitialSomaState, createSomaSolutionState, rotateSomaCells, somaPlacementIssue, translateSomaCells, type SomaCell, type SomaPieceState } from './soma';
import { rotationSweepsCube, somaRotationIssue, somaTranslationIssue, translationSweepsCube } from './soma-motion';
import { somaTransitionKind } from './soma-pose';

describe('continuous Soma collision checks', () => {
  it('blocks a clear destination reached through an obstacle, including diagonal drags', () => {
    expect(translationSweepsCube([0, 0, 0], [4, 0, 0], [2, 0, 0])).toBe(true);
    expect(translationSweepsCube([0, 0, 0], [4, 4, 0], [2, 2, 0])).toBe(true);
    expect(translationSweepsCube([0, 0, 0], [100, 0, 0], [51, 0, 0])).toBe(true);
    expect(translationSweepsCube([0, 0, 0], [4, 0, 0], [2, 1, 0])).toBe(false);
    expect(translationSweepsCube([0, 0, 0], [-4, 0, 0], [1, 0, 0])).toBe(false);
    expect(translationSweepsCube([0, 0, 0], [1, 0, 0], [2, 0, 0])).toBe(false);
  });
  it('detects the swept corner even though quarter-turn start and end do not overlap', () => {
    // The cube at radius 2 crosses the obstacle near 45°, not at either endpoint.
    expect(rotationSweepsCube([2, 3, 0], [1, 3, -1], [0, 3, 0], 'y')).toBe(true);
    // Radius 8 creates a narrow angular contact away from a 10° sampling grid.
    expect(rotationSweepsCube([8, 3, 0], [7, 3, -4], [0, 3, 0], 'y')).toBe(true);
    expect(rotationSweepsCube([2, 3, 0], [1, 4, -1], [0, 3, 0], 'y')).toBe(false);
    expect(rotationSweepsCube([2, 3, 0], [5, 3, -5], [0, 3, 0], 'y')).toBe(false);
  });
  it('allows touching faces during straight extraction from a completed solution', () => {
    const pieces = createSomaSolutionState(0).pieces;
    // At least one piece in every tested solution can start moving away without
    // treating contact at t=0 as solid intersection.
    for (let index = 0; index < 40; index++) {
      const state = createSomaSolutionState(index);
      const canExtract = state.pieces.some(piece => ([[1,0,0],[-1,0,0],[0,1,0],[0,0,1],[0,0,-1]] as SomaCell[]).some(delta =>
        !somaPlacementIssue(state.pieces, piece.id, translateSomaCells(piece.cells, delta)) && !somaTranslationIssue(state.pieces, piece.id, delta)));
      expect(canExtract).toBe(true);
    }
    expect(somaTranslationIssue(pieces, pieces[0].id, [0, 0, 0])).toBeNull();
  });
  it('requires enough room above the floor for an entire rigid cube to turn', () => {
    const v = createInitialSomaState().pieces[0];
    expect(somaRotationIssue([v], v.id, 'z')).toContain('地面');
    const raised = { ...v, cells: translateSomaCells(v.cells, [0, 3, 0]) };
    for (const axis of ['x', 'y', 'z'] as const) expect(somaRotationIssue([raised], raised.id, axis)).toBeNull();
  });
  it('conservatively asks for clearance when a rotation contains exact tangencies', () => {
    const v: SomaPieceState = { id: 'V', color: '#123456', cells: [[0,2,0],[1,2,0],[0,2,1]] };
    const l: SomaPieceState = { id: 'L', color: '#654321', cells: [[-1,3,0],[-2,3,0],[-3,3,0],[-3,3,1]] };
    expect(somaRotationIssue([v,l], 'V', 'z')).toContain('贴得太近');
    const separated = { ...l, cells: translateSomaCells(l.cells, [-2,0,0]) };
    expect(somaRotationIssue([v,separated], 'V', 'z')).toBeNull();
  });
  it('does not confuse a distant replacement with an assembly motion', () => {
    const before = createInitialSomaState().pieces;
    expect(somaTransitionKind(before, createSomaSolutionState(0).pieces)).toBe('replace');
    expect(somaTransitionKind(createSomaSolutionState(0).pieces, createSomaSolutionState(1).pieces)).toBe('replace');
    const moved = before.map((piece, index) => index ? piece : { ...piece, cells: translateSomaCells(piece.cells, [0, 3, 0]) });
    expect(somaTransitionKind(before, moved)).toBe('motion');
    const rotated = moved.map((piece, index) => index ? piece : { ...piece, cells: rotateSomaCells(piece.cells, 'y') });
    expect(somaTransitionKind(moved, rotated)).toBe('motion');
    expect(somaTransitionKind(rotated, moved)).toBe('motion');
    const recolored = before.map(piece => ({ ...piece, color: '#123456' }));
    expect(somaTransitionKind(before, recolored)).toBe('same');
  });
  it('checks the path when importing a single translated piece as well', () => {
    const piece: SomaPieceState = { id: 'V', color: '#123456', cells: [[-4, 3, 0],[-4,3,1],[-4,4,0]] };
    const obstacle: SomaPieceState = { id: 'L', color: '#654321', cells: [[0,3,0],[0,3,1],[0,3,2],[0,4,0]] };
    const before = [piece, obstacle];
    const after = [{ ...piece, cells: translateSomaCells(piece.cells, [8, 0, 0]) }, obstacle];
    expect(somaPlacementIssue(before, 'V', after[0].cells)).toBeNull();
    expect(somaTranslationIssue(before, 'V', [8,0,0])).toContain('途中');
    expect(somaTransitionKind(before, after)).toBe('replace');
  });
});
