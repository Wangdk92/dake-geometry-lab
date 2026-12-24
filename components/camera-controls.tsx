'use client';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Box3, MOUSE, TOUCH, OrthographicCamera, PerspectiveCamera, Vector3, Quaternion } from 'three';
import { Expand, Orbit, Scan } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FreeObservationControls } from '@/components/free-observation-controls';
import { readObservationTarget, type ObservationControls } from '@/lib/observation-controls';
import { VIEW_CHANGE_MS, easeObservation, observationProjection } from '@/lib/learning-motion';
import { cameraPlan, DEFAULT_VIEW, selectCameraPreset, selectProjection, VIEW_PRESETS, type ViewState } from '@/lib/camera-views';

export function useCameraView(initialView:ViewState = DEFAULT_VIEW) {
  const [view, setView] = useState<ViewState>(initialView);
  const fit = useCallback(() => setView((current) => ({ ...current, revision: current.revision + 1 })), []);
  return { view, setView, fit };
}

export function ViewToolbar({ view, setView, fit, manipulation, onManipulationChange }: ReturnType<typeof useCameraView> & { manipulation?: 'observe' | 'move'; onManipulationChange?: (mode: 'observe' | 'move') => void }) {
  return <div className="view-toolbar" aria-label="视角与投影">
    <div className="view-presets" aria-label="标准视图">
      {VIEW_PRESETS.map((preset) => <button type="button" key={preset.id} title={preset.label} aria-label={preset.label} aria-pressed={view.preset === preset.id} onClick={() => setView((current) => selectCameraPreset(current, preset.id))}>{preset.id === 'free' && <Orbit size={15} />}<span>{preset.short}</span></button>)}
    </div>
    <div className="view-projection" aria-label="投影方式">
      <button type="button" aria-label="正交投影" aria-pressed={view.projection === 'orthographic'} title="平行投影，近处和远处同样大小" onClick={() => setView((current) => selectProjection(current, 'orthographic'))}><Scan size={14} />正交</button>
      <button type="button" aria-label="透视投影" aria-pressed={view.projection === 'perspective'} title="近大远小，切换为自由视角" onClick={() => setView((current) => selectProjection(current, 'perspective'))}>透视</button>
    </div>
    <Button variant="ghost" className="h-10 px-2.5" onClick={fit} title="让全部作品回到画布中央" aria-label="居中适配"><Expand /> <span className="view-fit-label">居中</span></Button>
    {onManipulationChange && <label className="drag-model-option"><input type="checkbox" checked={manipulation==='move'} onChange={event=>onManipulationChange(event.target.checked?'move':'observe')}/>拖动图形</label>}
    <details className="view-gesture-help"><summary>手势</summary><div role="note" aria-label="触控操作说明">
      <p>单指旋转，双指平移，捏合缩放。折叠时也能操作。</p>
      {manipulation && <p>打开“拖动图形”移动位置，关闭后旋转观察。</p>}
      <p>从画布内部开始拖动，避开屏幕边缘。</p>
      <p>鼠标：左键旋转，右键平移，滚轮缩放。</p>
    </div></details>
    <span className="view-hint">{manipulation==='move'?'拖动以移动图形':'单指旋转 · 双指平移 / 缩放 · 松手即停'}</span>
  </div>;
}

export function CameraRig({ view, bounds, autoFitKey }: { view: ViewState; bounds: Box3; autoFitKey?: string }) {
  const { set, get, setEvents, size, invalidate } = useThree();
  const original = useRef({ camera: get().camera, eventsEnabled: get().events.enabled, pointerEvents: get().gl.domElement.style.pointerEvents });
  const controls = useRef<ObservationControls | null>(null);
  const attachControls = useCallback((instance: ObservationControls | null) => { controls.current = instance; }, []);
  const [controlsReady, setControlsReady] = useState(false);
  const cameras = useMemo(() => ({ perspective: new PerspectiveCamera(42,1,.01,5000), orthographic: new OrthographicCamera(-1,1,1,-1,.01,5000), transition: Object.assign(new PerspectiveCamera(), { manual: true }) }), []);
  const [activeCamera, setActiveCamera] = useState(() => cameras[view.projection]);
  const [distanceLimit, setDistanceLimit] = useState(1000);
  const target = useMemo(() => new Vector3(), []);
  const latestBounds = useRef(bounds);
  const initialized = useRef(false);
  const lastCommand = useRef(view);
  const lastAutoFitKey = useRef(autoFitKey);
  type Pose = { target: Vector3; quaternion: Quaternion; distance: number; halfHeight: number; perspective: number };
  const motion = useRef<{ start: number; from: Pose; live: Pose; to: Pose; plan: ReturnType<typeof cameraPlan>; projection: ViewState['projection']; near: number; far: number } | null>(null);
  const setInput = useCallback((enabled: boolean) => { setEvents({ enabled: enabled && original.current.eventsEnabled }); get().gl.domElement.style.pointerEvents = enabled ? original.current.pointerEvents : 'none'; }, [get,setEvents]);
  const activate = useCallback((camera: typeof activeCamera) => { set({ camera }); setActiveCamera(camera); }, [set]);
  const configure = useCallback((projection: ViewState['projection'], plan: ReturnType<typeof cameraPlan>) => {
    const camera = cameras[projection];
    camera.near = plan.near; camera.far = plan.far; camera.up.copy(plan.up);
    camera.position.copy(plan.position); camera.quaternion.copy(plan.quaternion);
    if (camera instanceof OrthographicCamera) { camera.left = -size.width/2; camera.right = size.width/2; camera.top = size.height/2; camera.bottom = -size.height/2; camera.zoom = plan.zoom; }
    else { camera.aspect = size.width/Math.max(1,size.height); camera.zoom = 1; }
    camera.updateProjectionMatrix();
    return camera;
  }, [cameras,size.width,size.height]);
  useLayoutEffect(() => { latestBounds.current = bounds; }, [bounds]);
  useLayoutEffect(() => () => { set({ camera: original.current.camera }); setInput(true); }, [set,setInput]);
  useLayoutEffect(() => {
    if (!motion.current && controls.current) { controls.current.target.copy(target); controls.current.update(); }
  }, [activeCamera,target]);
  useLayoutEffect(() => {
    const explicitCommand = view.preset!==lastCommand.current.preset || view.projection!==lastCommand.current.projection || view.revision!==lastCommand.current.revision;
    const contentChanged = autoFitKey !== lastAutoFitKey.current;
    lastAutoFitKey.current = autoFitKey;
    // Opening a panel, rotating the tablet, or entering fullscreen is a layout
    // change, not an instruction to recenter, rotate, or zoom the user's view.
    if (initialized.current && !explicitCommand && !contentChanged && !motion.current) {
      const current = get().camera as PerspectiveCamera | OrthographicCamera;
      if (current instanceof OrthographicCamera) {
        current.left = -size.width/2; current.right = size.width/2;
        current.top = size.height/2; current.bottom = -size.height/2;
      } else current.aspect = size.width/Math.max(1,size.height);
      current.updateProjectionMatrix(); invalidate(); return;
    }
    const preserveOrientation = initialized.current && !explicitCommand;
    const currentCamera = get().camera;
    const orientation = preserveOrientation ? (motion.current ? { quaternion: motion.current.to.quaternion, up: motion.current.plan.up } : { quaternion: currentCamera.quaternion, up: currentCamera.up }) : undefined;
    const plan = cameraPlan(latestBounds.current,view.preset,size.width,size.height,orientation);
    lastCommand.current = view;
    const destinationDistance = plan.position.distanceTo(plan.target);
    const destination: Pose = { target: plan.target, quaternion: plan.quaternion, distance: destinationDistance, halfHeight: view.projection === 'orthographic' ? size.height/(2*plan.zoom) : destinationDistance*Math.tan(42*Math.PI/360), perspective: view.projection === 'perspective' ? 1 : 0 };
    setDistanceLimit(plan.maxDistance);
    if (!initialized.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      motion.current = null; target.copy(plan.target); const camera = configure(view.projection,plan); activate(camera);
      if (controls.current) { controls.current.target.copy(plan.target); controls.current.update(); }
      setInput(true);
    } else {
      const current = get().camera as PerspectiveCamera | OrthographicCamera;
      const live = motion.current?.live;
      if (!live && controls.current) readObservationTarget(controls.current, target);
      const distance = current.position.distanceTo(target);
      const from: Pose = live ? { ...live, target: live.target.clone(), quaternion: live.quaternion.clone() } : {
        target: target.clone(), quaternion: current.quaternion.clone(), distance,
        halfHeight: current instanceof OrthographicCamera ? (current.top-current.bottom)/(2*current.zoom) : distance*Math.tan(current.fov*Math.PI/360)/current.zoom,
        perspective: current instanceof OrthographicCamera ? 0 : 1,
      };
      motion.current = { start: performance.now(), from, live: { ...from, target: from.target.clone(), quaternion: from.quaternion.clone() }, to: destination, plan, projection: view.projection, near: .01, far: Math.max(current.far, plan.far, distance*3+100) };
      const bridge = cameras.transition;
      bridge.position.copy(current.position); bridge.quaternion.copy(current.quaternion);
      bridge.projectionMatrix.copy(current.projectionMatrix); bridge.projectionMatrixInverse.copy(current.projectionMatrixInverse);
      activate(bridge); setInput(false);
      if (controls.current) controls.current.enabled = false;
    }
    initialized.current = true; setControlsReady(true); invalidate();
  }, [view.preset,view.projection,view.revision,autoFitKey,size.width,size.height,activate,cameras,configure,get,invalidate,setInput,target]);
  useFrame(() => {
    const change = motion.current; if (!change) return;
    if (controls.current) controls.current.enabled = false;
    const progress = Math.min(1,(performance.now()-change.start)/VIEW_CHANGE_MS);
    const eased = easeObservation(progress), live = change.live;
    live.target.copy(change.from.target).lerp(change.to.target,eased);
    live.quaternion.slerpQuaternions(change.from.quaternion,change.to.quaternion,eased);
    live.distance = change.from.distance+(change.to.distance-change.from.distance)*eased;
    live.halfHeight = change.from.halfHeight+(change.to.halfHeight-change.from.halfHeight)*eased;
    live.perspective = change.from.perspective+(change.to.perspective-change.from.perspective)*eased;
    const camera = cameras.transition;
    camera.position.set(0,0,live.distance).applyQuaternion(live.quaternion).add(live.target);
    camera.quaternion.copy(live.quaternion); target.copy(live.target);
    camera.near = change.near; camera.far = change.far;
    observationProjection(size.width/Math.max(1,size.height),live.halfHeight,live.distance,live.perspective,change.near,change.far,camera.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    if (progress === 1) {
      motion.current = null; target.copy(change.plan.target);
      activate(configure(change.projection,change.plan)); setInput(true);
    }
    invalidate();
  });
  if (!controlsReady || motion.current) return null;
  return <FreeObservationControls key={activeCamera.uuid} camera={activeCamera} target={target} maxDistance={distanceLimit} onReady={attachControls} />;
}
