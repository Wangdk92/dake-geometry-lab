'use client';

import { useMemo } from 'react';
import { CheckCircle2, Copy, Grid3X3, Plus, RotateCcw, RotateCw, Trash2, TriangleAlert } from 'lucide-react';

import { TileCanvas } from '@/components/polygon-canvas';
import { MetricCard, PanelHeading, SectionLabel, StatusPill, WorkbenchLayout } from '@/components/workbench-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { canRegularTile, documentToSvg, interiorAngle, overlapTileIds, tilePoints, vertexClusters, type SvgFace } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';

export function TilingWorkbench({ onExportSvg }: { onExportSvg: (content: string, name: string) => void }) {
  const tiling = useLabStore((state) => state.tiling);
  const selectedId = useLabStore((state) => state.selectedTilingTile);
  const updateSettings = useLabStore((state) => state.updateTilingSettings);
  const addTile = useLabStore((state) => state.addTilingTile);
  const updateTile = useLabStore((state) => state.updateTilingTile);
  const removeTile = useLabStore((state) => state.removeTilingTile);
  const duplicateTile = useLabStore((state) => state.duplicateTilingTile);
  const clearTiling = useLabStore((state) => state.clearTiling);
  const loadTemplate = useLabStore((state) => state.loadTilingTemplate);
  const selectTile = useLabStore((state) => state.selectTilingTile);
  const selected = tiling.tiles.find((tile) => tile.id === selectedId);
  const overlaps = useMemo(() => overlapTileIds(tiling.tiles), [tiling.tiles]);
  const clusters = useMemo(() => vertexClusters(tiling.tiles, 7, overlaps), [tiling.tiles, overlaps]);
  const closedCount = clusters.filter((cluster) => cluster.status === 'closed').length;
  const gapCount = clusters.filter((cluster) => cluster.status === 'gap').length;
  const conflictCount = clusters.filter((cluster) => cluster.status === 'conflict').length;
  const inspectedSides = selected?.sides ?? tiling.selectedSides;
  const singleCanTile = canRegularTile(inspectedSides);
  const angle = interiorAngle(inspectedSides);
  const around = 360 / angle;
  const localValid = !overlaps.size && closedCount > 0 && conflictCount === 0;

  const left = (
    <>
      <PanelHeading eyebrow="平面实验" title="正多边形密铺" description="拖动多边形的等长边靠近后松手，边会自动磁吸对齐。" />
      <SectionLabel>添加正多边形</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <label htmlFor="tiling-sides" className="text-caption font-medium text-muted-foreground">边数 3–12
          <Input id="tiling-sides" type="number" min={3} max={12} value={tiling.selectedSides} onChange={(event) => updateSettings({ selectedSides: Number(event.target.value) })} className="mt-1 h-11" />
        </label>
        <label htmlFor="tiling-side" className="text-caption font-medium text-muted-foreground">边长 1–10
          <Input id="tiling-side" type="number" min={1} max={10} value={tiling.selectedSide} onChange={(event) => updateSettings({ selectedSide: Number(event.target.value) })} className="mt-1 h-11" />
        </label>
      </div>
      <Button className="mt-2 min-h-11 w-full" onClick={addTile}><Plus /> 添加正{tiling.selectedSides}边形</Button>

      {selected && (
        <div className="mt-4 rounded-lg border bg-secondary p-3">
          <p className="text-small font-medium">选中：正{selected.sides}边形</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => updateTile(selected.id, { rotation: selected.rotation - Math.PI / 12 }, false)}><RotateCcw /> -15°</Button>
            <Button variant="outline" className="min-h-11" onClick={() => updateTile(selected.id, { rotation: selected.rotation + Math.PI / 12 }, false)}><RotateCw /> +15°</Button>
            <Button variant="outline" className="min-h-11" onClick={() => duplicateTile(selected.id)}><Copy /> 复制</Button>
            <Button variant="destructive" className="min-h-11" onClick={() => removeTile(selected.id)}><Trash2 /> 删除</Button>
          </div>
        </div>
      )}

      <div className="mt-5 border-t pt-4">
        <SectionLabel>密铺起始示例</SectionLabel>
        <div className="grid grid-cols-3 gap-2">
          {([3, 4, 6] as const).map((sides) => <Button key={sides} variant="outline" className="min-h-12 flex-col gap-0.5" onClick={() => loadTemplate(sides)}><Grid3X3 /> <span className="text-caption">正<span className="dake-number">{sides}</span>边形</span></Button>)}
        </div>
      </div>

      <Button variant="ghost" className="mt-5 min-h-11 w-full text-muted-foreground" disabled={!tiling.tiles.length} onClick={() => { if (window.confirm('清空当前密铺画布吗？')) clearTiling(); }}>清空密铺画布</Button>
    </>
  );

  const center = (
    <>
      <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between pointer-events-none">
        <StatusPill tone={overlaps.size ? 'danger' : localValid ? 'success' : 'neutral'}>{overlaps.size ? `${overlaps.size} 个面片重叠` : localValid ? '当前图案局部满足密铺条件' : '拖动并磁吸等长边'}</StatusPill>
      </div>
      <TileCanvas tiles={tiling.tiles} selectedId={selectedId} overlaps={overlaps} clusters={clusters} ariaLabel="正多边形密铺编辑画布" onSelect={selectTile} onUpdate={updateTile} />
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2">
        <StatusPill tone="success">绿色节点 = 无缝 360°</StatusPill>
        {(gapCount > 0 || conflictCount > 0) && <StatusPill tone="warning">橙/红节点 = 缺口/冲突</StatusPill>}
      </div>
    </>
  );

  const faces: SvgFace[] = tiling.tiles.map((tile) => ({ id: tile.id, points: tilePoints(tile), color: tile.color }));
  const right = (
    <>
      <PanelHeading eyebrow="角度检查" title={`${selected ? '选中' : '待添加'}：正${inspectedSides}边形`} description="单一正多边形的严格边对边密铺，需要某个整数乘以内角正好等于 360°。" />
      <dl className="grid grid-cols-2 gap-2">
        <MetricCard label="单个内角" value={`${angle.toFixed(1)}°`} />
        <MetricCard label="360° 需要" value={Number.isInteger(around) ? `${around} 个` : around.toFixed(2)} />
        <MetricCard label="闭合顶点" value={closedCount} />
        <MetricCard label="面片数" value={tiling.tiles.length} />
      </dl>

      <div className={`mt-4 rounded-lg border p-3 text-caption leading-5 ${singleCanTile ? 'border-success/25 bg-success-wash text-success' : 'border-warning/25 bg-warning-wash text-warning'}`}>
        <p className="flex items-center gap-2 font-semibold">{singleCanTile ? <CheckCircle2 className="size-4" /> : <TriangleAlert className="size-4" />}{singleCanTile ? '可以单独密铺' : '不能单独严格密铺'}</p>
        <p className="mt-1">{singleCanTile ? `每个顶点放 ${around} 个正${inspectedSides}边形，内角和正好是 360°。` : `${around.toFixed(2)} 不是整数，单独使用时会留下缺口或发生重叠。`}</p>
      </div>

      <div className="mt-5 border-t pt-4">
        <SectionLabel>当前混合图案</SectionLabel>
        <div className="space-y-2 text-small">
          <div className="flex justify-between"><span className="text-muted-foreground">局部闭合</span><strong>{closedCount}</strong></div>
          <div className="flex justify-between"><span className="text-muted-foreground">角度缺口</span><strong className="text-warning">{gapCount}</strong></div>
          <div className="flex justify-between"><span className="text-muted-foreground">角度冲突</span><strong className="text-destructive">{conflictCount}</strong></div>
          <div className="flex justify-between"><span className="text-muted-foreground">重叠面片</span><strong className="text-destructive">{overlaps.size}</strong></div>
        </div>
        <p className="mt-3 text-caption leading-5 text-muted-foreground">检查相接顶点的角度和是否为 360°。</p>
      </div>

      <Button variant="outline" className="mt-5 min-h-11 w-full" disabled={!tiling.tiles.length} onClick={() => onExportSvg(documentToSvg('正多边形密铺', faces, [0, 0, 800, 600]), '正多边形密铺.svg')}>导出 SVG 密铺图</Button>
    </>
  );

  return <WorkbenchLayout actions={<Button className="h-11" onClick={addTile}><Plus />添加正{tiling.selectedSides}边形</Button>} left={left} center={center} right={right} />;
}
