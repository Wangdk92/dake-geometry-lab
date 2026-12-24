'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { DragControls, Edges, Grid, Html, Line, TransformControls } from '@react-three/drei';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, GreaterDepth, LessEqualDepth, Group, InstancedMesh, Matrix4, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three';

import { isRoundSolid, isTruncatedSolid, cubeKey, isCurvedNet, netTargetLabel, curvedNetPoint, layoutForTarget, solidLabel, type CubeCell, type FaceConnection, type CurvedNetTarget, type NetDimensions, type NetTarget, type NetTile, type PieceInstance, type QuaternionTuple, type Vec2, type Vec3 } from '@/lib/geometry';
import { runDocumentTransaction } from '@/lib/store';
import { readThemeColor } from '@/lib/utils';
import { NET_EDGE_COLOR, NET_WARNING_COLOR } from '@/lib/net-appearance';
import { GeometryLabels } from '@/components/floating-labels';
import { NO_NET_LABELS, polygonMarkers, curvedMarkers, type NetLabelOptions, type NetLabelMap } from '@/lib/net-labels';
import { cubeFoldPoses, type CubeFoldPanel } from '@/lib/cube-folding';
import { buildPolyhedronFold, curvedLidPose, curvedModelBounds, curvedDisplayFrame, foldingDisplayFrame, type PolyhedronTarget } from '@/lib/net-folding';
import { cubeYLevels, displayedCubePosition, layerOffset, logicalCubePosition } from '@/lib/cube-layers';
import { CubeStructure, type CubeRotation } from '@/components/cube-structure';
import { CameraRig } from '@/components/camera-controls';
import { boundsForCells, boundsForSolids, DEFAULT_VIEW, type ViewState } from '@/lib/camera-views';

import { connectorsFor, componentIds, localPose, groupAtRoot, groupCollision, groupTranslationBlocked, findGroupSnap, type GroupSnap } from '@/lib/solid-geometry';

type CanvasCapture = (canvas: HTMLCanvasElement | null) => void;

function Ground() {
  const grid = useRef<any>(null);
  const [cellColor, sectionColor] = useMemo(() => [readThemeColor('--rule'), readThemeColor('--rule-strong')], []);
  useLayoutEffect(() => { if (grid.current?.material) grid.current.material.depthWrite = false; }, []);
  return (
    <>
      <Grid ref={grid} args={[60, 60]} position={[0, -0.51, 0]} cellSize={1} cellThickness={0.5} cellColor={cellColor} sectionSize={5} sectionThickness={0.9} sectionColor={sectionColor} fadeDistance={35} fadeStrength={1.2} infiniteGrid />
      <ambientLight intensity={0.65} />
      <directionalLight position={[-5, 9, 6]} intensity={2} />
      <directionalLight position={[7, 2, -6]} intensity={0.25} color="#dceaff" />
    </>
  );
}

interface CubeSceneProps {
  cubes: CubeCell[];
  selectedKey: string | null;
  addTarget: Vec3 | null;
  view: ViewState;
  transparent: boolean;
  hiddenEdges?: boolean;
  layer: number | null;
  rotation: CubeRotation | null;
  onSelect: (key: string | null, target?: Vec3 | null) => void;
  onAdd: (target: Vec3) => void;
  onMove: (fromKey: string, target: Vec3) => boolean;
  onBusyChange?: (busy: boolean) => void;
  onCapture?: CanvasCapture;
}

function CubeHandle({ cube, fromKey, offset, onMove, onBusyChange }: { cube: CubeCell; fromKey: string; offset: number; onMove: CubeSceneProps['onMove']; onBusyChange?: CubeSceneProps['onBusyChange'] }) {
  const handleRef = useRef<Group>(null!);
  const dragging = useRef(false);
  useEffect(() => () => { if (dragging.current) onBusyChange?.(false); }, [onBusyChange]);
  return (
    <>
      <group ref={handleRef} position={[cube.x, cube.y+offset, cube.z]}>
        <mesh>
          <boxGeometry args={[1.05, 1.05, 1.05]} />
          <meshBasicMaterial color="#1d4ed8" transparent opacity={0.1} depthWrite={false} />
          <Edges color="#1d4ed8" linewidth={2} depthWrite={false} renderOrder={60} />
        </mesh>
      </group>
      <TransformControls object={handleRef} mode="translate" translationSnap={1} size={0.78} onMouseDown={() => { dragging.current = true; onBusyChange?.(true); }} onMouseUp={() => {
        dragging.current = false;
        onBusyChange?.(false);
        const p = handleRef.current?.position; if (!p) return;
        const target = logicalCubePosition([p.x,p.y,p.z],offset);
        if (!onMove(fromKey, target)) handleRef.current?.position.set(cube.x,cube.y+offset,cube.z);
      }} />
    </>
  );
}

export function CubeScene(props: CubeSceneProps) {
  const brandColor = useMemo(() => readThemeColor('--brand'), []);
  const [moving, setMoving] = useState(false);
  const geometryBusy = useRef(false), dragBusy = useRef(false);
  const onMovingChange = useCallback((value: boolean) => { geometryBusy.current = value; setMoving(value); props.onBusyChange?.(value || dragBusy.current); }, [props.onBusyChange]);
  const onDragChange = useCallback((value: boolean) => { dragBusy.current = value; props.onBusyChange?.(value || geometryBusy.current); }, [props.onBusyChange]);
  useEffect(() => () => props.onBusyChange?.(false), [props.onBusyChange]);
  const levels = useMemo(()=>cubeYLevels(props.cubes),[props.cubes]);
  const expanded = props.layer !== null;
  const displayPositions = useMemo(()=>props.cubes.map(cube=>displayedCubePosition(cube,levels,expanded)),[props.cubes,levels,expanded]);
  const previewLevels = props.addTarget ? [...new Set([...levels,props.addTarget[1]])].sort((a,b)=>a-b) : levels;
  const previewPosition: Vec3 | null = props.addTarget ? [props.addTarget[0],props.addTarget[1]+layerOffset(props.addTarget[1],previewLevels,expanded),props.addTarget[2]] : null;
  const selected = props.cubes.find((cube) => cubeKey(cube) === props.selectedKey && (props.layer === null || cube.y === props.layer));
  const addOccupied = props.addTarget ? props.cubes.some((cube) => cubeKey(cube) === props.addTarget!.join(',')) : false;
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl, scene }) => { scene.background = new Color(readThemeColor('--paper-0')); props.onCapture?.(gl.domElement); }}
      onPointerMissed={() => props.onSelect(null, null)}
      aria-label="单位方块三维画布"
    >
      <CameraRig view={props.view} bounds={boundsForCells(displayPositions)} autoFitKey={`${expanded}:${levels.join(",")}`} />
      <Ground />
      <CubeStructure cubes={props.cubes} transparent={props.transparent} hiddenEdges={props.hiddenEdges} layer={props.layer} rotation={props.rotation} onSelect={props.onSelect} onMovingChange={onMovingChange} />
      {!moving && selected && props.selectedKey && <CubeHandle cube={selected} fromKey={props.selectedKey} offset={layerOffset(selected.y,levels,expanded)} onMove={props.onMove} onBusyChange={onDragChange} />}
      {!moving && props.addTarget && previewPosition && !addOccupied && (
        <group position={previewPosition}>
          <mesh>
            <boxGeometry args={[0.96, 0.96, 0.96]} />
            <meshStandardMaterial color={brandColor} transparent opacity={0.2} depthWrite={false} />
            <Edges color={brandColor} depthWrite={false} renderOrder={60} />
          </mesh>
          <Html center zIndexRange={[20, 0]}>
            <button type="button" aria-label={`在 ${props.addTarget.join(',')} 添加方块`} onClick={(event) => { event.stopPropagation(); props.onAdd(props.addTarget!); }} className="grid size-10 place-items-center rounded-lg border-2 border-card bg-primary text-title-m leading-none text-primary-foreground hover:bg-[var(--action-deep)]">+</button>
          </Html>
        </group>
      )}
    </Canvas>
  );
}

function PieceMesh({ piece, selected = false, opacity = 1, onPointerDown, onClick }: { piece: PieceInstance; selected?: boolean; opacity?: number; onPointerDown?: (event: ThreeEvent<PointerEvent>) => void; onClick?: (event: ThreeEvent<MouseEvent>) => void }) {
  const radial = isRoundSolid(piece.kind) ? 64 : piece.sides;
  const radius = isRoundSolid(piece.kind) ? piece.base : piece.base / (2 * Math.sin(Math.PI / piece.sides));
  const top = piece.kind === 'pyramid' || piece.kind === 'cone' ? 0 : isTruncatedSolid(piece.kind)?radius*(piece.topBase??piece.base/2)/piece.base:radius;
  return (
    <mesh onPointerDown={onPointerDown} onClick={onClick} castShadow receiveShadow>
      {piece.kind==='cuboid'?<boxGeometry args={[piece.base,piece.height,piece.width??piece.base]}/>:<cylinderGeometry args={[top, radius, piece.height, radial, 1, false, Math.PI / 2]} />}
      <meshStandardMaterial color={piece.color} roughness={0.66} metalness={0.02} transparent={opacity < 1} opacity={opacity} flatShading={!isRoundSolid(piece.kind)} />
      {opacity===1&&<Edges color="#475569" threshold={12} lineWidth={1.4} dashed dashSize={.14} gapSize={.09} transparent opacity={.4} depthFunc={GreaterDepth} depthWrite={false} renderOrder={30}/>}
      <Edges color={selected ? '#1d4ed8' : '#243247'} threshold={12} lineWidth={selected ? 3.5 : 2.2} transparent depthWrite={false} renderOrder={40}/>
    </mesh>
  );
}

interface SolidSceneProps {
  pieces: PieceInstance[];
  connections: FaceConnection[];
  selectedId: string | null;
  view: ViewState;
  dragEnabled?: boolean;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<PieceInstance>, collisionChecked?: boolean) => void;
  onConnect: (aId: string, bId: string, aFace: string, bFace: string) => void;
  onStatus: (message: string) => void;
  onCapture?: CanvasCapture;
}

function DraggableGroup({ anchor, group, outside, connections, selectedId, dragEnabled = false, onSelect, onUpdate, onConnect, onStatus }: { anchor: PieceInstance; group: PieceInstance[]; outside: PieceInstance[]; connections: FaceConnection[]; selectedId: string | null } & Pick<SolidSceneProps, 'onSelect' | 'onUpdate' | 'onConnect' | 'onStatus' | 'dragEnabled'>) {
  const cameraControls = useThree(s => s.controls);
  const groupRef = useRef<Group>(null);
  const [preview, setPreview] = useState<GroupSnap | null>(null);
  useEffect(() => {
    if (!dragEnabled) {
      setPreview(null);
      if (cameraControls && 'enabled' in cameraControls) cameraControls.enabled = true;
    }
  }, [dragEnabled, cameraControls]);
  const localPieces = useMemo(() => group.map((piece) => ({ piece, ...localPose(piece, anchor) })), [group, anchor]);
  const anchorMatrix = useMemo(() => new Matrix4().compose(new Vector3(...anchor.position), new Quaternion(...anchor.quaternion), new Vector3(1, 1, 1)), [anchor.position, anchor.quaternion]);
  const dragMatrix = useMemo(() => anchorMatrix.clone(), [anchorMatrix]);
  const acceptedMatrix = useRef(anchorMatrix.clone());
  const acceptedGroup = useRef(group);
  const blockedDuringDrag = useRef(false);
  useLayoutEffect(() => { acceptedMatrix.current.copy(anchorMatrix); acceptedGroup.current = group; }, [anchorMatrix, group]);
  const movedGroup = () => {
    const root = groupRef.current;
    if (!root) return group;
    const position = new Vector3(); const quaternion = new Quaternion(); const scale = new Vector3();
    root.matrix.decompose(position, quaternion, scale);
    return groupAtRoot(group, anchor, position, quaternion);
  };
  const updatePreview = () => {
    const moved = movedGroup(), root = groupRef.current;
    if (root && groupTranslationBlocked(acceptedGroup.current, moved, outside)) {
      // Check the entire swept path, not just pointer endpoints; never draw a
      // frame on the far side of an obstacle after a quick mouse/touch move.
      root.matrix.copy(acceptedMatrix.current); root.matrixWorldNeedsUpdate = true;
      blockedDuringDrag.current = true;
      return;
    }
    acceptedGroup.current = moved;
    if (root) acceptedMatrix.current.copy(root.matrix);
    setPreview(findGroupSnap(moved, outside, connections));
  };
  const resetRoot = () => {
    const root = groupRef.current; if (!root) return;
    root.matrix.copy(anchorMatrix); root.matrixWorldNeedsUpdate = true;
  };
  const commit = () => {
    const moved = movedGroup(); const snap = findGroupSnap(moved, outside, connections);
    if (snap) {
      if (snap.blocked) { resetRoot(); setPreview(null); onStatus('该吸附位置会穿模或超出坐标范围，已回退。'); return; }
      const nextAnchor = snap.pieces.find((piece) => piece.id === anchor.id)!;
      runDocumentTransaction(() => {
        onUpdate(anchor.id, { position: nextAnchor.position, quaternion: nextAnchor.quaternion }, true);
        onConnect(snap.movingId, snap.targetId, snap.movingFace, snap.targetFace);
      });
      onStatus('找到形状和尺寸兼容的平面，已完成磁吸。');
    } else if (groupCollision(moved, outside)) {
      resetRoot(); onStatus('图形重叠，已回到原位。');
    } else {
      const nextAnchor = moved.find((piece) => piece.id === anchor.id)!;
      onUpdate(anchor.id, { position: nextAnchor.position, quaternion: nextAnchor.quaternion }, true);
      onStatus(blockedDuringDrag.current ? '图形已停在碰撞前的位置。' : group.length > 1 ? '已移动整组图形。' : '已移动图形。');
    }
    setPreview(null);
  };
  const contents = localPieces.map(({ piece, position, quaternion }) => (
          <group key={piece.id} position={position} quaternion={quaternion}>
            <PieceMesh piece={piece} selected={piece.id === selectedId} onPointerDown={dragEnabled ? () => onSelect(piece.id) : undefined} onClick={event => { if (event.delta < 5) { event.stopPropagation(); onSelect(piece.id); } }} />
            {dragEnabled && selectedId && connectorsFor(piece).map((connector) => <mesh key={connector.id} position={connector.center.toArray()}><sphereGeometry args={[0.095, 12, 12]} /><meshBasicMaterial color="#2563eb" /></mesh>)}
          </group>
        ));
  return (
    <>
      {dragEnabled ? <DragControls ref={groupRef} matrix={dragMatrix} onDragStart={() => { setPreview(null); blockedDuringDrag.current = false; acceptedGroup.current = movedGroup(); if (groupRef.current) acceptedMatrix.current.copy(groupRef.current.matrix); }} onDrag={updatePreview} onDragEnd={commit} dragConfig={{ filterTaps: true, threshold: 3 }}>{contents}</DragControls>
        : <group ref={groupRef} matrix={anchorMatrix} matrixAutoUpdate={false}>{contents}</group>}
      {dragEnabled && preview?.pieces.map((piece) => (
        <group key={`preview-${piece.id}`} position={piece.position} quaternion={piece.quaternion}>
          <PieceMesh piece={{ ...piece, color: preview.blocked ? '#dc2626' : '#2563eb' }} opacity={0.22} />
        </group>
      ))}
    </>
  );
}

export function SolidScene(props: SolidSceneProps) {
  const groups: { key: string; anchor: PieceInstance; pieces: PieceInstance[]; outside: PieceInstance[]; selectedId: string | null }[] = [];
  const groupedIds = new Set<string>();
  for (const piece of props.pieces) {
    if (groupedIds.has(piece.id)) continue;
    const ids = componentIds(piece.id, props.connections);
    ids.forEach((id) => groupedIds.add(id));
    const pieces = props.pieces.filter((candidate) => ids.has(candidate.id));
    groups.push({
      key: [...ids].sort().join(':'),
      anchor: pieces[0],
      pieces,
      outside: props.pieces.filter((candidate) => !ids.has(candidate.id)),
      selectedId: props.selectedId && ids.has(props.selectedId) ? props.selectedId : null,
    });
  }
  return (
    <Canvas
      frameloop="demand" dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl, scene }) => { scene.background = new Color(readThemeColor('--paper-0')); props.onCapture?.(gl.domElement); }}
      onPointerMissed={() => props.onSelect(null)} aria-label="立体图形三维画布"
    >
      <CameraRig view={props.view} bounds={boundsForSolids(props.pieces)} />
      <Ground />
      {props.pieces.length > 0 && (

          <group>
            {groups.map((group) => <DraggableGroup key={group.key} anchor={group.anchor} group={group.pieces} outside={group.outside} connections={props.connections} selectedId={group.selectedId} dragEnabled={props.dragEnabled} onSelect={props.onSelect} onUpdate={props.onUpdate} onConnect={props.onConnect} onStatus={props.onStatus} />)}
          </group>
      )}
    </Canvas>
  );
}

function polygonGeometry(points: Vec2[]) {
  const shape = new Shape(); shape.moveTo(points[0][0], points[0][1]);
  points.slice(1).forEach(([x, y]) => shape.lineTo(x, y)); shape.closePath();
  return new ShapeGeometry(shape);
}

type FaceTracking = {selectedFaceId?:string|null;onSelectFace?:(id:string|null)=>void;labelOptions?:NetLabelOptions;faceLabels?:NetLabelMap;displayLabels?:NetLabelMap;transparent?:boolean;hiddenEdges?:boolean;feature?:import('@/lib/question-geometry').TrackedFeature|null};
type FoldFrame = ReturnType<typeof cubeFoldPoses>;
const NO_FACE_LABELS: NetLabelMap = {};

export function FaceOutline({points,selected=false,warning=false,hiddenEdges=true}:{points:Vec3[];selected?:boolean;warning?:boolean;hiddenEdges?:boolean}) {
  return <>
    {hiddenEdges&&<Line points={points} color={selected?'#172554':'#475569'} lineWidth={selected?2:1.4} dashed dashSize={.11} gapSize={.075} transparent opacity={selected?.8:.45} depthFunc={GreaterDepth} depthWrite={false} renderOrder={30} toneMapped={false} raycast={()=>{}} />}
    <Line points={points} color={NET_EDGE_COLOR} lineWidth={selected?5:2.3} transparent depthFunc={LessEqualDepth} depthWrite={false} renderOrder={40} toneMapped={false} raycast={()=>{}} />
    {(selected||warning) && <Line points={points} color="white" lineWidth={selected?2:4} transparent depthWrite={false} renderOrder={41} toneMapped={false} raycast={()=>{}} />}
    {warning && <Line points={points} color={NET_WARNING_COLOR} lineWidth={2.5} dashed dashSize={.09} gapSize={.05} transparent depthWrite={false} renderOrder={42} toneMapped={false} raycast={()=>{}} />}
  </>;
}

function FoldingPanel({ panel, pose, warning, selectedFaceId, onSelectFace,transparent=false,hiddenEdges=true }: { panel: CubeFoldPanel; pose: { position: Vector3; quaternion: Quaternion }; warning:boolean } & FaceTracking) {
  const geometry=useMemo(()=>polygonGeometry(panel.points),[panel.points]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  const outline=useMemo(()=>[...panel.points,panel.points[0]].map(([x,y]):Vec3=>[x,y,0]),[panel.points]);
  return <group position={pose.position} quaternion={pose.quaternion}>
    <mesh geometry={geometry} renderOrder={10} raycast={()=>{}}><meshBasicMaterial colorWrite={false} side={DoubleSide} transparent depthWrite polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1}/></mesh>
    <mesh geometry={geometry} renderOrder={20} onClick={event=>{if(event.delta<5){event.stopPropagation();onSelectFace?.(panel.id);}}}>
      <meshStandardMaterial color={panel.color} side={DoubleSide} roughness={1} metalness={0} transparent opacity={transparent?.28:1} depthWrite={false} />
    </mesh>
    <FaceOutline points={outline} selected={selectedFaceId===panel.id} warning={warning} hiddenEdges={hiddenEdges}/>
  </group>;
}

function PolyhedronFoldingPanels({target,sides,base,height,cubeNetIndex,cubeNetRotation,tiles,dimensions,...tracking}:{
  target:PolyhedronTarget;sides:number;base:number;height:number;cubeNetIndex:number;cubeNetRotation:number;tiles?:NetTile[];dimensions:NetDimensions;progress:number;
} & FaceTracking) {
  const panels=useMemo(()=>buildPolyhedronFold(target,sides,base,height,cubeNetIndex,cubeNetRotation,tiles,dimensions),[target,sides,base,height,cubeNetIndex,cubeNetRotation,tiles,dimensions]);
  return <FoldingPanels panels={panels} {...tracking}/>;
}
function FoldingPanels({panels,progress,foldFrame,selectedFaceId,onSelectFace,labelOptions=NO_NET_LABELS,faceLabels=NO_FACE_LABELS,displayLabels,transparent,hiddenEdges,feature}:{panels:CubeFoldPanel[];progress:number;foldFrame?:FoldFrame}&FaceTracking) {
  const featureColor = useMemo(() => readThemeColor('--ochre'), []);
  const {scale:fit,anchor}=useMemo(()=>foldingDisplayFrame(panels),[panels]);
  const {poses,collisions,openJoins}=useMemo(()=>foldFrame??cubeFoldPoses(panels,progress),[foldFrame,panels,progress]);
  const warnings=new Set([...collisions.flat(),...openJoins.flat()]);
  const visibleLabels=displayLabels??faceLabels;
  const markers=useMemo(()=>{
    if(!labelOptions.vertices&&!labelOptions.edges&&!labelOptions.faces)return [];
    return panels.flatMap((panel,i)=>{
      const labels=visibleLabels[panel.id];
      if(!labels)return [];
      const points=panel.points.map(([x,y])=>new Vector3(x,y,0).applyQuaternion(poses[i].quaternion).add(poses[i].position));
      return polygonMarkers(points,labels,labelOptions,panel.id);
    });
  },[panels,poses,visibleLabels,labelOptions]);
  return <group scale={fit}><group position={anchor}>
    {panels.map((panel,i)=><FoldingPanel key={panel.id} panel={panel} pose={poses[i]} warning={warnings.has(i)} selectedFaceId={selectedFaceId} onSelectFace={onSelectFace} transparent={transparent} hiddenEdges={hiddenEdges}/>)}
    {feature&&panels.flatMap((panel,i)=>panel.points.flatMap(([x,y],j)=>{
      if(faceLabels[panel.id]?.[feature.kind][j]!==feature.label)return [];
      const point=new Vector3(x,y,0).applyQuaternion(poses[i].quaternion).add(poses[i].position),next=panel.points[(j+1)%panel.points.length],end=new Vector3(next[0],next[1],0).applyQuaternion(poses[i].quaternion).add(poses[i].position);
      return feature.kind==='vertices'?<mesh key={`${panel.id}-${j}`} position={point} renderOrder={60}><sphereGeometry args={[.06,12,8]}/><meshBasicMaterial color={featureColor} depthTest={false}/></mesh>:<Line key={`${panel.id}-${j}`} points={[point,end]} color={featureColor} lineWidth={5} depthTest={false} renderOrder={60}/>;
    }))}
    <GeometryLabels markers={markers}/>
  </group></group>;
}

function curvedSurfaceGeometry(kind: CurvedNetTarget, radius: number, height: number, progress: number,topBase?:number) {
  const columns = 64; const rows = kind === 'cylinder' ? 12 : 20;
  const positions: number[] = []; const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) for (let column = 0; column <= columns; column += 1) {
    const point = curvedNetPoint(kind, radius, height, column / columns, row / rows, progress,topBase); positions.push(...point);
  }
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const a = row * (columns + 1) + column; const b = a + 1; const c = a + columns + 1; const d = c + 1; indices.push(a, c, b, b, c, d);
  }
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}

function CurvedFoldingPreview({ kind, radius, height, progress,dimensions,selectedFaceId,onSelectFace,labelOptions=NO_NET_LABELS,transparent=false,hiddenEdges=true }: { kind: CurvedNetTarget; radius: number; height: number; progress: number;dimensions:NetDimensions } & FaceTracking) {
  const geometry=useMemo(()=>curvedSurfaceGeometry(kind,radius,height,progress,dimensions.topBase),[kind,radius,height,progress,dimensions.topBase]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  const {scale:fit,anchor}=useMemo(()=>curvedDisplayFrame(kind,radius,height,dimensions),[kind,radius,height,dimensions]);
  const faces=layoutForTarget(kind,3,radius,height,0,0,dimensions).faces;
  const boundary:Vec3[]=kind==='cone'
    ? [curvedNetPoint(kind,radius,height,0,0,progress,dimensions.topBase),...Array.from({length:65},(_,i)=>curvedNetPoint(kind,radius,height,i/64,1,progress,dimensions.topBase)),curvedNetPoint(kind,radius,height,0,0,progress,dimensions.topBase)]
    : [...Array.from({length:65},(_,i)=>curvedNetPoint(kind,radius,height,i/64,0,progress,dimensions.topBase)),...Array.from({length:65},(_,i)=>curvedNetPoint(kind,radius,height,1-i/64,1,progress,dimensions.topBase)),curvedNetPoint(kind,radius,height,0,0,progress,dimensions.topBase)];
  const ring=Array.from({length:65},(_,i):Vec3=>[radius*Math.cos(i*Math.PI/32),radius*Math.sin(i*Math.PI/32),0]);
  return <group scale={fit}><group position={anchor}>
    <mesh geometry={geometry} renderOrder={10} raycast={()=>{}}><meshBasicMaterial colorWrite={false} side={DoubleSide} transparent depthWrite polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1}/></mesh>
    <mesh geometry={geometry} renderOrder={20} onClick={event=>{if(event.delta<5){event.stopPropagation();onSelectFace?.('side');}}}><meshStandardMaterial color={faces[0].color} side={DoubleSide} roughness={1} transparent opacity={transparent?.28:1} depthWrite={false}/></mesh>
    <FaceOutline points={boundary} selected={selectedFaceId==='side'} hiddenEdges={hiddenEdges}/>
    {(kind==='cone'?[false]:[true,false]).map(top=>{
      const pose=curvedLidPose(kind,radius,height,progress,top,dimensions);
      const diskRadius=top&&kind==='frustum'?(dimensions.topBase??1):radius;
      const diskRing=ring.map(p=>p.map(x=>x*diskRadius/radius) as Vec3);
      const face=faces.find(face=>face.id===(kind==='cone'?'base':top?'top':'bottom'))!;
      return <group key={face.id} position={pose.position} quaternion={pose.quaternion}>
        <mesh renderOrder={10} raycast={()=>{}}><circleGeometry args={[diskRadius,96]}/><meshBasicMaterial colorWrite={false} side={DoubleSide} transparent depthWrite polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1}/></mesh>
        <mesh renderOrder={20} onClick={event=>{if(event.delta<5){event.stopPropagation();onSelectFace?.(face.id);}}}>
        <circleGeometry args={[diskRadius,96]}/><meshStandardMaterial color={face.color} side={DoubleSide} roughness={1} transparent opacity={transparent?.28:1} depthWrite={false}/>
      </mesh><FaceOutline points={diskRing} selected={selectedFaceId===face.id} hiddenEdges={hiddenEdges}/></group>;
    })}
    <GeometryLabels markers={curvedMarkers(kind,radius,height,progress,labelOptions,dimensions)}/>
  </group></group>;
}

export function NetPreviewScene({ target, sides, base, height, progress, cubeNetIndex = 0, cubeNetRotation = 0, tiles, dimensions = {}, onCapture, view = DEFAULT_VIEW,selectedFaceId,onSelectFace,labelOptions,faceLabels,displayLabels,transparent,hiddenEdges,panels,foldFrame,feature }: { target: NetTarget; sides: number; base: number; height: number; progress: number; cubeNetIndex?: number; cubeNetRotation?:number; tiles?: NetTile[];dimensions?:NetDimensions; onCapture?: CanvasCapture; view?: ViewState;panels?:CubeFoldPanel[];foldFrame?:FoldFrame } & FaceTracking) {
  const label = netTargetLabel(target,sides);
  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ position: [7, 5.5, 8], fov: 42 }} gl={{ antialias: true, alpha: false, preserveDrawingBuffer: false }} onCreated={({ gl, scene }) => { scene.background = new Color(readThemeColor('--paper-0')); onCapture?.(gl.domElement); }} aria-label={`${label}折叠预览`}>
      <ambientLight intensity={.7} /><directionalLight position={[-4, 7, 6]} intensity={2} /><directionalLight position={[6, -3, -4]} intensity={.25}/>
      {panels?<FoldingPanels panels={panels} progress={progress} foldFrame={foldFrame} selectedFaceId={selectedFaceId} onSelectFace={onSelectFace} transparent={transparent} hiddenEdges={hiddenEdges} labelOptions={labelOptions} faceLabels={faceLabels} displayLabels={displayLabels} feature={feature}/>:isCurvedNet(target)
        ? <CurvedFoldingPreview kind={target} radius={base} height={height} progress={progress} dimensions={dimensions} selectedFaceId={selectedFaceId} onSelectFace={onSelectFace} labelOptions={labelOptions} transparent={transparent} hiddenEdges={hiddenEdges}/>
        : <PolyhedronFoldingPanels target={target} sides={sides} base={base} height={height} cubeNetIndex={cubeNetIndex} cubeNetRotation={cubeNetRotation} dimensions={dimensions} progress={progress} tiles={tiles} selectedFaceId={selectedFaceId} onSelectFace={onSelectFace} labelOptions={labelOptions} faceLabels={faceLabels} displayLabels={displayLabels} transparent={transparent} hiddenEdges={hiddenEdges} feature={feature}/>}
      <CameraRig view={view} bounds={boundsForCells([[0,0,0]],3.5)} />
    </Canvas>
  );
}
