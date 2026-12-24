'use client';

import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { temporal, type TemporalState } from 'zundo';
import { useStore } from 'zustand';
import { Quaternion, Vector3 } from 'three';
import { nextNetFaceColor } from './net-appearance';
import { somaTranslationIssue, somaRotationIssue, translationSweepsCube } from './soma-motion';
import { solidOverlap, groupCollision, groupTranslationBlocked, groupTransformBlocked, solidFacesCoincide, faceSnap, groupAtRoot } from './solid-geometry';

import {
  clampInt,
  cubeKey,
  CUBE_NEIGHBORS,
  createTilingTemplate,
  DEFAULT_CUBE_COLOR,
  FACE_COLORS,
  initialDocument,
  netFaceKit,
  rotateCubes,
  snapTile,
  validateImportedDocument,
  type FaceConnection,
  type NetState,
  type NetTarget,
  type NetTile,
  type PieceInstance,
  type PolygonTile,
  type SolidKind,
  isRoundSolid, isTruncatedSolid,
  type Tool,
  type Vec3,
  type WorkspaceDocument,
} from '@/lib/geometry';
import {
  createInitialSomaState,
  createSomaSolutionState,
  SOMA_SOLUTION_COUNT,
  rotateSomaCells,
  somaPlacementIssue,
  translateSomaCells,
  wrapSomaSolutionIndex,
  type SomaCell,
  type SomaPieceId,
} from '@/lib/soma';

type DocumentSlice = Pick<WorkspaceDocument, 'cubes' | 'pieces' | 'connections' | 'soma' | 'net' | 'tiling'>;

// Local object identity also works in non-secure preview contexts.
function objectId() {
  if(typeof crypto.randomUUID==='function') return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

interface LabState extends WorkspaceDocument {
  netSource: 'cubes'|'solids'|'example'|null;
  openCompositeNet: (source:'cubes'|'solids'|'example')=>void;
  selectedCube: string | null;
  addTarget: Vec3 | null;
  selectedPiece: string | null;
  selectedSomaPiece: SomaPieceId | null;
  selectedNetTile: string | null;
  selectedTilingTile: string | null;
  status: string;
  storageReady: boolean;
  hydrationComplete: boolean;

  setTool: (tool: Tool) => void;
  setStatus: (message: string) => void;
  markStorageReady: () => void;
  markStorageUnavailable: () => void;

  selectCube: (key: string | null, addTarget?: Vec3 | null) => void;
  addCube: (coords: Vec3, color?: string) => boolean;
  moveCube: (fromKey: string, coords: Vec3) => boolean;
  removeSelectedCube: () => void;
  duplicateSelectedCube: () => void;
  clearCubes: () => void;
  rotateAllCubes: (axis: 'x' | 'y' | 'z') => void;

  addPiece: (kind: SolidKind, sides?: number) => void;
  selectPiece: (id: string | null) => void;
  updatePiece: (id: string, patch: Partial<PieceInstance>, collisionChecked?: boolean) => void;
  rotatePiece: (id: string, axis: 'x' | 'y' | 'z') => void;
  duplicatePiece: (id: string) => void;
  removePiece: (id: string) => void;
  connectPieces: (aId: string, bId: string, aFace: string, bFace: string) => void;
  snapPieces: (movingId: string, targetId: string, movingFace: string, targetFace: string) => boolean;
  disconnectPiece: (id: string) => void;

  selectSomaPiece: (id: SomaPieceId | null) => void;
  moveSomaPiece: (id: SomaPieceId, delta: SomaCell) => boolean;
  rotateSomaPiece: (id: SomaPieceId, axis: 'x' | 'y' | 'z') => boolean;
  resetSoma: () => void;
  loadSomaSolution: (index: number) => void;

  updateNet: (patch: Partial<NetState>) => void;
  setNetTarget: (target: NetTarget) => void;
  addNetTile: (sides: number) => void;
  updateNetTile: (id: string, patch: Partial<NetTile>, snap?: boolean) => void;
  removeNetTile: (id: string) => void;
  clearNetTiles: () => void;
  loadNetFaceKit: () => void;
  selectNetTile: (id: string | null) => void;

  updateTilingSettings: (patch: Partial<Pick<WorkspaceDocument['tiling'], 'selectedSides' | 'selectedSide'>>) => void;
  addTilingTile: () => void;
  updateTilingTile: (id: string, patch: Partial<PolygonTile>, snap?: boolean) => void;
  removeTilingTile: (id: string) => void;
  duplicateTilingTile: (id: string) => void;
  clearTiling: () => void;
  loadTilingTemplate: (sides: 3 | 4 | 6) => void;
  selectTilingTile: (id: string | null) => void;

  replaceDocument: (document: WorkspaceDocument) => void;
}

const initial = initialDocument();
let storageFailed = false;
const memoryStorage = new Map<string, string>();

function reportStorageFailure() {
  if (storageFailed) return;
  storageFailed = true;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('geometry-lab-storage-error'));
}

const safeStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window === 'undefined') return memoryStorage.get(name) ?? null;
    try { return window.localStorage.getItem(name) ?? memoryStorage.get(name) ?? null; }
    catch { reportStorageFailure(); return memoryStorage.get(name) ?? null; }
  },
  setItem: (name, value) => {
    memoryStorage.set(name, value);
    // Never overwrite an unreadable saved project with the fallback document.
    if (typeof window === 'undefined' || storageFailed) return;
    try { window.localStorage.setItem(name, value); }
    catch { reportStorageFailure(); }
  },
  removeItem: (name) => {
    memoryStorage.delete(name);
    if (typeof window === 'undefined') return;
    try { window.localStorage.removeItem(name); }
    catch { reportStorageFailure(); }
  },
};

function multiplyQuaternion(a: [number, number, number, number], b: [number, number, number, number]): [number, number, number, number] {
  const [ax, ay, az, aw] = a; const [bx, by, bz, bw] = b;
  const result: [number, number, number, number] = [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
  const length = Math.hypot(...result);
  return result.map((value) => value / length) as [number, number, number, number];
}

function rotateVector(vector: Vec3, quaternion: [number, number, number, number]): Vec3 {
  const [x, y, z, w] = quaternion; const [vx, vy, vz] = vector;
  const tx = 2 * (y * vz - z * vy); const ty = 2 * (z * vx - x * vz); const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

function connectedPieceIds(start: string, connections: FaceConnection[]) {
  const visited = new Set([start]); const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    connections.forEach((connection) => {
      const next = connection.aId === current ? connection.bId : connection.bId === current ? connection.aId : null;
      if (next && !visited.has(next)) { visited.add(next); queue.push(next); }
    });
  }
  return visited;
}

function solidBoundingRadius(piece: Pick<PieceInstance, 'kind' | 'sides' | 'base' | 'height' | 'width'>) {
  const radial = piece.kind==='cuboid'?Math.hypot(piece.base,piece.width??piece.base)/2:isRoundSolid(piece.kind) ? piece.base : piece.base / (2 * Math.sin(Math.PI / piece.sides));
  return Math.hypot(radial, piece.height / 2);
}

function boundingSpheresOverlap(a: PieceInstance, b: PieceInstance, padding = .08) {
  const distance = Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);
  return distance + padding < solidBoundingRadius(a) + solidBoundingRadius(b);
}

function openPosition(piece: PieceInstance, pieces: PieceInstance[], origin: Vec3 = [0, piece.height / 2, 0]): Vec3 {
  const step = Math.max(2.5, solidBoundingRadius(piece));
  for (let ring = 0; ring <= 80; ring += 1) {
    for (let x = -ring; x <= ring; x += 1) for (let z = -ring; z <= ring; z += 1) {
      if (ring && Math.abs(x) !== ring && Math.abs(z) !== ring) continue;
      const candidate: PieceInstance = { ...piece, position: [origin[0] + x * step, origin[1], origin[2] + z * step] };
      if (candidate.position.some(value => Math.abs(value) > 1000)) continue;
      if (!pieces.some((other) => boundingSpheresOverlap(candidate, other, .45))) return candidate.position;
    }
  }
  // The bounded search has ample space for the 100-model limit; restart near
  // the center for unusual imported groups at the workspace boundary.
  return openPosition(piece, pieces, [0, piece.height / 2, 0]);
}

function normalizedTile<T extends PolygonTile>(tile: T): T | null {
  if (![tile.x, tile.y].every(value => Number.isFinite(value) && Math.abs(value) <= 10000)
    || !Number.isFinite(tile.rotation)
    || !Number.isInteger(tile.sides) || tile.sides < 3 || tile.sides > 24
    || !Number.isFinite(tile.side) || tile.side < .01 || tile.side > 5000
    || !/^#[\da-f]{6}$/i.test(tile.color)) return null;
  // Keep an arbitrary number of 15°/90° turns exportable and numerically stable.
  const rotation = Math.atan2(Math.sin(tile.rotation), Math.cos(tile.rotation));
  return { ...tile, rotation };
}

function repairSavedConnections(document: WorkspaceDocument) {
  const pieces = new Map(document.pieces.map(piece => [piece.id, piece]));
  const connections = document.connections.filter(connection => {
    const a = pieces.get(connection.aId), b = pieces.get(connection.bId);
    return a && b && solidFacesCoincide(a, connection.aFace, b, connection.bFace);
  });
  const removed = document.connections.length - connections.length;
  return { document: removed ? { ...document, connections } : document, removed };
}

export const useLabStore = create<LabState>()(
  temporal(
    persist(
      (set, get) => ({
        ...initial,
        netSource: null,
        openCompositeNet: (netSource)=>set({netSource,activeTool:'nets',status:'正在查看组合外表面；原拼搭作品保持不变。'}),
        selectedCube: null,
        addTarget: null,
        selectedPiece: null,
        selectedSomaPiece: 'V',
        selectedNetTile: null,
        selectedTilingTile: null,
        status: '工作台已就绪。',
        storageReady: false,
        hydrationComplete: false,

        setTool: (activeTool) => set({ activeTool, netSource:null, status: `已切换到${{ cubes: '单位方块', solids: '立体模型', soma: '立体七巧板', nets: '展开图', tiling: '密铺', matchsticks: '火柴棍' }[activeTool]}工作台。` }),
        setStatus: (status) => set({ status }),
        markStorageReady: () => set({ storageReady: true }),
        markStorageUnavailable: () => set({ storageReady: false, status: '浏览器自动保存不可用，请使用“导出项目”备份。' }),

        selectCube: (selectedCube, addTarget = null) => set({ selectedCube, addTarget }),
        addCube: (coords, color = DEFAULT_CUBE_COLOR) => {
          const [x, y, z] = coords.map((value) => clampInt(value, -50, 50)) as Vec3;
          const state = get();
          if (state.cubes.length >= 1000) { set({ status: '已达到 1000 个方块的上限。' }); return false; }
          const key = `${x},${y},${z}`;
          if (state.cubes.some((cube) => cubeKey(cube) === key)) { set({ status: '这个坐标已经有方块。' }); return false; }
          set({ cubes: [...state.cubes, { x, y, z, color }], selectedCube: key, addTarget: null, status: `已在 (${x}, ${y}, ${z}) 添加方块。` });
          return true;
        },
        moveCube: (fromKey, coords) => {
          const [x, y, z] = coords.map((value) => clampInt(value, -50, 50)) as Vec3;
          const state = get(); const targetKey = `${x},${y},${z}`;
          if (!state.cubes.some(cube => cubeKey(cube) === fromKey)) { set({ selectedCube: null, addTarget: null, status: '原方块已不存在，请重新选择。' }); return false; }
          if (targetKey !== fromKey && state.cubes.some((cube) => cubeKey(cube) === targetKey)) { set({ status: '目标网格被占用，方块已回到原位。' }); return false; }
          const moving = state.cubes.find(cube => cubeKey(cube) === fromKey)!;
          const delta: Vec3 = [x - moving.x, y - moving.y, z - moving.z];
          if (state.cubes.some(cube => cubeKey(cube) !== fromKey && translationSweepsCube([moving.x, moving.y, moving.z], delta, [cube.x, cube.y, cube.z]))) { set({ status: '移动途中会碰到其他方块，请先抬高或绕开。' }); return false; }
          set({ cubes: state.cubes.map((cube) => cubeKey(cube) === fromKey ? { ...cube, x, y, z } : cube), selectedCube: targetKey, addTarget: null, status: `方块已移到 (${x}, ${y}, ${z})。` });
          return true;
        },
        removeSelectedCube: () => {
          const state = get(); if (!state.selectedCube) return;
          set({ cubes: state.cubes.filter((cube) => cubeKey(cube) !== state.selectedCube), selectedCube: null, addTarget: null, status: '已删除选中方块。' });
        },
        duplicateSelectedCube: () => {
          const state = get(); const cube = state.cubes.find((item) => cubeKey(item) === state.selectedCube); if (!cube) return;
          const candidates: Vec3[] = CUBE_NEIGHBORS.map(([dx, dy, dz]) => [cube.x + dx, cube.y + dy, cube.z + dz]);
          const target = candidates.find((value) => value.every((coordinate) => coordinate >= -50 && coordinate <= 50) && !state.cubes.some((item) => cubeKey(item) === value.join(',')));
          if (target) get().addCube(target, cube.color); else set({ status: '周围没有可用网格。' });
        },
        clearCubes: () => set({ cubes: [], selectedCube: null, addTarget: null, status: '已清空单位方块。' }),
        rotateAllCubes: (axis) => {
          const next = rotateCubes(get().cubes, axis);
          if (!next) set({ status: '旋转后会越出坐标范围，已取消。' });
          else set({ cubes: next, selectedCube: null, addTarget: null, status: `整体已绕 ${axis.toUpperCase()} 轴旋转 90°。` });
        },

        addPiece: (kind, sides = kind === 'prism' ? 3 : kind === 'pyramid' ? 4 : 32) => {
          const state = get(); if (state.pieces.length >= 100) { set({ status: '已达到 100 个模型的上限。' }); return; }
          sides = isRoundSolid(kind) ? 32 : kind==='cuboid'?4:clampInt(sides, 3, 12);
          const id = objectId();
          const piece: PieceInstance = { id, kind, sides, base: 2, height: 3, ...(isTruncatedSolid(kind)?{topBase:1}:{}),...(kind==='cuboid'?{width:2}:{}), position: [0, 1.5, 0], quaternion: [0, 0, 0, 1], color: FACE_COLORS[state.pieces.length % FACE_COLORS.length] };
          piece.position = openPosition(piece, state.pieces);
          set({ pieces: [...state.pieces, piece], selectedPiece: id, status: '已添加立体模型。' });
        },
        selectPiece: (selectedPiece) => set({ selectedPiece }),
        updatePiece: (id, patch, collisionChecked = false) => set((state) => {
          const anchor = state.pieces.find((piece) => piece.id === id); if (!anchor) return state;
          if (patch.position && !patch.position.every((value) => Number.isFinite(value) && Math.abs(value) <= 1000)) {
            return { status: '位置必须在 −1000 到 1000 之间，已保留原位置。' };
          }
          if (patch.quaternion && (patch.quaternion.some((value) => !Number.isFinite(value)) || Math.hypot(...patch.quaternion) < 0.9 || Math.hypot(...patch.quaternion) > 1.1)) {
            return { status: '旋转参数无效，已保留原方向。' };
          }
          if (patch.quaternion) {
            const length = Math.hypot(...patch.quaternion);
            patch = { ...patch, quaternion: patch.quaternion.map(value => value / length) as [number, number, number, number] };
          }
          const linked = connectedPieceIds(id, state.connections);
          const nextPosition = patch.position ?? anchor.position;
          const nextQuaternion = patch.quaternion ?? anchor.quaternion;
          const inverseAnchor: [number, number, number, number] = [-anchor.quaternion[0], -anchor.quaternion[1], -anchor.quaternion[2], anchor.quaternion[3]];
          const deltaQuaternion = multiplyQuaternion(nextQuaternion, inverseAnchor);
          const movedGroup = Boolean(patch.position || patch.quaternion) && linked.size > 1;
          const nextKind = patch.kind ?? anchor.kind;
          const nextSides = isRoundSolid(nextKind) ? 32 : nextKind==='cuboid'?4:clampInt(patch.sides ?? anchor.sides, 3, 12);
          const decimal=(v:number,min=.1,max=30)=>Number.isFinite(v)?Math.round(Math.max(min,Math.min(max,v))*1000)/1000:min;
          const nextBase = decimal(patch.base ?? anchor.base,isTruncatedSolid(nextKind)?.2:.1);
          const nextHeight = decimal(patch.height ?? anchor.height);
          const topBase = isTruncatedSolid(nextKind)?decimal(patch.topBase??anchor.topBase??nextBase/2,.1,nextBase-.1):undefined;
          const width = nextKind==='cuboid'?decimal(patch.width??anchor.width??nextBase):undefined;
          const changesGeometry = nextKind !== anchor.kind || nextSides !== anchor.sides || nextBase !== anchor.base || nextHeight !== anchor.height || topBase !== anchor.topBase || width !== anchor.width;
          const pieces = state.pieces.map((piece) => {
            if (piece.id === id) return { ...piece, ...patch, id: piece.id, sides: nextSides, base: nextBase, height: nextHeight, topBase, width };
            if (!movedGroup || !linked.has(piece.id)) return piece;
            const relative: Vec3 = [piece.position[0] - anchor.position[0], piece.position[1] - anchor.position[1], piece.position[2] - anchor.position[2]];
            const rotated = rotateVector(relative, deltaQuaternion);
            return {
              ...piece,
              position: [nextPosition[0] + rotated[0], nextPosition[1] + rotated[1], nextPosition[2] + rotated[2]] as Vec3,
              quaternion: multiplyQuaternion(deltaQuaternion, piece.quaternion),
            };
          });
          const movedPieces = pieces.filter((piece) => linked.has(piece.id));
          if (movedPieces.some((piece) => piece.position.some((value) => !Number.isFinite(value) || Math.abs(value) > 1000))) {
            return { status: '这次变换会让整组模型超出坐标范围，已取消。' };
          }
          const outside = pieces.filter((piece) => !linked.has(piece.id));
          const resizedAnchor = pieces.find((piece) => piece.id === id)!;
          if (changesGeometry && pieces.some((piece) => piece.id !== id && solidOverlap(resizedAnchor, piece))) {
            return { ...state, status: '参数变更可能造成穿模，请先拆开并移远。' };
          }
          if (Boolean(patch.position || patch.quaternion) && groupCollision(movedPieces, outside)) {
            return { status: '目标位置与其他模型重叠，已取消。' };
          }
          const originalGroup = state.pieces.filter(piece => linked.has(piece.id));
          if (!collisionChecked && patch.position && !patch.quaternion && groupTranslationBlocked(originalGroup, movedPieces, outside)) {
            return { status: '移动途中会穿过其他模型，请先抬高或绕开。' };
          }
          if (!collisionChecked && patch.quaternion && groupTransformBlocked(originalGroup, movedPieces, outside, id)) {
            return { status: '旋转过程中会碰到其他模型，已取消。' };
          }
          return {
            pieces,
            connections: changesGeometry ? state.connections.filter((connection) => connection.aId !== id && connection.bId !== id) : state.connections,
            status: changesGeometry && linked.size > 1 ? '尺寸已更新，原磁吸关系已拆开。' : patch.quaternion ? linked.size > 1 ? '已旋转整组模型。' : '模型已旋转。' : movedGroup ? '已移动整组模型。' : state.status,
          };
        }),
        rotatePiece: (id, axis) => {
          const s = Math.SQRT1_2;
          const turn: [number, number, number, number] = axis === 'x' ? [s, 0, 0, s] : axis === 'y' ? [0, s, 0, s] : [0, 0, s, s];
          const piece = get().pieces.find((item) => item.id === id); if (!piece) return;
          get().updatePiece(id, { quaternion: multiplyQuaternion(turn, piece.quaternion) });
        },
        duplicatePiece: (id) => {
          const state = get(); const piece = state.pieces.find((item) => item.id === id); if (!piece) return;
          if (state.pieces.length >= 100) { set({ status: '已达到 100 个模型的上限。' }); return; }
          const copy: PieceInstance = { ...piece, id: objectId(), position: [...piece.position] };
          copy.position = openPosition(copy, state.pieces, [piece.position[0], piece.position[1], piece.position[2]]);
          set({ pieces: [...state.pieces, copy], selectedPiece: copy.id, status: '已复制模型并放到空位置。' });
        },
        removePiece: (id) => set((state) => ({ pieces: state.pieces.filter((piece) => piece.id !== id), connections: state.connections.filter((connection) => connection.aId !== id && connection.bId !== id), selectedPiece: state.selectedPiece === id ? null : state.selectedPiece, status: '已删除模型。' })),
        connectPieces: (aId, bId, aFace, bFace) => {
          const state = get();
          const a = state.pieces.find(piece => piece.id === aId);
          const b = state.pieces.find(piece => piece.id === bId);
          if (!a || !b || aId === bId || !solidFacesCoincide(a, aFace, b, bFace)) { set({ status: '两个平面尚未准确对齐，请重新拖近吸附。' }); return; }
          if (connectedPieceIds(aId, state.connections).has(bId)) { set({ status: '这两个模型已经属于同一组。' }); return; }
          const usesFace = (connection: FaceConnection, id: string, face: string) => (connection.aId === id && connection.aFace === face) || (connection.bId === id && connection.bFace === face);
          if (state.connections.some((connection) => usesFace(connection, aId, aFace) || usesFace(connection, bId, bFace))) { set({ status: '这个连接面已被占用，请选择其他平面。' }); return; }
          const connection: FaceConnection = { id: objectId(), aId, bId, aFace, bFace };
          set({ connections: [...state.connections, connection], status: '平面已磁吸对齐。' });
        },
        snapPieces: (movingId, targetId, movingFace, targetFace) => {
          const state = get();
          const fail = (status: string) => { set({ status }); return false; };
          const moving = state.pieces.find(piece => piece.id === movingId);
          const target = state.pieces.find(piece => piece.id === targetId);
          if (!moving || !target || movingId === targetId) return fail('请先选择两个不同的模型。');
          const linked = connectedPieceIds(movingId, state.connections);
          if (linked.has(targetId)) return fail('这两个模型已经属于同一组。');
          const occupied = state.connections.some(c =>
            (c.aId === movingId && c.aFace === movingFace) || (c.bId === movingId && c.bFace === movingFace) ||
            (c.aId === targetId && c.aFace === targetFace) || (c.bId === targetId && c.bFace === targetFace));
          if (occupied) return fail('这个连接面已被占用，请选择其他平面。');
          const snap = faceSnap(moving, movingFace, target, targetFace);
          if (!snap) return fail('两个面的形状或尺寸不同，请调整尺寸或换一个面。');
          // Explicit placement moves the connected group rigidly in one undoable edit.
          const group = groupAtRoot(state.pieces.filter(piece => linked.has(piece.id)), moving, new Vector3(...snap.position), new Quaternion(...snap.quaternion));
          if (group.some(piece => piece.position.some(v => !Number.isFinite(v) || Math.abs(v) > 1000))) return fail('拼接后会超出坐标范围，请先把模型移近中心。');
          if (groupCollision(group, state.pieces.filter(piece => !linked.has(piece.id)))) return fail('这个连接位置会与其他模型重叠，请换一个连接面。');
          const moved = new Map(group.map(piece => [piece.id, piece]));
          set({
            pieces: state.pieces.map(piece => moved.get(piece.id) ?? piece),
            connections: [...state.connections, { id: objectId(), aId: movingId, bId: targetId, aFace: movingFace, bFace: targetFace }],
            selectedPiece: movingId,
            status: '已按连接面准确拼好，可以继续添加模型或展开整组。',
          });
          return true;
        },
        disconnectPiece: (id) => set((state) => ({ connections: state.connections.filter((connection) => connection.aId !== id && connection.bId !== id), status: '已拆开与该模型相连的磁吸面。' })),

        selectSomaPiece: (selectedSomaPiece) => set({ selectedSomaPiece }),
        moveSomaPiece: (id, delta) => {
          const state = get();
          if (!delta.every(Number.isFinite)) { set({ status: '移动坐标无效。' }); return false; }
          const piece = state.soma.pieces.find((item) => item.id === id);
          if (!piece) return false;
          const rounded = delta.map((value) => Math.round(value)) as SomaCell;
          if (rounded.every((value) => value === 0)) return true;
          const cells = translateSomaCells(piece.cells, rounded);
          const issue = somaPlacementIssue(state.soma.pieces, id, cells) || somaTranslationIssue(state.soma.pieces, id, rounded);
          if (issue) { set({ status: issue }); return false; }
          set({
            soma: { pieces: state.soma.pieces.map((item) => item.id === id ? { ...item, cells } : item), solutionIndex: null },
            selectedSomaPiece: id,
            status: `${id} 拼块已移动到整数网格。`,
          });
          return true;
        },
        rotateSomaPiece: (id, axis) => {
          const state = get();
          const piece = state.soma.pieces.find((item) => item.id === id);
          if (!piece) return false;
          const cells = rotateSomaCells(piece.cells, axis);
          const issue = somaPlacementIssue(state.soma.pieces, id, cells) || somaRotationIssue(state.soma.pieces, id, axis);
          if (issue) { set({ status: `${issue} 本次旋转已取消。` }); return false; }
          set({
            soma: { pieces: state.soma.pieces.map((item) => item.id === id ? { ...item, cells } : item), solutionIndex: null },
            selectedSomaPiece: id,
            status: `${id} 拼块已绕 ${axis.toUpperCase()} 轴旋转 90°。`,
          });
          return true;
        },
        resetSoma: () => set({ soma: createInitialSomaState(), selectedSomaPiece: 'V', status: '七块拼板已散开，可以重新挑战。' }),
        loadSomaSolution: (index) => {
          const solutionIndex = wrapSomaSolutionIndex(index);
          set({ soma: createSomaSolutionState(solutionIndex), selectedSomaPiece: null, status: `已拼成立方体：第 ${solutionIndex + 1} / ${SOMA_SOLUTION_COUNT} 种代表方案。` });
        },

        updateNet: (patch) => set((state) => {
          if (patch.tiles) {
            const tiles = patch.tiles.map(tile => normalizedTile(tile));
            if (tiles.some(tile => !tile)) return { status: '面片位置或尺寸无效，已保留原图。' };
            patch = { ...patch, tiles: tiles as NetTile[] };
          }
          const geometryChanged=(['target','sides','base','height','width','topBase','layoutVariant','cubeNetIndex','cubeNetRotation','freeBuild'] as const).some(key=>patch[key]!==undefined && patch[key]!==state.net[key]) || (patch.tiles!==undefined && patch.tiles!==state.net.tiles);
          const progress=patch.foldProgress ?? (geometryChanged?0:state.net.foldProgress);
          const target=patch.target??state.net.target;
          const truncated=target==='frustum'||target==='pyramidFrustum';
          const dimension=(value:number|undefined,fallback:number,min=.1)=>Number.isFinite(value)?Math.round(Math.min(30,Math.max(min,value!))*1000)/1000:fallback;
          const base=dimension(patch.base??state.net.base,2,truncated?.2:.1);
          return { net: {
          ...state.net, ...patch,
          photo: Object.prototype.hasOwnProperty.call(patch,'photo') ? patch.photo : geometryChanged ? undefined : state.net.photo,
          polyhedron: Object.prototype.hasOwnProperty.call(patch,'polyhedron') ? patch.polyhedron : geometryChanged ? undefined : state.net.polyhedron,
          sides: clampInt(patch.sides ?? state.net.sides, 3, 12),
          base,
          height: dimension(patch.height??state.net.height,3),
          width: dimension(patch.width??state.net.width,3),
          topBase: Math.min(dimension(patch.topBase??state.net.topBase,Math.min(1,base/2)),truncated?Math.round((base-.1)*1000)/1000:30),
          layoutVariant:clampInt(patch.layoutVariant??state.net.layoutVariant??0,0,2),
          cubeNetIndex: clampInt(patch.cubeNetIndex ?? state.net.cubeNetIndex, 0, 10),
          cubeNetRotation: clampInt(patch.cubeNetRotation ?? state.net.cubeNetRotation ?? 0, 0, 3),
          foldProgress: Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0,
        } }; }),
        setNetTarget: (target) => {get().updateNet({target,freeBuild:false,foldProgress:1,layoutVariant:0,photo:undefined,polyhedron:undefined});set({status:'已更换展开图目标。'});},
        addNetTile: (sides) => {
          const state = get(); if (state.net.tiles.length >= 300) { set({ status: '已达到 300 个面片的上限。' }); return; }
          const tile: NetTile = { id: objectId(), sides: clampInt(sides, 3, 12), side: 64, x: 180 + (state.net.tiles.length % 5) * 76, y: 180 + (Math.floor(state.net.tiles.length / 5) % 5) * 76, rotation: sides === 4 ? -Math.PI / 4 : -Math.PI / 2, color: nextNetFaceColor(state.net.tiles.map(tile=>tile.color)) };
          set({ net: { ...state.net, photo:undefined, polyhedron:undefined, freeBuild: true, foldProgress:0, tiles: [...state.net.tiles, tile] }, selectedNetTile: tile.id, status: '已添加展开图面片。' });
        },
        updateNetTile: (id, patch, shouldSnap = false) => set((state) => {
          const current = state.net.tiles.find((tile) => tile.id === id); if (!current) return state;
          let next = normalizedTile({ ...current, ...patch, id: current.id });
          if (!next) return { status: '面片位置或尺寸无效，已保留原图。' };
          if (shouldSnap) next = normalizedTile(snapTile(next, state.net.tiles.filter((tile) => tile.id !== id)));
          if (!next) return { status: '吸附位置超出范围，已保留原图。' };
          const updated = next;
          return { net: { ...state.net, photo:undefined, polyhedron:undefined, foldProgress:0, tiles: state.net.tiles.map((tile) => tile.id === id ? updated : tile) }, status: shouldSnap ? '面片已尝试边对边吸附。' : state.status };
        }),
        removeNetTile: (id) => set((state) => ({ net: { ...state.net, photo:undefined, polyhedron:undefined, foldProgress:0, tiles: state.net.tiles.filter((tile) => tile.id !== id) }, selectedNetTile: null, status: '已删除展开图面片。' })),
        clearNetTiles: () => set((state) => ({ net: { ...state.net, photo:undefined, polyhedron:undefined, foldProgress:0, tiles: [] }, selectedNetTile: null, status: '已清空自由展开图。' })),
        loadNetFaceKit: () => set((state) => ({ net: { ...state.net, photo:undefined, polyhedron:undefined, freeBuild: true, foldProgress:0, tiles: netFaceKit(state.net.target, state.net.sides, state.net.base, state.net.height) }, selectedNetTile: null, status: '已载入尺寸匹配的目标面片组。' })),
        selectNetTile: (selectedNetTile) => set({ selectedNetTile }),

        updateTilingSettings: (patch) => set((state) => ({ tiling: { ...state.tiling, ...patch, selectedSides: clampInt(patch.selectedSides ?? state.tiling.selectedSides, 3, 12), selectedSide: clampInt(patch.selectedSide ?? state.tiling.selectedSide, 1, 10) } })),
        addTilingTile: () => {
          const state = get(); if (state.tiling.tiles.length >= 300) { set({ status: '已达到 300 个面片的上限。' }); return; }
          const tile: PolygonTile = { id: objectId(), sides: state.tiling.selectedSides, side: 28 + state.tiling.selectedSide * 7, x: 350 + (state.tiling.tiles.length % 4) * 28, y: 250 + (state.tiling.tiles.length % 3) * 34, rotation: -Math.PI / 2, color: FACE_COLORS[state.tiling.tiles.length % FACE_COLORS.length] };
          set({ tiling: { ...state.tiling, tiles: [...state.tiling.tiles, tile] }, selectedTilingTile: tile.id, status: `已添加正${tile.sides}边形。` });
        },
        updateTilingTile: (id, patch, shouldSnap = false) => set((state) => {
          const current = state.tiling.tiles.find((tile) => tile.id === id); if (!current) return state;
          let next = normalizedTile({ ...current, ...patch, id: current.id });
          if (!next) return { status: '多边形位置或尺寸无效，已保留原图。' };
          if (shouldSnap) next = normalizedTile(snapTile(next, state.tiling.tiles.filter((tile) => tile.id !== id)));
          if (!next) return { status: '吸附位置超出范围，已保留原图。' };
          const updated = next;
          return { tiling: { ...state.tiling, tiles: state.tiling.tiles.map((tile) => tile.id === id ? updated : tile) }, status: shouldSnap ? '多边形已尝试等长边吸附。' : state.status };
        }),
        removeTilingTile: (id) => set((state) => ({ tiling: { ...state.tiling, tiles: state.tiling.tiles.filter((tile) => tile.id !== id) }, selectedTilingTile: null, status: '已删除多边形。' })),
        duplicateTilingTile: (id) => {
          if (get().tiling.tiles.length >= 300) { set({ status: '已达到 300 个面片的上限。' }); return; }
          const tile = get().tiling.tiles.find((item) => item.id === id); if (!tile) return;
          const copy = { ...tile, id: objectId(), x: tile.x + (tile.x > 770 ? -24 : 24), y: tile.y + (tile.y > 570 ? -24 : 24) };
          set((state) => ({ tiling: { ...state.tiling, tiles: [...state.tiling.tiles, copy] }, selectedTilingTile: copy.id, status: '已复制多边形。' }));
        },
        clearTiling: () => set((state) => ({ tiling: { ...state.tiling, tiles: [] }, selectedTilingTile: null, status: '已清空密铺画布。' })),
        loadTilingTemplate: (sides) => set((state) => ({ tiling: { ...state.tiling, selectedSides: sides, tiles: createTilingTemplate(sides) }, selectedTilingTile: null, status: `已载入正${sides}边形密铺示例。` })),
        selectTilingTile: (selectedTilingTile) => set({ selectedTilingTile }),

        replaceDocument: (document) => {
          const repaired = repairSavedConnections(document);
          set({ ...repaired.document, netSource:repaired.document.netSource??null, selectedCube: null, addTarget: null, selectedPiece:repaired.document.selectedPiece??null, selectedSomaPiece: null, selectedNetTile: null, selectedTilingTile: null, status: repaired.removed ? `项目已导入；${repaired.removed} 处旧磁吸关系未对齐，已拆开，模型已保留。` : '项目已导入。' });
        },
      }),
      {
        name: 'geometry-lab-workspace-v1', version: 1,
        skipHydration: true,
        storage: createJSONStorage(() => safeStorage),
        partialize: (state) => ({ schemaVersion: state.schemaVersion, activeTool: state.activeTool, netSource:state.netSource, selectedPiece:state.selectedPiece, cubes: state.cubes, pieces: state.pieces, connections: state.connections, soma: state.soma, net: state.net, tiling: state.tiling }),
        merge: (persisted, current) => {
          if (persisted == null) return { ...current, storageReady: !storageFailed };
          try {
            const repaired = repairSavedConnections(validateImportedDocument(persisted));
            return { ...current, ...repaired.document, netSource:repaired.document.netSource??null, selectedPiece:repaired.document.selectedPiece??null, storageReady: !storageFailed, ...(repaired.removed ? { status: `${repaired.removed} 处旧磁吸关系未对齐，已拆开，模型已保留。` } : {}) };
          }
          catch { reportStorageFailure(); return { ...current, storageReady: false, status: '浏览器中的旧项目无法读取，已安全载入新工作台。' }; }
        },
        onRehydrateStorage: (initialState) => (state, error) => {
          if (error || storageFailed) { reportStorageFailure(); initialState.markStorageUnavailable(); return; }
          state?.markStorageReady();
        },
      },
    ),
    {
      limit: 50,
      partialize: (state): DocumentSlice => ({ cubes: state.cubes, pieces: state.pieces, connections: state.connections, soma: state.soma, net: state.net, tiling: state.tiling }),
      equality: (past, current) => (Object.keys(past) as (keyof DocumentSlice)[]).every((key) => past[key] === current[key] || JSON.stringify(past[key]) === JSON.stringify(current[key])),
    },
  ),
);

export const useTemporalStore = <T,>(selector: (state: TemporalState<DocumentSlice>) => T) => useStore(useLabStore.temporal, selector);

export async function hydrateWorkspace() {
  const history = useLabStore.temporal.getState();
  history.pause();
  try { await useLabStore.persist.rehydrate(); }
  finally { history.clear(); history.resume(); useLabStore.setState({hydrationComplete:true}); }
}

export function currentDocument(): WorkspaceDocument {
  const state = useLabStore.getState();
  return { schemaVersion: 1, activeTool: state.activeTool, netSource:state.netSource, selectedPiece:state.selectedPiece, cubes: state.cubes, pieces: state.pieces, connections: state.connections, soma: state.soma, net: state.net, tiling: state.tiling };
}

function historyDocument(): DocumentSlice {
  const { cubes, pieces, connections, soma, net, tiling } = useLabStore.getState();
  return { cubes, pieces, connections, soma, net, tiling };
}

/** One synchronous gesture can change both pose and links; undo it as one edit. */
export function runDocumentTransaction(edit: () => void) {
  const history = useLabStore.temporal.getState();
  if (!history.isTracking) { edit(); return; }
  const before = historyDocument();
  const pastStates = history.pastStates;
  history.pause();
  try { edit(); }
  finally {
    history.resume();
    if (JSON.stringify(before) !== JSON.stringify(historyDocument())) {
      useLabStore.temporal.setState({ pastStates: [...pastStates, before].slice(-50), futureStates: [] });
    }
  }
}

function historyTool(snapshot: Partial<DocumentSlice> | undefined): Tool | null {
  if (!snapshot) return null;
  const current = useLabStore.getState();
  if (snapshot.cubes && JSON.stringify(snapshot.cubes) !== JSON.stringify(current.cubes)) return 'cubes';
  if ((snapshot.pieces && JSON.stringify(snapshot.pieces) !== JSON.stringify(current.pieces)) || (snapshot.connections && JSON.stringify(snapshot.connections) !== JSON.stringify(current.connections))) return 'solids';
  if (snapshot.soma && JSON.stringify(snapshot.soma) !== JSON.stringify(current.soma)) return 'soma';
  if (snapshot.net && JSON.stringify(snapshot.net) !== JSON.stringify(current.net)) return 'nets';
  if (snapshot.tiling && JSON.stringify(snapshot.tiling) !== JSON.stringify(current.tiling)) return 'tiling';
  return null;
}

export function travelHistory(direction: 'undo' | 'redo') {
  const temporal = useLabStore.temporal.getState();
  const states = direction === 'undo' ? temporal.pastStates : temporal.futureStates;
  if (!states.length) return;
  const target = historyTool(states.at(-1));
  if (target) useLabStore.getState().setTool(target);
  if (direction === 'undo') temporal.undo(); else temporal.redo();
  const state = useLabStore.getState();
  useLabStore.setState({
    selectedCube: state.cubes.some(cube => cubeKey(cube) === state.selectedCube) ? state.selectedCube : null,
    addTarget: null,
    selectedPiece: state.pieces.some(piece => piece.id === state.selectedPiece) ? state.selectedPiece : null,
    selectedSomaPiece: state.soma.pieces.some(piece => piece.id === state.selectedSomaPiece) ? state.selectedSomaPiece : null,
    selectedNetTile: state.net.tiles.some(tile => tile.id === state.selectedNetTile) ? state.selectedNetTile : null,
    selectedTilingTile: state.tiling.tiles.some(tile => tile.id === state.selectedTilingTile) ? state.selectedTilingTile : null,
    status: direction === 'undo' ? '已撤销上一次编辑。' : '已重做上一次编辑。',
  });
}
