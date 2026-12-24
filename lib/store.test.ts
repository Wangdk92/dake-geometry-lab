// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CUBE_NEIGHBORS, initialDocument, tilePoints, validateImportedDocument } from './geometry';
import { currentDocument, hydrateWorkspace, runDocumentTransaction, travelHistory, useLabStore } from './store';
import { faceSnap } from './solid-geometry';

function resetStore() {
  useLabStore.setState({
    ...initialDocument(),
    selectedCube: null,
    addTarget: null,
    selectedPiece: null,
    selectedSomaPiece: null,
    selectedNetTile: null,
    selectedTilingTile: null,
    status: '测试就绪。',
    storageReady: false,
  });
  useLabStore.temporal.getState().clear();
}

describe('workspace persistence and history', () => {
  it('adds axis-aligned squares and persists the paper orientation',()=>{
    resetStore();
    useLabStore.getState().addNetTile(4);
    const tile=useLabStore.getState().net.tiles[0],points=tilePoints(tile);
    points.forEach((p,i)=>{
      const q=points[(i+1)%4];
      expect(Math.min(Math.abs(q[0]-p[0]),Math.abs(q[1]-p[1]))).toBeLessThan(1e-9);
    });
    useLabStore.getState().updateNet({cubeNetRotation:3});
    expect(validateImportedDocument(JSON.parse(JSON.stringify(currentDocument()))).net.cubeNetRotation).toBe(3);
  });
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetStore();
    window.localStorage.clear();
  });

  it('hydrates an empty first-run browser without reporting corruption', async () => {
    await useLabStore.persist.rehydrate();
    expect(useLabStore.getState().storageReady).toBe(true);
    expect(useLabStore.getState().status).not.toContain('无法');
  });

  it('restores the matchsticks entry without changing existing geometry data or the first-run default', async () => {
    expect(initialDocument().activeTool).toBe('cubes');
    useLabStore.getState().addCube([8, 8, 8]);
    useLabStore.getState().setTool('matchsticks');
    const saved = validateImportedDocument(JSON.parse(JSON.stringify(currentDocument())));
    window.localStorage.setItem('geometry-lab-workspace-v1', JSON.stringify({ state: saved, version: 1 }));
    await useLabStore.persist.rehydrate();
    expect(useLabStore.getState().activeTool).toBe('matchsticks');
    expect(useLabStore.getState().cubes).toEqual(saved.cubes);
    expect(useLabStore.getState().net).toEqual(saved.net);
  });

  it('rehydrates only document fields and preserves application actions', async () => {
    const document = { ...initialDocument(), setTool: null, addCube: null };
    window.localStorage.setItem('geometry-lab-workspace-v1', JSON.stringify({ state: document, version: 1 }));
    await useLabStore.persist.rehydrate();
    expect(typeof useLabStore.getState().setTool).toBe('function');
    expect(typeof useLabStore.getState().addCube).toBe('function');
  });

  it('switches to the affected workbench when undoing a background edit', () => {
    const before = useLabStore.getState().cubes.length;
    useLabStore.getState().setTool('cubes');
    useLabStore.getState().addCube([8, 8, 8]);
    useLabStore.getState().setTool('tiling');
    travelHistory('undo');
    expect(useLabStore.getState().activeTool).toBe('cubes');
    expect(useLabStore.getState().cubes).toHaveLength(before);
    travelHistory('redo');
    expect(useLabStore.getState().cubes).toHaveLength(before + 1);
  });

  it('caps undo history at 50 document edits', () => {
    for (let index = 0; index < 60; index += 1) useLabStore.getState().addCube([20 + index % 20, Math.floor(index / 20), 20]);
    expect(useLabStore.temporal.getState().pastStates.length).toBeLessThanOrEqual(50);
  });

  it('keeps Soma edits in project history and returns to that workbench on undo', () => {
    useLabStore.getState().setTool('soma');
    expect(useLabStore.getState().moveSomaPiece('V', [1, 0, 0])).toBe(true);
    useLabStore.getState().setTool('cubes');
    travelHistory('undo');
    expect(useLabStore.getState().activeTool).toBe('soma');
  });

  it('normalizes numeric fields so edits remain importable', () => {
    useLabStore.getState().updateNet({ sides: 3.5, base: 2.5, height: 4.5, cubeNetIndex: 20, foldProgress: 2 });
    expect(useLabStore.getState().net).toMatchObject({ sides: 4, base: 2.5, height: 4.5, cubeNetIndex: 10, foldProgress: 1 });
    useLabStore.getState().addPiece('prism', 3.5);
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
    useLabStore.getState().updateNet({ sides: NaN, height: Infinity, foldProgress: NaN });
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
  });

  it('duplicates inward at the coordinate boundary', () => {
    useLabStore.getState().addCube([50, 0, 0]);
    useLabStore.getState().duplicateSelectedCube();
    expect(useLabStore.getState().selectedCube).toBe('49,0,0');
  });

  it('rejects model coordinates that would make the saved project unreadable', () => {
    useLabStore.getState().addPiece('prism', 3);
    const piece = useLabStore.getState().pieces.at(-1)!;
    for (const x of [1001, -1001, NaN, Infinity]) {
      useLabStore.getState().updatePiece(piece.id, { position: [x, 1.5, 0] });
      expect(useLabStore.getState().pieces.find((item) => item.id === piece.id)!.position).toEqual(piece.position);
      expect(() => validateImportedDocument(currentDocument())).not.toThrow();
    }
  });

  it('enforces the same limits when duplicating models or polygons', () => {
    useLabStore.getState().addPiece('prism', 3);
    const piece = useLabStore.getState().pieces.at(-1)!;
    useLabStore.setState({ pieces: Array.from({ length: 100 }, (_, index) => ({ ...piece, id: `piece-${index}` })) });
    useLabStore.getState().duplicatePiece('piece-0');
    expect(useLabStore.getState().pieces).toHaveLength(100);
    useLabStore.getState().addTilingTile();
    const tiling = useLabStore.getState().tiling;
    useLabStore.setState({ tiling: { ...tiling, tiles: Array.from({ length: 300 }, (_, index) => ({ ...tiling.tiles[0], id: `tile-${index}` })) } });
    useLabStore.getState().duplicateTilingTile('tile-0');
    expect(useLabStore.getState().tiling.tiles).toHaveLength(300);
  });

  it('rejects non-finite movement without corrupting Soma state', () => {
    expect(useLabStore.getState().moveSomaPiece('V', [NaN, 0, 0])).toBe(false);
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
  });

  it('restores saved projects without making hydration an undo step', async () => {
    const document = initialDocument(); document.cubes = [];
    window.localStorage.setItem('geometry-lab-workspace-v1', JSON.stringify({ state: document, version: 1 }));
    await hydrateWorkspace();
    expect(useLabStore.getState().cubes).toHaveLength(0);
    expect(useLabStore.temporal.getState().pastStates).toHaveLength(0);
    useLabStore.getState().addCube([0, 0, 0]);
    expect(useLabStore.temporal.getState().pastStates).toHaveLength(1);
  });

  it('does not record selection and status updates in undo history', () => {
    useLabStore.getState().selectCube('0,0,0');
    useLabStore.getState().setStatus('选择中');
    expect(useLabStore.temporal.getState().pastStates).toHaveLength(0);
  });

  it('preserves redo after a no-op drag or clicking the current net mode', () => {
    useLabStore.getState().addCube([8, 8, 8]);
    travelHistory('undo');
    expect(useLabStore.temporal.getState().futureStates).toHaveLength(1);
    useLabStore.getState().moveCube('0,0,0', [0, 0, 0]);
    useLabStore.getState().updateNet({ freeBuild: useLabStore.getState().net.freeBuild });
    expect(useLabStore.temporal.getState().futureStates).toHaveLength(1);
  });

  it('clears stale selections and add targets when the selected object is undone', () => {
    useLabStore.getState().addCube([9, 8, 7]);
    useLabStore.getState().selectCube('9,8,7', [9, 9, 7]);
    travelHistory('undo');
    expect(useLabStore.getState().selectedCube).toBeNull();
    expect(useLabStore.getState().addTarget).toBeNull();
    expect(useLabStore.getState().moveCube('9,8,7', [9, 9, 7])).toBe(false);
    travelHistory('redo');
    expect(useLabStore.getState().cubes.some(cube => cube.x === 9 && cube.y === 8 && cube.z === 7)).toBe(true);
    useLabStore.getState().addNetTile(4);
    travelHistory('undo');
    expect(useLabStore.getState().selectedNetTile).toBeNull();
    useLabStore.getState().addTilingTile();
    travelHistory('undo');
    expect(useLabStore.getState().selectedTilingTile).toBeNull();
  });

  it('searches all six neighboring cells when duplicating a unit cube', () => {
    useLabStore.getState().clearCubes();
    useLabStore.getState().addCube([0, 0, 0]);
    for (const delta of CUBE_NEIGHBORS.slice(0, 5)) useLabStore.getState().addCube(delta);
    useLabStore.getState().selectCube('0,0,0');
    useLabStore.getState().duplicateSelectedCube();
    expect(useLabStore.getState().selectedCube).toBe('0,0,-1');
  });

  it('preserves the resolution of circular solids when moved or resized', () => {
    for (const kind of ['cylinder', 'cone'] as const) {
      useLabStore.getState().replaceDocument(initialDocument());
      useLabStore.getState().addPiece(kind);
      const piece = useLabStore.getState().pieces[0];
      useLabStore.getState().updatePiece(piece.id, { position: [3, 2, 1] });
      expect(useLabStore.getState().pieces[0].sides).toBe(32);
      useLabStore.getState().updatePiece(piece.id, { height: 4 });
      expect(useLabStore.getState().pieces[0].sides).toBe(32);
    }
  });

  it('keeps polygons importable after many rotations and rejects invalid positions', () => {
    useLabStore.getState().addNetTile(4);
    const netId = useLabStore.getState().net.tiles[0].id;
    const tilingId = useLabStore.getState().tiling.tiles[0].id;
    for (let turn = 0; turn < 220; turn += 1) {
      const netTile = useLabStore.getState().net.tiles[0];
      useLabStore.getState().updateNetTile(netId, { rotation: netTile.rotation + Math.PI / 2 });
      const tilingTile = useLabStore.getState().tiling.tiles[0];
      useLabStore.getState().updateTilingTile(tilingId, { rotation: tilingTile.rotation + Math.PI / 2 });
    }
    for (const x of [10001, -10001, Infinity, NaN]) {
      useLabStore.getState().updateNetTile(netId, { x });
      useLabStore.getState().updateTilingTile(tilingId, { x });
    }
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
    expect(Math.abs(useLabStore.getState().net.tiles[0].rotation)).toBeLessThanOrEqual(Math.PI);
    expect(Math.abs(useLabStore.getState().tiling.tiles[0].rotation)).toBeLessThanOrEqual(Math.PI);
  });

  it('rejects a move whose endpoint is free but whose path passes through another cube', () => {
    useLabStore.getState().clearCubes();
    useLabStore.getState().addCube([0, 0, 0]);
    useLabStore.getState().addCube([2, 0, 0]);
    expect(useLabStore.getState().moveCube('0,0,0', [4, 0, 0])).toBe(false);
    expect(useLabStore.getState().cubes.some(cube => cube.x === 0)).toBe(true);
    expect(useLabStore.getState().moveCube('0,0,0', [0, 2, 0])).toBe(true);
  });

  it('allows nearby non-overlapping tall solids instead of blocking on bounding spheres', () => {
    useLabStore.getState().addPiece('cylinder');
    const a = { ...useLabStore.getState().pieces[0], id: 'a', base: 1, height: 10, position: [0, 5, 0] as [number, number, number] };
    const b = { ...a, id: 'b', position: [3, 5, 0] as [number, number, number] };
    useLabStore.setState({ pieces: [a, b], connections: [] });
    useLabStore.getState().updatePiece('a', { position: [.5, 5, 0] });
    expect(useLabStore.getState().pieces[0].position).toEqual([.5, 5, 0]);
    useLabStore.getState().updatePiece('a', { position: [5.5, 5, 0] });
    expect(useLabStore.getState().pieces[0].position).toEqual([.5, 5, 0]);
    expect(useLabStore.getState().status).toContain('途中');
  });

  it('only connects real coincident faces and preserves connections on a no-op dimension edit', () => {
    useLabStore.getState().addPiece('prism', 4);
    const a = { ...useLabStore.getState().pieces[0], id: 'a' };
    const b = { ...a, id: 'b', position: [8, 2, 0] as [number, number, number] };
    useLabStore.setState({ pieces: [a, b], connections: [] });
    useLabStore.getState().connectPieces('a', 'missing', 'top', 'bottom');
    useLabStore.getState().connectPieces('a', 'b', 'top', 'bottom');
    expect(useLabStore.getState().connections).toHaveLength(0);
    const snap = faceSnap(b, 'bottom', a, 'top')!;
    useLabStore.getState().updatePiece('b', { position: snap.position, quaternion: snap.quaternion }, true);
    useLabStore.getState().connectPieces('a', 'b', 'top', 'bottom');
    expect(useLabStore.getState().connections).toHaveLength(1);
    useLabStore.getState().updatePiece('a', { height: a.height });
    expect(useLabStore.getState().connections).toHaveLength(1);
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
  });

  it('keeps copies of boundary-positioned solid models within the saved coordinate limits', () => {
    useLabStore.getState().addPiece('prism', 3);
    const a = useLabStore.getState().pieces[0];
    useLabStore.getState().updatePiece(a.id, { position: [-999, 2, -999] });
    useLabStore.getState().duplicatePiece(a.id);
    expect(useLabStore.getState().pieces).toHaveLength(2);
    expect(() => validateImportedDocument(currentDocument())).not.toThrow();
  });

  it('bundles magnetic movement and connection into one undoable gesture', () => {
    useLabStore.getState().addPiece('prism', 4);
    const a = { ...useLabStore.getState().pieces[0], id: 'a' };
    const b = { ...a, id: 'b', position: [8, 2, 0] as [number, number, number] };
    useLabStore.setState({ pieces: [a, b], connections: [] });
    useLabStore.temporal.getState().clear();
    const snap = faceSnap(b, 'bottom', a, 'top')!;
    runDocumentTransaction(() => {
      useLabStore.getState().updatePiece('b', { position: snap.position, quaternion: snap.quaternion }, true);
      useLabStore.getState().connectPieces('a', 'b', 'top', 'bottom');
    });
    expect(useLabStore.temporal.getState().pastStates).toHaveLength(1);
    expect(useLabStore.getState().connections).toHaveLength(1);
    travelHistory('undo');
    expect(useLabStore.getState().pieces[1].position).toEqual(b.position);
    expect(useLabStore.getState().connections).toHaveLength(0);
    runDocumentTransaction(() => useLabStore.getState().setStatus('选择模型'));
    expect(useLabStore.temporal.getState().futureStates).toHaveLength(1);
    travelHistory('redo');
    expect(useLabStore.getState().pieces[1].position).toEqual(snap.position);
    expect(useLabStore.getState().connections).toHaveLength(1);
  });

  it('detaches inaccurate legacy saved connections while preserving every model', async () => {
    useLabStore.getState().addPiece('prism', 4);
    const a = { ...useLabStore.getState().pieces[0], id: 'a' };
    const b = { ...a, id: 'b', position: [8, 2, 0] as [number, number, number] };
    const document = { ...initialDocument(), pieces: [a, b], connections: [{ id: 'old-link', aId: 'a', bId: 'b', aFace: 'top', bFace: 'bottom' }] };
    useLabStore.getState().replaceDocument(document);
    expect(useLabStore.getState().pieces).toEqual(document.pieces);
    expect(useLabStore.getState().connections).toHaveLength(0);
    expect(useLabStore.getState().status).toContain('未对齐');
    window.localStorage.setItem('geometry-lab-workspace-v1', JSON.stringify({ state: document, version: 1 }));
    await hydrateWorkspace();
    expect(useLabStore.getState().pieces).toEqual(document.pieces);
    expect(useLabStore.getState().connections).toHaveLength(0);
    expect(useLabStore.getState().status).toContain('未对齐');
  });

  it('blocks a 90-degree model turn when only the intermediate sweep intersects an obstacle', () => {
    useLabStore.getState().addPiece('prism', 4);
    const a = { ...useLabStore.getState().pieces[0], id: 'a', base: 1, height: 8, position: [0, 0, 0] as [number, number, number] };
    const b = { ...a, id: 'b', base: 1, height: 1, position: [-2, 2, 0] as [number, number, number] };
    useLabStore.setState({ pieces: [a, b], connections: [] });
    useLabStore.getState().rotatePiece('a', 'z');
    expect(useLabStore.getState().pieces[0].quaternion).toEqual(a.quaternion);
    expect(useLabStore.getState().status).toContain('旋转过程中');
  });

  it('preserves exact rectangular kit geometry through edits and save/import', () => {
    useLabStore.getState().setNetTarget('prism');
    useLabStore.getState().updateNet({ sides: 5, base: 2, height: 7 });
    useLabStore.getState().loadNetFaceKit();
    const tile = useLabStore.getState().net.tiles[0];
    useLabStore.getState().updateNetTile(tile.id, { x: 150, rotation: Math.PI / 2 });
    const restored = validateImportedDocument(currentDocument());
    expect(restored.net.tiles[0].localPoints).toEqual(tile.localPoints);
    expect(restored.net.tiles[0].x).toBe(150);
  });

  it('keeps the in-memory project usable when browser storage throws', () => {
    const listener = () => useLabStore.getState().markStorageUnavailable();
    window.addEventListener('geometry-lab-storage-error', listener);
    useLabStore.getState().markStorageReady();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); });
    expect(() => useLabStore.getState().addCube([9, 9, 9])).not.toThrow();
    expect(useLabStore.getState().cubes.some((cube) => cube.x === 9 && cube.y === 9 && cube.z === 9)).toBe(true);
    expect(useLabStore.getState().storageReady).toBe(false);
    useLabStore.getState().replaceDocument(initialDocument());
    expect(useLabStore.getState().storageReady).toBe(false);
    window.removeEventListener('geometry-lab-storage-error', listener);
  });

  it('preserves malformed saved JSON instead of overwriting it with a blank project', async () => {
    window.localStorage.setItem('geometry-lab-workspace-v1', '{bad json');
    await hydrateWorkspace();
    expect(useLabStore.getState().storageReady).toBe(false);
    expect(useLabStore.getState().status).toContain('导出');
    expect(window.localStorage.getItem('geometry-lab-workspace-v1')).toBe('{bad json');
  });
});
