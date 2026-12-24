// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SolidAssemblyControls } from './solid-assembly-controls';
import { NetSourceControls } from './net-source-controls';
import { initialDocument, type PieceInstance } from '@/lib/geometry';
import { currentDocument, travelHistory, useLabStore } from '@/lib/store';
import { solidFacesCoincide } from '@/lib/solid-geometry';
import { solidSurface, unfoldSurface } from '@/lib/composite-nets';
import { openBoundaryCount } from '@/lib/net-folding';

const body: PieceInstance = { id: 'body', kind: 'prism', sides: 3, base: 2, height: 3, position: [0, 1.5, 0], quaternion: [0, 0, 0, 1], color: '#3b82f6' };
const cap: PieceInstance = { ...body, id: 'cap', kind: 'pyramid', position: [12, 1.5, 0] };
beforeEach(() => {
  useLabStore.setState({ ...initialDocument(), pieces: [body, cap], connections: [], selectedPiece: cap.id, netSource: null });
  useLabStore.temporal.getState().clear();
});
afterEach(cleanup);

describe('touch assembly to whole-solid unfolding', () => {
  it('connects a user-built triangular prism and pyramid, unfolds that exterior, and undoes placement atomically', () => {
    render(<><SolidAssemblyControls /><NetSourceControls /></>);
    fireEvent.click(screen.getByRole('button', { name: '按选定面拼接' }));
    const state = useLabStore.getState();
    expect(state.connections).toHaveLength(1);
    expect(solidFacesCoincide(state.pieces[1], 'bottom', state.pieces[0], 'top')).toBe(true);
    const result = unfoldSurface(solidSurface(state.pieces));
    expect(result.faceCount).toBe(7);
    expect(result.removedFaces).toBe(2);
    expect(result.nets.length, result.message).toBeGreaterThan(0);
    result.nets.forEach(net => expect(openBoundaryCount(net.panels)).toBe(0));
    fireEvent.click(screen.getByRole('button', { name: /我的立体组合/ }));
    expect(useLabStore.getState()).toMatchObject({ activeTool: 'nets', netSource: 'solids' });
    expect(useLabStore.temporal.getState().pastStates).toHaveLength(1);
    cleanup();
    travelHistory('undo');
    expect(useLabStore.getState().connections).toHaveLength(0);
    expect(useLabStore.getState().pieces).toEqual([body, cap]);
  });

  it('keeps existing connections rigid when attaching a whole group at another face', () => {
    const lower: PieceInstance = { ...body, id: 'lower', height: 2, position: [20, 1, 0] };
    useLabStore.setState({ pieces: [body, cap, lower] });
    expect(useLabStore.getState().snapPieces('cap', 'body', 'bottom', 'top')).toBe(true);
    expect(useLabStore.getState().snapPieces('body', 'lower', 'bottom', 'top')).toBe(true);
    const [a, b, c] = useLabStore.getState().pieces;
    expect(solidFacesCoincide(b, 'bottom', a, 'top')).toBe(true);
    expect(solidFacesCoincide(a, 'bottom', c, 'top')).toBe(true);
    expect(useLabStore.getState().connections).toHaveLength(2);
  });

  it('rejects an occupied or overlapping destination without changing the saved model', () => {
    const blocker: PieceInstance = { ...body, id: 'blocker', position: [0, 4.5, 0] };
    useLabStore.setState({ pieces: [body, cap, blocker] });
    const before = currentDocument();
    expect(useLabStore.getState().snapPieces('cap', 'body', 'bottom', 'top')).toBe(false);
    expect(useLabStore.getState().status).toContain('重叠');
    expect(currentDocument()).toEqual(before);
    useLabStore.setState({ pieces: [body, cap] });
    expect(useLabStore.getState().snapPieces('cap', 'body', 'bottom', 'top')).toBe(true);
    useLabStore.setState({ pieces: [...useLabStore.getState().pieces, { ...cap, id: 'third', position: [20, 2, 0] }] });
    expect(useLabStore.getState().snapPieces('third', 'body', 'bottom', 'top')).toBe(false);
    expect(useLabStore.getState().status).toContain('占用');
  });

  it('routes both saved workspaces and the empty-workspace action to real editing', () => {
    render(<NetSourceControls />);
    fireEvent.click(screen.getByRole('button', { name: /我的方块组合/ }));
    expect(useLabStore.getState()).toMatchObject({ netSource: 'cubes', activeTool: 'nets' });
    fireEvent.click(screen.getByRole('button', { name: '自由拼搭立体 →' }));
    expect(useLabStore.getState()).toMatchObject({ netSource: null, activeTool: 'solids' });
    cleanup();
    useLabStore.setState({ pieces: [] });
    render(<NetSourceControls />);
    fireEvent.click(screen.getByRole('button', { name: /我的立体组合/ }));
    expect(useLabStore.getState()).toMatchObject({ netSource: null, activeTool: 'solids' });
  });
});
