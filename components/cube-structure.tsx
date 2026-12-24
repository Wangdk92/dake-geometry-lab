'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { BoxGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Raycaster, type Intersection } from 'three';
import { cubeYLevels, layerOffset, layerColor } from '@/lib/cube-layers';
import { cubeKey, type CubeCell, type Vec3 } from '@/lib/geometry';
import { CUBE_SIZE, CUBE_DRAW_ORDER, cubeEdgeTemplate, cubeLineGeometry, cubeMaterials } from '@/lib/cube-rendering';
import { BUILD_CHANGE_MS, LAYER_CHANGE_MS, MATERIAL_CHANGE_MS, easeObservation } from '@/lib/learning-motion';
import { translationSweepsCube } from '@/lib/soma-motion';

export type CubeRotation = { axis: 'x' | 'y' | 'z'; revision: number };
const CAPACITY = 2000; // 1000 live cubes plus the preceding removal transition.
const ignoreRaycast = () => null;
type Row = { color: Color; fromColor: Color; toColor: Color; emphasis: number; fromEmphasis: number; toEmphasis: number; cube: CubeCell; position: Vector3; from: Vector3; to: Vector3; fade: number; fromFade: number; toFade: number; offset: number; fromOffset: number; toOffset: number; scale: number; fromScale: number; toScale: number; removed: boolean };

export function CubeStructure({ cubes, layer, transparent, hiddenEdges=true, rotation, onSelect, onMovingChange }: { cubes: CubeCell[]; layer: number | null; transparent: boolean; hiddenEdges?:boolean; rotation: CubeRotation | null; onMovingChange: (moving: boolean) => void; onSelect: (key: string | null, target?: Vec3 | null) => void }) {
  const levels = useMemo(()=>cubeYLevels(cubes),[cubes]);
  const invalidate = useThree((state) => state.invalidate);
  const fill = useRef<InstancedMesh>(null!);
  const depth = useRef<InstancedMesh>(null!);
  const group = useRef<Group>(null!);
  const rows = useRef<Row[]>([]);
  const initialized = useRef(false);
  const reduced = useRef(false);
  const dirty = useRef(true);
  const moving = useRef(false);
  const previous = useRef({ cubes, layer, rotation });
  const transition = useRef({ start: 0, duration: BUILD_CHANGE_MS, quaternion: new Quaternion() });
  const glass = useRef({ amount: transparent ? 1 : 0, from: transparent ? 1 : 0, to: transparent ? 1 : 0, start: 0 });
  const assets = useMemo(() => {
    const geometry = new BoxGeometry(CUBE_SIZE,CUBE_SIZE,CUBE_SIZE);
    geometry.setAttribute('cubeFade',new InstancedBufferAttribute(new Float32Array(CAPACITY),1));
    const template = cubeEdgeTemplate();
    return { geometry, template, lines: cubeLineGeometry(CAPACITY,template), materials: cubeMaterials(), matrix: new Matrix4(), scale: new Vector3(), position: new Vector3(), identity: new Quaternion() };
  }, []);
  useEffect(() => () => { assets.geometry.dispose(); assets.lines.dispose(); Object.values(assets.materials).forEach(material=>material.dispose()); }, [assets]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reduced.current = query.matches; dirty.current = true; invalidate(); };
    sync(); query.addEventListener('change',sync); return () => query.removeEventListener('change',sync);
  }, [invalidate]);
  useLayoutEffect(() => {
    const first = !initialized.current;
    const rotated = rotation !== null && rotation.revision !== previous.current.rotation?.revision;
    const rotationStep = rotated ? new Quaternion().setFromAxisAngle(new Vector3(rotation.axis==='x'?1:0,rotation.axis==='y'?1:0,rotation.axis==='z'?1:0),Math.PI/2) : new Quaternion();
    const oldRows = rows.current;
    const liveRows = oldRows.filter(row => !row.removed);
    const byKey = new Map(oldRows.map(row=>[cubeKey(row.cube),row]));
    const newKeys = new Set(cubes.map(cubeKey));
    const departing = liveRows.filter(row => !newKeys.has(cubeKey(row.cube)));
    const arriving = cubes.filter(cube => !byKey.has(cubeKey(cube)));
    // Preserve a single safe manual translation. Imports, template switches and
    // replacements fade cells in/out instead of matching arbitrary array indices.
    const movedRow = departing.length === 1 && arriving.length === 1 && cubes.length === liveRows.length && !liveRows.some(row => row !== departing[0] && translationSweepsCube(
      [departing[0].cube.x, departing[0].cube.y, departing[0].cube.z],
      [arriving[0].x-departing[0].cube.x, arriving[0].y-departing[0].cube.y, arriving[0].z-departing[0].cube.z],
      [row.cube.x,row.cube.y,row.cube.z],
    )) ? departing[0] : undefined;
    const used = new Set<Row>();
    const next = cubes.map((cube,index): Row => {
      const old = rotated ? liveRows[index] : byKey.get(cubeKey(cube)) ?? (cube === arriving[0] ? movedRow : undefined);
      if (old) used.add(old);
      const to = new Vector3(cube.x,cube.y,cube.z);
      const toFade = 1;
      const toOffset = layerOffset(cube.y,levels,layer!==null);
      const toColor = new Color(layerColor(cube,levels,layer));
      const toEmphasis = layer===null || cube.y===layer ? 1 : .45;
      const row = old ?? { color: toColor.clone(), fromColor: toColor.clone(), toColor, emphasis: toEmphasis, fromEmphasis: toEmphasis, toEmphasis, cube, position: to.clone(), from: to.clone(), to, fade: toFade, fromFade: toFade, toFade, offset: toOffset, fromOffset: toOffset, toOffset, scale: first || rotated ? 1 : 0, fromScale: 0, toScale: 1, removed: false };
      row.cube = cube; row.removed = false;
      row.fromColor = row.color.clone(); row.toColor = toColor;
      row.fromEmphasis = row.emphasis; row.toEmphasis = toEmphasis;
      row.from = row.position.clone();
      if (rotated) row.from.add(new Vector3(0,row.offset,0)).applyQuaternion(rotationStep);
      row.to = to;
      row.fromFade = row.fade; row.toFade = toFade;
      row.fromOffset = rotated ? 0 : row.offset; row.toOffset = toOffset;
      row.fromScale = row.scale; row.toScale = 1;
      return row;
    });
    for (const row of oldRows) if (!used.has(row) && !rotated && next.length<CAPACITY) {
      row.removed = true; row.from = row.position.clone(); row.to = row.position.clone();
      row.fromColor = row.color.clone(); row.toColor = row.color.clone();
      row.fromEmphasis = row.emphasis; row.toEmphasis = row.emphasis;
      row.fromFade = row.fade; row.toFade = 0; row.fromOffset = row.offset; row.toOffset = row.offset;
      row.fromScale = row.scale; row.toScale = 0; next.push(row);
    }
    if (rotated && group.current) {
      group.current.quaternion.multiply(rotationStep.clone().invert());
    }
    rows.current = next;
    transition.current = { start: first ? -Infinity : performance.now(), duration: layer !== previous.current.layer ? LAYER_CHANGE_MS : BUILD_CHANGE_MS, quaternion: group.current?.quaternion.clone() ?? new Quaternion() };
    previous.current = { cubes, layer, rotation }; initialized.current = true; dirty.current = true; moving.current = !first; onMovingChange(!first); invalidate();
  }, [cubes,layer,levels,rotation,invalidate,onMovingChange]);
  useLayoutEffect(() => {
    glass.current = { amount: glass.current.amount, from: glass.current.amount, to: transparent ? 1 : 0, start: performance.now() };
    dirty.current = true; invalidate();
  }, [transparent,hiddenEdges,invalidate]);
  useFrame(() => {
    if (!dirty.current || !fill.current || !depth.current) return;
    const now = performance.now();
    const progress = reduced.current ? 1 : Math.min(1,(now-transition.current.start)/transition.current.duration);
    const t = easeObservation(progress);
    const glassProgress = reduced.current ? 1 : Math.min(1,(now-glass.current.start)/MATERIAL_CHANGE_MS);
    glass.current.amount = glass.current.from+(glass.current.to-glass.current.from)*easeObservation(glassProgress);
    assets.materials.fill.opacity = 1-.82*glass.current.amount;
    assets.materials.hidden.opacity = hiddenEdges ? .23+.35*glass.current.amount : 0;
    group.current.quaternion.slerpQuaternions(transition.current.quaternion,assets.identity,t);
    const fade = assets.geometry.getAttribute('cubeFade');
    const vertices = assets.lines.getAttribute('position');
    const edgeFade = assets.lines.getAttribute('cubeFade');
    for (let index=0;index<rows.current.length;index++) {
      const row = rows.current[index];
      row.position.copy(row.from).lerp(row.to,t);
      row.fade = row.fromFade+(row.toFade-row.fromFade)*t;
      row.offset = row.fromOffset+(row.toOffset-row.fromOffset)*t;
      row.scale = row.fromScale+(row.toScale-row.fromScale)*t;
      row.color.copy(row.fromColor).lerp(row.toColor,t);
      row.emphasis = row.fromEmphasis+(row.toEmphasis-row.fromEmphasis)*t;
      const opacity = row.scale < .015 ? 0 : row.fade;
      assets.position.copy(row.position); assets.position.y += row.offset;
      assets.matrix.compose(assets.position,assets.identity,assets.scale.setScalar(Math.max(.0001,row.scale)));
      fill.current.setMatrixAt(index,assets.matrix); depth.current.setMatrixAt(index,assets.matrix);
      fill.current.setColorAt(index,row.color);
      fade.setX(index,opacity);
      for (let v=0;v<assets.template.length/3;v++) {
        const offset = index*assets.template.length/3+v;
        vertices.setXYZ(offset,assets.position.x+assets.template[v*3]*row.scale,assets.position.y+assets.template[v*3+1]*row.scale,assets.position.z+assets.template[v*3+2]*row.scale);
        edgeFade.setX(offset,opacity*row.emphasis);
      }
    }
    fill.current.count = depth.current.count = rows.current.length;
    fill.current.instanceMatrix.needsUpdate = depth.current.instanceMatrix.needsUpdate = true;
    if (fill.current.instanceColor) fill.current.instanceColor.needsUpdate = true;
    fade.needsUpdate = vertices.needsUpdate = edgeFade.needsUpdate = true;
    assets.lines.setDrawRange(0,rows.current.length*assets.template.length/3);
    fill.current.computeBoundingSphere();
    if (moving.current && progress === 1) onMovingChange(false);
    moving.current = progress<1;
    dirty.current = progress<1 || glassProgress<1;
    if (dirty.current) invalidate();
  });
  const pickVisible = function(this: InstancedMesh, raycaster: Raycaster, intersections: Intersection[]) {
    if (moving.current) return;
    const hits: Intersection[] = [];
    InstancedMesh.prototype.raycast.call(this,raycaster,hits);
    intersections.push(...hits.filter(hit => { const row = rows.current[hit.instanceId ?? -1]; return row && !row.removed && row.fade > .1 && (layer===null || row.cube.y===layer); }));
  };
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta >= 5) return;
    event.stopPropagation();
    if (moving.current || event.instanceId === undefined) return;
    const row = rows.current[event.instanceId];
    if (!row || row.removed || row.fade<.1 || (layer!==null && row.cube.y!==layer)) return;
    const cube = row.cube, normal = event.face?.normal ?? new Vector3(0,1,0);
    onSelect(cubeKey(cube),[cube.x+Math.round(normal.x),cube.y+Math.round(normal.y),cube.z+Math.round(normal.z)]);
  };
  return <group ref={group}>
    <instancedMesh ref={depth} args={[assets.geometry,assets.materials.depth,CAPACITY]} renderOrder={CUBE_DRAW_ORDER.depth} raycast={ignoreRaycast} frustumCulled={false} />
    <instancedMesh ref={fill} args={[assets.geometry,assets.materials.fill,CAPACITY]} renderOrder={CUBE_DRAW_ORDER.fill} onClick={select} raycast={pickVisible} frustumCulled={false} />
    <lineSegments geometry={assets.lines} material={assets.materials.hidden} renderOrder={CUBE_DRAW_ORDER.hidden} raycast={ignoreRaycast} frustumCulled={false} />
    <lineSegments geometry={assets.lines} material={assets.materials.visible} renderOrder={CUBE_DRAW_ORDER.visible} raycast={ignoreRaycast} frustumCulled={false} />
  </group>;
}
