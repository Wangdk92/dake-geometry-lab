'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Grid, TransformControls } from '@react-three/drei';
import { BoxSelect, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, Grid3X3, Move3D, RotateCw, Sparkles } from 'lucide-react';
import { Color, Group, Vector3, type Material, type Mesh } from 'three';

import { CameraRig, useCameraView, ViewToolbar } from '@/components/camera-controls';
import { boundsForCells, type ViewState } from '@/lib/camera-views';
import { MetricCard, PanelHeading, SectionLabel, StatusPill, WorkbenchLayout } from '@/components/workbench-layout';
import { Button } from '@/components/ui/button';
import { SomaThumbnail } from '@/components/soma-thumbnail';
import { Slider } from '@/components/ui/slider';
import { somaPose, somaTransitionKind, type SomaPose } from '@/lib/soma-pose';
import { somaTranslationIssue } from '@/lib/soma-motion';
import { easeObservation } from '@/lib/learning-motion';
import {
  SOMA_PIECE_DEFINITIONS,
  SOMA_PIECE_IDS,
  SOMA_SOLUTION_COUNT,
  somaMetrics,
  somaPlacementIssue,
  translateSomaCells,
  wrapSomaSolutionIndex,
  type SomaCell,
  type SomaPieceId,
  type SomaPieceState,
} from '@/lib/soma';
import { useLabStore } from '@/lib/store';
import { readThemeColor } from '@/lib/utils';

function SomaPiece({
  piece,
  selected,
  onSelect,
  onMove,
  onPreviewMove,
  onMotionChange,
  interactive = true,
}: {
  piece: SomaPieceState;
  selected: boolean;
  onSelect: (id: SomaPieceId) => void;
  onMove: (id: SomaPieceId, delta: SomaCell) => boolean;
  onPreviewMove: (id: SomaPieceId, delta: SomaCell) => boolean;
  onMotionChange: (id: SomaPieceId, moving: boolean) => void;
  interactive?: boolean;
}) {
  // Both sibling refs are attached before Drei's layout effect reads the object.
  const groupRef = useRef<Group>(null!);
  const draggingRef = useRef(false);
  const lastDragPosition = useRef(new Vector3());
  const movingRef = useRef(false);
  const initialized = useRef<Group | null>(null);
  const reducedMotion = useRef(false);
  const invalidate = useThree((state) => state.invalidate);
  const previousPose = useRef<{ piece: SomaPieceState; pose: SomaPose } | null>(null);
  const pose = useMemo(() => somaPose(piece, previousPose.current), [piece]);
  const worldAnchor = useMemo(() => new Vector3(), []);
  const localAnchor = useMemo(() => new Vector3(...piece.cells[0]).sub(pose.position).applyQuaternion(pose.quaternion.clone().invert()), [piece, pose]);
  const targetAnchor = useMemo(() => new Vector3(...piece.cells[0]), [piece]);
  const [settledPose, setSettledPose] = useState(pose);
  useLayoutEffect(() => { previousPose.current = { piece, pose }; }, [piece, pose]);
  useLayoutEffect(() => {
    if (!groupRef.current) return;
    if (initialized.current !== groupRef.current) {
      groupRef.current.position.copy(pose.position);
      groupRef.current.quaternion.copy(pose.quaternion);
      initialized.current = groupRef.current;
    } else if (groupRef.current.position.distanceToSquared(pose.position) > .000001 || groupRef.current.quaternion.angleTo(pose.quaternion) > .001) {
      movingRef.current = true; onMotionChange(piece.id, true);
    }
    invalidate();
  }, [pose, selected, invalidate, onMotionChange, piece.id]);
  useEffect(() => () => onMotionChange(piece.id, false), [piece.id, onMotionChange]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reducedMotion.current = query.matches; invalidate(); };
    sync(); query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [invalidate]);
  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group || draggingRef.current) return;
    const amount = reducedMotion.current ? 1 : 1 - Math.exp(-5 * Math.min(delta, 0.05));
    worldAnchor.copy(localAnchor).applyQuaternion(group.quaternion).add(group.position).lerp(targetAnchor, amount);
    group.quaternion.slerp(pose.quaternion, amount);
    group.position.copy(localAnchor).applyQuaternion(group.quaternion).multiplyScalar(-1).add(worldAnchor);
    const moving = group.position.distanceToSquared(pose.position) > 0.000001 || group.quaternion.angleTo(pose.quaternion) > 0.001;
    if (moving) invalidate();
    else {
      group.position.copy(pose.position); group.quaternion.copy(pose.quaternion);
      if (movingRef.current) { movingRef.current = false; onMotionChange(piece.id, false); }
      if (settledPose !== pose) setSettledPose(pose);
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta >= 5) return;
    event.stopPropagation();
    if (!interactive || movingRef.current) return;
    onSelect(piece.id);
  };

  const group = (
    <group ref={groupRef} onClick={handleClick}>
      {SOMA_PIECE_DEFINITIONS[piece.id].cells.map((cell) => (
        <mesh key={cell.join(',')} position={cell} castShadow receiveShadow>
          <boxGeometry args={[0.96, 0.96, 0.96]} />
          <meshStandardMaterial color={piece.color} roughness={0.58} metalness={0.03} />
          <Edges color={selected ? '#18324e' : '#39516a'} threshold={12} linewidth={selected ? 1.8 : 1} />
        </mesh>
      ))}
    </group>
  );

  return (
    <>
      {group}
      {selected && interactive && <TransformControls
      object={groupRef}
      enabled={settledPose === pose}
      mode="translate"
      translationSnap={1}
      size={0.78}
      onMouseDown={() => {
        draggingRef.current = true;
        lastDragPosition.current.copy(groupRef.current.position);
        onMotionChange(piece.id, true);
      }}
      onObjectChange={() => {
        if (!draggingRef.current || !groupRef.current) return;
        const position = groupRef.current.position;
        const delta: SomaCell = [Math.round(position.x-pose.position.x), Math.round(position.y-pose.position.y), Math.round(position.z-pose.position.z)];
        if (onPreviewMove(piece.id, delta)) lastDragPosition.current.copy(position);
        else position.copy(lastDragPosition.current);
        invalidate();
      }}
      onMouseUp={() => {
        draggingRef.current = false;
        onMotionChange(piece.id, false);
        const position = groupRef.current?.position;
        if (!position) return;
        const delta: SomaCell = [Math.round(position.x - pose.position.x), Math.round(position.y - pose.position.y), Math.round(position.z - pose.position.z)];
        if (!onMove(piece.id, delta)) position.copy(pose.position);
        invalidate();
      }}
      />}
    </>
  );
}

// A solution is a target arrangement, not an assembly route. Replace it while
// fully hidden so arbitrary solution changes never fly solids through each other.
function SomaAssembly({ pieces, selectedId, onSelect, onMove, onBusyChange }: {
  pieces: SomaPieceState[]; selectedId: SomaPieceId | null;
  onSelect: (id: SomaPieceId | null) => void;
  onMove: (id: SomaPieceId, delta: SomaCell) => boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const invalidate = useThree(state => state.invalidate);
  const group = useRef<Group>(null!);
  const [shown, setShown] = useState({ pieces, epoch: 0 });
  const [replacing, setReplacing] = useState(false);
  const latest = useRef(pieces), moving = useRef(new Set<SomaPieceId>());
  const opacity = useRef(1);
  const change = useRef<{ start: number; from: number; switched: boolean } | null>(null);
  const motionChanged = useCallback((id: SomaPieceId, value: boolean) => {
    if (value) moving.current.add(id); else moving.current.delete(id);
    onBusyChange(Boolean(change.current) || moving.current.size > 0);
  }, [onBusyChange]);
  useLayoutEffect(() => {
    if (latest.current === pieces) return;
    latest.current = pieces;
    const kind = somaTransitionKind(shown.pieces, pieces);
    if (!change.current && moving.current.size === 0 && kind !== 'replace') {
      setShown(current => ({ ...current, pieces }));
    } else {
      change.current = { start: performance.now(), from: opacity.current, switched: false };
      setReplacing(true); onBusyChange(true);
    }
    invalidate();
  }, [pieces, shown.pieces, invalidate, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);
  useFrame(() => {
    const transition = change.current;
    if (!transition) return;
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1000;
    const progress = Math.min(1, (performance.now() - transition.start) / duration);
    if (progress < .5) opacity.current = transition.from * (1 - easeObservation(progress * 2));
    else if (!transition.switched) {
      opacity.current = 0; transition.switched = true;
      // Remounting also cancels any interrupted rigid motion or drag.
      moving.current.clear();
      setShown(current => ({ pieces: latest.current, epoch: current.epoch + 1 }));
    } else opacity.current = easeObservation((progress - .5) * 2);
    group.current?.traverse(object => {
      const mesh = object as Mesh;
      const materials: Material[] = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const material of materials) {
        material.transparent = opacity.current < 1;
        material.opacity = opacity.current;
        material.depthWrite = opacity.current > .98;
      }
    });
    if (progress === 1 && transition.switched) {
      change.current = null; setReplacing(false); onBusyChange(false);
    }
    invalidate();
  });
  const previewMove = (id: SomaPieceId, delta: SomaCell) => {
    const piece = shown.pieces.find(piece => piece.id === id)!;
    return !somaPlacementIssue(shown.pieces, id, translateSomaCells(piece.cells, delta)) && !somaTranslationIssue(shown.pieces, id, delta);
  };
  return <group ref={group}>{shown.pieces.map(piece => <SomaPiece key={`${shown.epoch}:${piece.id}`} piece={piece} selected={piece.id === selectedId} interactive={!replacing} onSelect={onSelect} onMove={onMove} onPreviewMove={previewMove} onMotionChange={motionChanged} />)}</group>;
}

function SomaScene({
  pieces,
  selectedId,
  showTarget,
  view,
  onSelect,
  onMove,
  onCapture,
  onBusyChange,
}: {
  pieces: SomaPieceState[];
  selectedId: SomaPieceId | null;
  showTarget: boolean;
  view: ViewState;
  onSelect: (id: SomaPieceId | null) => void;
  onMove: (id: SomaPieceId, delta: SomaCell) => boolean;
  onCapture: (canvas: HTMLCanvasElement | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [cellColor, sectionColor, targetColor] = useMemo(() => [readThemeColor('--rule'), readThemeColor('--rule-strong'), readThemeColor('--brand')], []);
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl, scene }) => {
        scene.background = new Color(readThemeColor('--paper-0'));
        onCapture(gl.domElement);
      }}
      onPointerMissed={() => onSelect(null)}
      aria-label="立体七巧板三维拼搭画布"
    >
      <CameraRig view={view} bounds={boundsForCells(pieces.flatMap((piece) => piece.cells))} />
      <Grid args={[40, 40]} position={[0, -0.51, 0]} cellSize={1} cellThickness={0.6} cellColor={cellColor} sectionSize={5} sectionThickness={1.1} sectionColor={sectionColor} fadeDistance={28} fadeStrength={1.2} infiniteGrid />
      <ambientLight intensity={1.1} />
      <directionalLight position={[8, 13, 9]} intensity={1.7} />
      <directionalLight position={[-8, 6, -7]} intensity={0.4} color="#dceaff" />

      {showTarget && (
        <mesh position={[0, 1, 0]} raycast={() => null}>
          <boxGeometry args={[3.06, 3.06, 3.06]} />
          <meshBasicMaterial color={targetColor} transparent opacity={0.035} depthWrite={false} />
          <Edges color={targetColor} linewidth={1.5} />
        </mesh>
      )}

      <SomaAssembly pieces={pieces} selectedId={selectedId} onSelect={onSelect} onMove={onMove} onBusyChange={onBusyChange} />


    </Canvas>
  );
}

export function SomaWorkbench({
  webglAvailable,
  onCapture,
  onExportPng,
}: {
  webglAvailable: boolean;
  onCapture: (canvas: HTMLCanvasElement | null) => void;
  onExportPng: () => void;
}) {
  const soma = useLabStore((state) => state.soma);
  const selectedId = useLabStore((state) => state.selectedSomaPiece);
  const selectPiece = useLabStore((state) => state.selectSomaPiece);
  const movePiece = useLabStore((state) => state.moveSomaPiece);
  const rotatePiece = useLabStore((state) => state.rotateSomaPiece);
  const resetSoma = useLabStore((state) => state.resetSoma);
  const loadSolution = useLabStore((state) => state.loadSomaSolution);

  const metrics = useMemo(() => somaMetrics(soma.pieces), [soma.pieces]);
  const [solutionChoice, setSolutionChoice] = useState({ index: soma.solutionIndex ?? 0, source: soma.solutionIndex });
  const solutionCursor = solutionChoice.source === soma.solutionIndex ? solutionChoice.index : soma.solutionIndex ?? solutionChoice.index;
  const [showTarget, setShowTarget] = useState(true);
  const cameraView = useCameraView();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const updateBusy = useCallback((value: boolean) => { busyRef.current = value; setBusy(value); }, []);

  const showSolution = (index: number) => {
    if (busyRef.current) return;
    const next = wrapSomaSolutionIndex(index);
    setSolutionChoice({ index: next, source: next });
    loadSolution(next); cameraView.fit();
  };

  const moveBy = (delta: SomaCell) => {
    if (selectedId && !busyRef.current && movePiece(selectedId, delta) && webglAvailable) updateBusy(true);
  };

  const scatter = () => { if (!busyRef.current) { resetSoma(); cameraView.fit(); } };
  const rotateSelected = (axis: 'x' | 'y' | 'z') => { if (selectedId && !busyRef.current && rotatePiece(selectedId, axis) && webglAvailable) updateBusy(true); };
  const selectedDefinition = selectedId ? SOMA_PIECE_DEFINITIONS[selectedId] : null;
  const left = <>
    <div className="soma-selected">{selectedId ? <SomaThumbnail id={selectedId} /> : <Move3D className="size-10 text-muted-foreground" />}<div><strong>{selectedDefinition?.label ?? '先选择一块'}</strong><p>{selectedDefinition?.hint ?? '点击画布下方的七块拼板'}</p></div></div>
    <SectionLabel>移动拼块 · 每次 1 格</SectionLabel>
    {(['x','y','z'] as const).map((axis,index) => <div className={`axis-row axis-${axis}`} key={axis}><span>{axis.toUpperCase()}</span>{([-1,1] as const).map(sign => <Button key={sign} variant="outline" className="h-11" aria-label={`沿 ${axis.toUpperCase()} 轴${sign<0?'负':'正'}方向移动一格`} disabled={!selectedId || busy} onClick={() => { const delta: SomaCell = [0,0,0]; delta[index] = sign; moveBy(delta); }}>{sign<0?'−':'＋'} 1</Button>)}</div>)}
    <div className="mt-5 border-t pt-4"><SectionLabel>旋转拼块 · 每次 90°</SectionLabel><div className="grid grid-cols-3 gap-2">{(['x','y','z'] as const).map(axis=><Button key={axis} variant="outline" className={`h-11 axis-${axis}`} aria-label={`绕 ${axis.toUpperCase()} 轴旋转 90 度`} disabled={!selectedId || busy} onClick={()=>rotateSelected(axis)}><RotateCw />{axis.toUpperCase()}</Button>)}</div><p className="mt-3 text-caption leading-5 text-muted-foreground">X 左右 · Y 上下 · Z 前后<br />移动与旋转全程检查碰撞。转不动时，先向上抬高，再移到空处。</p></div>
    <div className="mt-5 border-t pt-4"><SectionLabel>观察与挑战</SectionLabel><Button variant="outline" className="h-11 w-full" aria-pressed={showTarget} onClick={()=>setShowTarget(!showTarget)}>{showTarget?<EyeOff />:<Eye />}{showTarget?'隐藏目标框':'显示目标框'}</Button><Button variant="outline" className="mt-2 h-11 w-full" onClick={scatter} disabled={busy}><Move3D />散开重拼</Button></div>
    <div className="mt-5 border-t pt-4"><SectionLabel>选择方案 · 1–240</SectionLabel><Slider min={1} max={SOMA_SOLUTION_COUNT} value={[solutionCursor+1]} aria-label="七巧板方案编号" disabled={busy} onValueChange={value=>setSolutionChoice({index:(Array.isArray(value)?value[0]:value)-1,source:soma.solutionIndex})} onValueCommitted={value=>showSolution((Array.isArray(value)?value[0]:value)-1)} className="h-10" /><p className="text-caption text-muted-foreground">拖动选择，松手查看。切换时淡出再显示新方案；这不是逐块装配的步骤演示。</p></div>
  </>;

  const center = (
    <>
      <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-3">
        <StatusPill>
          <span className="font-semibold text-foreground">{soma.solutionIndex === null ? '自由拼搭' : `方案 ${String(soma.solutionIndex + 1).padStart(3, '0')}`}</span>
          <span className="mx-2 text-muted-foreground">|</span>
          {selectedId ? `已选 ${SOMA_PIECE_DEFINITIONS[selectedId].label}` : '点彩块选择'}
        </StatusPill>

      </div>

      <div className="soma-render">
      {webglAvailable ? (
        <SomaScene pieces={soma.pieces} selectedId={selectedId} showTarget={showTarget} view={cameraView.view} onSelect={selectPiece} onMove={movePiece} onCapture={onCapture} onBusyChange={updateBusy} />
      ) : (
        <div className="grid h-full min-h-0 place-items-center p-8 pb-28 text-center">
          <div className="max-w-md rounded-lg border bg-card p-6">
            <Grid3X3 className="mx-auto size-10 text-primary" />
            <h2 className="mt-3 font-semibold">当前设备无法开启 3D</h2>
            <p className="mt-2 text-small leading-6 text-muted-foreground">方案与项目数据仍会保留。请尝试更新浏览器或开启硬件加速。</p>
          </div>
        </div>
      )}

      </div>
      <output aria-live="polite" className="absolute top-4 right-4 z-10 max-lg:top-14">
        <StatusPill tone={metrics.complete ? 'success' : 'neutral'}>
          {metrics.complete ? <span className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4" />成功拼成 3 × 3 × 3</span> : `${metrics.cellsInTarget} / 27 格进入目标框`}
        </StatusPill>
      </output>
      <div className="soma-tray" role="group" aria-label="七块拼板">{SOMA_PIECE_IDS.map(id=><button key={id} type="button" disabled={busy} aria-label={`选择${SOMA_PIECE_DEFINITIONS[id].label}`} aria-pressed={selectedId===id} onClick={()=>selectPiece(id)} title={SOMA_PIECE_DEFINITIONS[id].hint}><SomaThumbnail id={id} /><span>{SOMA_PIECE_DEFINITIONS[id].label}</span></button>)}</div>

    </>
  );

  const right = (
    <>
      <PanelHeading eyebrow="快速成型" title="240 种代表方案" description="整体旋转或镜像后相同的摆法不重复计算。" />

      <dl className="mt-5 grid grid-cols-2 gap-2">
        <MetricCard label="拼块" value={`${metrics.pieceCount} / 7`} />
        <MetricCard label="单位方块" value={`${metrics.cellCount} / 27`} />
        <MetricCard label="目标框内" value={`${metrics.cellsInTarget} / 27`} />
        <MetricCard label="当前结果" value={metrics.complete ? '成立方体' : '拼搭中'} />
      </dl>

      <div className={`mt-5 rounded-lg border p-4 ${metrics.complete ? 'border-success/25 bg-success-wash text-success' : 'border-border bg-secondary text-secondary-foreground'}`}>
        <p className="flex items-center gap-2 text-small font-semibold">
          {metrics.complete ? <CheckCircle2 className="size-4" /> : <Move3D className="size-4" />}
          {metrics.complete ? '挑战完成' : '自由挑战'}
        </p>
        <p className="mt-1 text-caption leading-5">
          {metrics.complete ? '七块恰好填满 27 格。可以切换下一种方案，观察同一套拼块怎样换位。' : '先把唯一的 V 三方块放进蓝色目标框，再逐块寻找不留洞的位置。'}
        </p>
      </div>

      {metrics.bounds && (
        <div className="mt-5 border-t pt-4">
          <SectionLabel>当前包围尺寸</SectionLabel>
          <p className="dake-number text-title-l">{metrics.bounds.size.join(' × ')}</p>
        </div>
      )}

      <Button variant="outline" className="mt-5 min-h-11 w-full" onClick={onExportPng} disabled={!webglAvailable || busy}>
        导出当前 3D 图片
      </Button>
    </>
  );

  return <WorkbenchLayout busy={busy} viewControls={<ViewToolbar {...cameraView} />} left={left} center={center} right={right} actions={<><div className="solution-pager" aria-label="方案浏览"><Button variant="ghost" aria-label="上一种方案" disabled={busy} onClick={()=>showSolution(solutionCursor-1)}><ChevronLeft /></Button><span className="dake-number">{String(solutionCursor+1).padStart(3,'0')} / 240</span><Button variant="ghost" aria-label="下一种方案" disabled={busy} onClick={()=>showSolution(solutionCursor+1)}><ChevronRight /></Button></div><Button className="h-11 px-4" disabled={busy} onClick={() => showSolution(solutionCursor)}><Sparkles />一键成立方体</Button></>} />;
}
