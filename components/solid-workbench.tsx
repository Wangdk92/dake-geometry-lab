'use client';

import { useEffect, useMemo, useState } from 'react';
import { Box, CircleDot, Copy, Link2, Link2Off, Plus, RotateCw, Trash2, Triangle } from 'lucide-react';

import { useCameraView, ViewToolbar } from '@/components/camera-controls';
import { SolidScene } from '@/components/lab-scenes';
import { SolidAssemblyControls } from '@/components/solid-assembly-controls';
import { MetricCard, PanelHeading, SectionLabel, StatusPill, WorkbenchLayout } from '@/components/workbench-layout';
import { Button } from '@/components/ui/button';
import { DimensionInput } from './dimension-input';
import { Input } from '@/components/ui/input';
import { ASSEMBLY_EXAMPLES, makeAssemblyExample } from '@/lib/solid-examples';
import { isRoundSolid, isTruncatedSolid, chineseNumber, solidLabel, solidMetrics, type SolidKind } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import { componentIds } from '@/lib/solid-geometry';

const quickModels: { kind: SolidKind; sides: number; label: string }[] = [
  {kind:'cuboid',sides:4,label:'长方体'},
  {kind:'frustum',sides:32,label:'圆台'},
  {kind:'pyramidFrustum',sides:4,label:'四棱台'},
  { kind: 'cylinder', sides: 32, label: '圆柱' },
  { kind: 'cone', sides: 32, label: '圆锥' },
  ...[3, 4, 5, 6].map((sides) => ({ kind: 'prism' as const, sides, label: `${chineseNumber(sides)}棱柱` })),
  ...[3, 4, 5].map((sides) => ({ kind: 'pyramid' as const, sides, label: `${chineseNumber(sides)}棱锥` })),
];

export function SolidWorkbench({ webglAvailable, onCapture, onExportPng }: { webglAvailable: boolean; onCapture: (canvas: HTMLCanvasElement | null) => void; onExportPng: () => void }) {
  const pieces = useLabStore((state) => state.pieces);
  const connections = useLabStore((state) => state.connections);
  const selectedId = useLabStore((state) => state.selectedPiece);
  const addPiece = useLabStore((state) => state.addPiece);
  const selectPiece = useLabStore((state) => state.selectPiece);
  const updatePiece = useLabStore((state) => state.updatePiece);
  const rotatePiece = useLabStore((state) => state.rotatePiece);
  const duplicatePiece = useLabStore((state) => state.duplicatePiece);
  const removePiece = useLabStore((state) => state.removePiece);
  const disconnectPiece = useLabStore((state) => state.disconnectPiece);
  const connectPieces = useLabStore((state) => state.connectPieces);
  const setStatus = useLabStore((state) => state.setStatus);
  const selected = pieces.find((piece) => piece.id === selectedId) ?? null;
  const metrics = useMemo(() => selected ? solidMetrics(selected.kind, selected.sides, selected.base, selected.height, selected) : null, [selected]);
  const [customKind, setCustomKind] = useState<'prism' | 'pyramid' | 'pyramidFrustum'>('prism');
  const [customSides, setCustomSides] = useState(7);
  const [manipulation, setManipulation] = useState<'observe' | 'move'>('observe');
  const cameraView = useCameraView();
  useEffect(() => { cameraView.fit(); }, [pieces.length, connections.length, cameraView.fit]);

  const linkedCount = selected ? connections.filter((connection) => connection.aId === selected.id || connection.bId === selected.id).length : 0;
  const groupCount = selected ? componentIds(selected.id, connections).size : 0;

  const left = (
    <>
      <PanelHeading eyebrow="拼搭" title="组合立体" />
      <Button className="mb-2 min-h-11 w-full" disabled={!pieces.length} onClick={()=>useLabStore.getState().openCompositeNet('solids')}>展开这组图形</Button>
      {selected && <p className="mb-3 text-caption leading-5 text-muted-foreground">当前组有 <span className="dake-number">{groupCount}</span> 个图形。</p>}
      <SolidAssemblyControls />
      {selected && (
        <details open className="mb-4 rounded-lg border border-border bg-secondary p-3">
          <summary className="min-h-8 cursor-pointer text-small font-medium text-secondary-foreground">尺寸与位置</summary>
          {(selected.kind === 'prism' || selected.kind === 'pyramid' || selected.kind==='pyramidFrustum') && (
            <label htmlFor="solid-sides" className="mb-2 block text-caption font-medium text-muted-foreground">底面边数
              <Input id="solid-sides" type="number" min={3} max={12} value={selected.sides} onChange={(event) => updatePiece(selected.id, { sides: Number(event.target.value) })} className="mt-1 h-11" />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <DimensionInput id="solid-base" label={selected.kind==='cuboid'?'长':isRoundSolid(selected.kind)?(isTruncatedSolid(selected.kind)?'下底半径':'半径'):(isTruncatedSolid(selected.kind)?'下底边长':'底边')} value={selected.base} min={isTruncatedSolid(selected.kind)?.2:.1} onChange={base=>updatePiece(selected.id,{base})}/>
            <DimensionInput id="solid-height" label="高" value={selected.height} onChange={height=>updatePiece(selected.id,{height})}/>
            {isTruncatedSolid(selected.kind)&&<DimensionInput id="solid-top-base" label={isRoundSolid(selected.kind)?'上底半径':'上底边长'} value={selected.topBase??1} max={selected.base-.1} onChange={topBase=>updatePiece(selected.id,{topBase})}/>}
            {selected.kind==='cuboid'&&<DimensionInput id="solid-width" label="宽" value={selected.width??selected.base} onChange={width=>updatePiece(selected.id,{width})}/>}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(['X', 'Y', 'Z'] as const).map((axis, index) => (
              <label key={axis} htmlFor={`solid-position-${axis.toLowerCase()}`} className="text-caption font-medium text-muted-foreground">位置 {axis}
                <Input id={`solid-position-${axis.toLowerCase()}`} type="number" min={-1000} max={1000} step="0.25" value={Number(selected.position[index].toFixed(2))} onChange={(event) => {
                  const position = [...selected.position] as [number, number, number]; position[index] = Number(event.target.value); updatePiece(selected.id, { position });
                }} className="mt-1 h-11" />
              </label>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => duplicatePiece(selected.id)}><Copy /> 复制</Button>
            <Button variant="outline" className="min-h-11" disabled={!linkedCount} onClick={() => disconnectPiece(selected.id)}><Link2Off /> 拆开</Button>
          </div>
          <Button variant="destructive" className="mt-2 min-h-11 w-full" onClick={() => removePiece(selected.id)}><Trash2 /> 删除图形</Button>
        </details>
      )}
      <details className="mb-4 rounded-lg border p-3"><summary className="min-h-8 cursor-pointer text-small font-medium">添加一个组合示例</summary><div className="mt-2 grid gap-2">{ASSEMBLY_EXAMPLES.map(example=><Button key={example.id} variant="outline" className="min-h-11" onClick={()=>{
        const state=useLabStore.getState();if(state.pieces.length+3>100){state.setStatus('图形数量接近上限，请移除几个图形。');return;}const created=makeAssemblyExample(example.id,`example-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        const offset=state.pieces.length?Math.max(...state.pieces.map(p=>p.position[0]+p.base+(p.width??0)))+5:0;
        created.pieces.forEach(p=>p.position[0]+=offset);
        useLabStore.setState({pieces:[...state.pieces,...created.pieces],connections:[...state.connections,...created.connections],selectedPiece:created.pieces[0].id,status:'已添加示例，可改尺寸或继续拼接。原作品已保留。'});
      }}>{example.label}</Button>)}</div></details>

      <div className="mt-5 border-t pt-4">
        <SectionLabel>自定义 3–12 边</SectionLabel>
        <div className="grid grid-cols-[1fr_72px] gap-2">
          <select aria-label="自定义图形类型" value={customKind} onChange={(event) => setCustomKind(event.target.value as 'prism' | 'pyramid' | 'pyramidFrustum')} className="min-h-11 rounded-lg border bg-card px-3 text-small">
            <option value="prism">棱柱</option><option value="pyramid">棱锥</option><option value="pyramidFrustum">棱台</option>
          </select>
          <Input type="number" min={3} max={12} value={customSides} onChange={(event) => setCustomSides(Math.min(12, Math.max(3, Number(event.target.value))))} className="h-11" aria-label="底面边数" />
        </div>
        <Button className="mt-2 min-h-11 w-full" onClick={() => addPiece(customKind, customSides)}><Plus /> 生成{customKind === 'prism' ? '棱柱' : customKind==='pyramidFrustum'?'棱台':'棱锥'}</Button>
      </div>


    </>
  );

  const center = (
    <>
      <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-3 pointer-events-none">
        <StatusPill><span className="font-semibold text-foreground">{cameraView.view.projection === 'orthographic' ? '正交' : '透视'}投影</span><span className="mx-2 text-muted-foreground">|</span><span className="dake-number">{connections.length}</span> 组磁吸连接</StatusPill>

      </div>
      {webglAvailable ? (
        <SolidScene pieces={pieces} connections={connections} selectedId={selectedId} view={cameraView.view} dragEnabled={manipulation === 'move'} onSelect={selectPiece} onUpdate={updatePiece} onConnect={connectPieces} onStatus={setStatus} onCapture={onCapture} />
      ) : (
        <div className="grid h-full min-h-0 place-items-center p-8 text-center"><div className="max-w-md rounded-lg border bg-card p-6"><Box className="mx-auto size-10 text-primary" /><h2 className="mt-3 text-title-s">无法显示立体图形</h2><p className="mt-2 text-small leading-6 text-muted-foreground">可以继续编辑尺寸、查看公式和保存项目。</p></div></div>
      )}
      {!pieces.length && <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="rounded-lg border border-dashed bg-card px-6 py-5 text-center"><Box className="mx-auto size-8 text-primary" /><p className="mt-2 font-medium">从上方添加第一个立体</p></div></div>}
      <output aria-live="polite" className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2"><StatusPill tone={connections.length ? 'success' : 'neutral'}><span className="dake-number">{pieces.length}</span> 个图形 · {connections.length ? '已建立磁吸连接' : '点“添加与拼接”选择连接面'}</StatusPill></output>
    </>
  );

  const right = (
    <>
      <PanelHeading eyebrow="数学信息" title={selected && metrics ? metrics.label : '选择一个立体'} description={selected ? `底边/半径 ${selected.base}，高 ${selected.height}` : '点击画布中的立体查看实时数据。'} />
      {metrics ? (
        <>
          <dl className="grid grid-cols-3 gap-2">
            <MetricCard label="面" value={metrics.faces} /><MetricCard label={selected && isRoundSolid(selected.kind) ? '圆周边界' : '棱'} value={metrics.edges} /><MetricCard label="顶点" value={metrics.vertices} />
          </dl>
          {(selected && isRoundSolid(selected.kind)) && <p className="mt-2 text-caption leading-5 text-muted-foreground">面数包含曲面；圆周边界不是多面体的直线棱。</p>}
          <dl className="mt-2 grid grid-cols-2 gap-2">
            <MetricCard label="底面积" value={metrics.baseArea.toFixed(2)} />
            <MetricCard label="侧面积" value={metrics.lateralArea.toFixed(2)} />
            <MetricCard label="表面积" value={metrics.exactSurface ?? metrics.surfaceArea.toFixed(2)} hint={metrics.exactSurface ? `≈ ${metrics.surfaceArea.toFixed(2)}` : undefined} />
            <MetricCard label="体积" value={metrics.exactVolume ?? metrics.volume.toFixed(2)} hint={metrics.exactVolume ? `≈ ${metrics.volume.toFixed(2)}` : undefined} />
          </dl>
        </>
      ) : <p className="rounded-lg border border-dashed p-4 text-center text-caption text-muted-foreground">还没有选中图形</p>}

      <div className="mt-5 border-t pt-4">
        <SectionLabel>场景对象</SectionLabel>
        <div className="max-h-56 space-y-1 overflow-auto">
          {pieces.map((piece, index) => <button key={piece.id} type="button" onClick={() => selectPiece(piece.id)} className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-small ${piece.id === selectedId ? 'bg-accent text-primary ring-1 ring-primary' : 'hover:bg-secondary'}`}><span><span className="dake-number">{index + 1}.</span> {solidLabel(piece.kind, piece.sides)}</span><span className="size-3 rounded-sm" style={{ backgroundColor: piece.color }} /></button>)}
        </div>
      </div>
      {selected && <div className="mt-5 rounded-lg border border-border bg-accent p-3 text-caption leading-5 text-accent-foreground"><p className="flex items-center gap-2 font-semibold"><Link2 className="size-4" />磁吸状态</p><p className="mt-1">{linkedCount ? `已连接 ${linkedCount} 个兼容平面。` : '拖动图形，让连接点靠近形状和尺寸相同的面。'}</p></div>}
      <Button variant="outline" className="mt-5 min-h-11 w-full" onClick={onExportPng} disabled={!webglAvailable || !pieces.length}>导出当前 3D 图片</Button>
    </>
  );

  return <WorkbenchLayout contextControls={<div className="shape-strip"><div className="shape-picker" aria-label="添加立体图形">{quickModels.map(model=><button key={`${model.kind}-${model.sides}`} onClick={()=>addPiece(model.kind,model.sides)}>＋ {model.label}</button>)}</div></div>} viewControls={<ViewToolbar {...cameraView} manipulation={manipulation} onManipulationChange={setManipulation} />} left={left} center={center} right={right} />;
}
