'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, Grid3X3, Move3D, Plus, RotateCw, Trash2 } from 'lucide-react';

import { useCameraView, ViewToolbar } from '@/components/camera-controls';
import type { CubeRotation } from '@/components/cube-structure';
import { cubeDisplayColor } from '@/lib/cube-rendering';
import { CubeScene } from '@/components/lab-scenes';
import { SpatialLearningPanel } from '@/components/spatial-learning-panel';
import { selectCameraPreset } from '@/lib/camera-views';
import { MetricCard, PanelHeading, SectionLabel, StatusPill, WorkbenchLayout } from '@/components/workbench-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cubeKey, cubeMetrics, type Vec3 } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';

export function CubeWorkbench({ webglAvailable, onCapture, onExportPng }: { webglAvailable: boolean; onCapture: (canvas: HTMLCanvasElement | null) => void; onExportPng: () => void }) {
  const cubes = useLabStore((state) => state.cubes);
  const selectedKey = useLabStore((state) => state.selectedCube);
  const addTarget = useLabStore((state) => state.addTarget);
  const selectCube = useLabStore((state) => state.selectCube);
  const addCube = useLabStore((state) => state.addCube);
  const moveCube = useLabStore((state) => state.moveCube);
  const removeSelectedCube = useLabStore((state) => state.removeSelectedCube);
  const duplicateSelectedCube = useLabStore((state) => state.duplicateSelectedCube);
  const clearCubes = useLabStore((state) => state.clearCubes);
  const rotateAllCubes = useLabStore((state) => state.rotateAllCubes);

  const metrics = useMemo(() => cubeMetrics(cubes), [cubes]);
  const selected = cubes.find((cube) => cubeKey(cube) === selectedKey);
  const [coords, setCoords] = useState<Vec3>([0, 0, 0]);
  const cameraView = useCameraView();
  const [transparent, setTransparent] = useState(false);
  const [hiddenEdges,setHiddenEdges] = useState(true);
  const [rotation, setRotation] = useState<CubeRotation | null>(null);
  const [layer, setLayer] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const onBusyChange = useCallback((value: boolean) => { busyRef.current = value; setBusy(value); }, []);
  const locked = webglAvailable && busy;
  useEffect(() => { if (!webglAvailable) onBusyChange(false); }, [webglAvailable, onBusyChange]);

  // The synchronous ref blocks a second command even before React paints the
  // disabled buttons. A rejected/no-op command must never leave the UI locked.
  const changeCubes = useCallback((action: () => void) => {
    if (webglAvailable && busyRef.current) return false;
    const before = useLabStore.getState().cubes;
    if (webglAvailable) onBusyChange(true);
    action();
    const changed = useLabStore.getState().cubes !== before;
    if (!changed && webglAvailable) onBusyChange(false);
    return changed;
  }, [webglAvailable, onBusyChange]);
  const safeAddCube = useCallback((target: Vec3) => { changeCubes(() => addCube(target)); }, [changeCubes, addCube]);
  const safeMoveCube = useCallback((fromKey: string, target: Vec3) => changeCubes(() => moveCube(fromKey, target)), [changeCubes, moveCube]);
  const safeSelectCube = useCallback((key: string | null, target?: Vec3 | null) => { if (!webglAvailable || !busyRef.current) selectCube(key, target); }, [webglAvailable, selectCube]);
  const changeLayer = (next: number | null) => {
    if ((webglAvailable && busyRef.current) || next === layer) return;
    if (webglAvailable && cubes.length) onBusyChange(true);
    setLayer(next);
  };


  useEffect(() => {
    if (!selected) return;
    const frame = window.requestAnimationFrame(() => setCoords([selected.x, selected.y, selected.z]));
    return () => window.cancelAnimationFrame(frame);
  }, [selected]);

  const yLevels = useMemo(() => [...new Set(cubes.map((cube) => cube.y))].sort((a, b) => a - b), [cubes]);
  useEffect(() => { if (layer !== null && !yLevels.includes(layer)) setLayer(null); }, [yLevels,layer]);
  const coordinateInputs = (
    <div className="grid grid-cols-3 gap-2">
      {(['X', 'Y', 'Z'] as const).map((axis, index) => (
        <label key={axis} htmlFor={`cube-coordinate-${axis.toLowerCase()}`} className="text-caption font-medium text-muted-foreground">
          {axis}
          <Input
            id={`cube-coordinate-${axis.toLowerCase()}`}
            type="number" min={-50} max={50} value={coords[index]} aria-label={`${axis} 坐标`}
            onChange={(event) => setCoords((value) => value.map((item, itemIndex) => itemIndex === index ? Number(event.target.value) : item) as Vec3)}
            className="mt-1 h-11"
          />
        </label>
      ))}
    </div>
  );

  const left = (
    <>
      <PanelHeading eyebrow="拼搭工具" title="单位方块" description="点击方块的外露面，再点击出现的“＋”添加相邻方块。" />
      <Button variant="outline" className="mb-4 min-h-11 w-full" disabled={locked||!cubes.length} onClick={()=>useLabStore.getState().openCompositeNet('cubes')}>展开整个方块组合 →</Button>
      <SectionLabel>精确位置</SectionLabel>
      {coordinateInputs}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button className="min-h-11" disabled={locked} onClick={() => safeAddCube(coords)}><Plus />添加方块</Button>
        <Button variant="outline" className="min-h-11" disabled={!selected || locked} onClick={() => selectedKey && safeMoveCube(selectedKey, coords)}><Move3D />移动选中</Button>
        <Button variant="ghost" className="min-h-11" disabled={!selected || locked} onClick={()=>safeSelectCube(null)}>取消选择</Button>
        <Button variant="outline" className="min-h-11" onClick={() => changeCubes(duplicateSelectedCube)} disabled={!selected || locked}><Copy /> 复制</Button>
      </div>

      <div className="mt-5 border-t pt-4">
        <SectionLabel>整体旋转 90°</SectionLabel>
        <div className="grid grid-cols-3 gap-2">
          {(['x', 'y', 'z'] as const).map((axis) => <Button key={axis} variant="outline" className="min-h-11" disabled={locked || !cubes.length || layer !== null} onClick={() => { if (layer !== null) return; if (changeCubes(() => rotateAllCubes(axis))) setRotation(current => ({ axis, revision: (current?.revision ?? 0)+1 })); }}><RotateCw /> {axis.toUpperCase()}</Button>)}
        </div>
        {layer !== null && <p className="mt-2 text-caption leading-5 text-muted-foreground">请先“显示全部层”合拢，再整体旋转。</p>}
        {locked && <p role="status" className="mt-2 text-caption leading-5 text-primary">观察变化中，完成后可继续搭建。</p>}
      </div>

      <div className="mt-5 border-t pt-4">
        <SectionLabel>观察方式</SectionLabel>
        <div aria-label="分层查看">
          <Button variant={layer === null ? 'secondary' : 'outline'} className="h-11 w-full" disabled={locked} aria-pressed={layer === null} onClick={()=>changeLayer(null)}>显示全部层</Button>
          <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-auto">
            {yLevels.map((value)=><Button key={value} variant={layer===value?'secondary':'outline'} className="h-11" disabled={locked} aria-pressed={layer===value} title={`高度 Y = ${value}`} onClick={()=>changeLayer(value)}>第 {value-yLevels[0]+1} 层</Button>)}
          </div>
          <p className="mt-2 text-caption leading-5 text-muted-foreground">像三明治一样拉开各层。选中层清晰显示，其他层以淡色保留；点“显示全部层”合拢。</p>
        </div>
        <Button variant={transparent ? 'secondary' : 'outline'} className="mt-4 min-h-11 w-full" aria-pressed={transparent} onClick={() => setTransparent((value) => !value)}>{transparent ? <EyeOff /> : <Eye />} {transparent ? '半透明 · 已开启' : '半透明 · 看内部'}</Button>
        <Button variant={hiddenEdges ? 'secondary' : 'outline'} className="mt-2 min-h-11 w-full" aria-pressed={hiddenEdges} onClick={()=>setHiddenEdges(!hiddenEdges)}>{hiddenEdges ? '遮挡虚线：开' : '遮挡虚线：关'}</Button>
        <p className="mt-2 text-caption leading-5 text-muted-foreground">实线是可见边，虚线是遮挡边；半透明可单独开启。方块较多时可关闭虚线。</p>
      </div>

      <div className="mt-5 border-t pt-4">
        <Button variant="destructive" className="min-h-11 w-full" disabled={!selected || locked} onClick={() => changeCubes(removeSelectedCube)}><Trash2 /> 删除选中方块</Button>
        <Button variant="ghost" className="mt-1 min-h-11 w-full text-muted-foreground" disabled={!cubes.length || locked} onClick={() => { if (window.confirm('只清空单位方块工作台吗？')) changeCubes(clearCubes); }}>清空当前工作台</Button>
      </div>
    </>
  );

  const center = (
    <>
      <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-3 pointer-events-none">
        <StatusPill><span className="font-semibold text-foreground">{cameraView.view.projection === 'orthographic' ? '正交' : '透视'}投影</span><span className="mx-2 text-muted-foreground">|</span>{layer === null ? '全部层' : `分层展开 · 第 ${layer-yLevels[0]+1} 层高亮`}</StatusPill>

      </div>
      {webglAvailable ? (
        <CubeScene cubes={cubes} selectedKey={selectedKey} addTarget={addTarget} view={cameraView.view} transparent={transparent} hiddenEdges={hiddenEdges} layer={layer} rotation={rotation} onSelect={safeSelectCube} onAdd={safeAddCube} onMove={safeMoveCube} onBusyChange={onBusyChange} onCapture={onCapture} />
      ) : (
        <div className="grid h-full min-h-0 place-items-center p-8 text-center"><div className="max-w-md rounded-lg border bg-card p-6"><Grid3X3 className="mx-auto size-10 text-primary" /><h2 className="mt-3 text-title-s">无法显示三维画布</h2><p className="mt-2 text-small leading-6 text-muted-foreground">可以继续编辑坐标和导入导出作品。</p></div></div>
      )}
      <output aria-live="polite" className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2"><StatusPill tone={!metrics.count ? 'neutral' : metrics.components > 1 ? 'warning' : 'success'}><span className="dake-number">{metrics.count}</span> 个方块 · {!metrics.count ? '等待搭建' : metrics.components > 1 ? `${metrics.components} 个分离结构` : '结构相连'}</StatusPill></output>
    </>
  );

  const right = (
    <>
      <PanelHeading eyebrow="即时信息" title="当前结构" />
      <SpatialLearningPanel cubes={cubes} selectedLayer={layer} busy={locked} onLayer={changeLayer} onView={(preset) => { if (webglAvailable && busyRef.current) return; changeLayer(null); setTransparent(false); cameraView.setView((view) => selectCameraPreset(view, preset)); }} />
      <dl className="grid grid-cols-2 gap-2">
        <MetricCard label="方块数" value={metrics.count} />
        <MetricCard label="体积" value={`${metrics.volume} u³`} />
        <MetricCard label="外露面积" value={`${metrics.surfaceArea} u²`} />
        <MetricCard label="连通组" value={metrics.components} hint={metrics.components > 1 ? '有悬空或分离方块' : '六面相邻计为连通'} />
      </dl>
      <div className="mt-5 border-t pt-4">
        <SectionLabel>包围尺寸</SectionLabel>
        <p className="dake-number text-title-l">{metrics.bounds ? metrics.bounds.size.join(' × ') : '0 × 0 × 0'}</p>
        {metrics.bounds && <p className="mt-2 text-caption leading-5 text-muted-foreground">X {metrics.bounds.min[0]}…{metrics.bounds.max[0]} · Y {metrics.bounds.min[1]}…{metrics.bounds.max[1]} · Z {metrics.bounds.min[2]}…{metrics.bounds.max[2]}</p>}
      </div>
      <div className="mt-5 border-t pt-4">
        <SectionLabel>方块列表</SectionLabel>
        <div className="max-h-56 space-y-1 overflow-auto pr-1">
          {cubes.length ? cubes.map((cube) => {
            const key = cubeKey(cube); return <button key={key} type="button" disabled={locked} onClick={() => safeSelectCube(key)} className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-small ${key === selectedKey ? 'bg-accent text-primary ring-1 ring-primary' : 'hover:bg-secondary'}`}><span className="dake-number">({cube.x}, {cube.y}, {cube.z})</span><span className="size-3 rounded-sm" style={{ backgroundColor: cubeDisplayColor(cube.color) }} /></button>;
          }) : <p className="rounded-lg border border-dashed p-4 text-center text-caption text-muted-foreground">还没有方块</p>}
        </div>
      </div>
      <Button variant="outline" className="mt-5 min-h-11 w-full" onClick={onExportPng} disabled={!webglAvailable}>导出当前 3D 图片</Button>
    </>
  );

  return <WorkbenchLayout busy={locked} viewControls={<ViewToolbar {...cameraView} />} left={left} center={center} right={right} />;
}
