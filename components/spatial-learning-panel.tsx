'use client';

import { useMemo, useState } from 'react';
import { BookOpen, Eye, Layers3, Scan } from 'lucide-react';
import type { CubeCell } from '@/lib/geometry';
import { analyzeCubeLearning, projectCubes, type CubeProjection, type LearningView } from '@/lib/spatial-learning';
import { Button } from '@/components/ui/button';

const VIEWS: { id: LearningView; label: string; axes: string }[] = [
  { id: 'front', label: '主视图', axes: '横向 X · 纵向 Y' },
  { id: 'left', label: '左视图', axes: '横向 Z · 纵向 Y' },
  { id: 'top', label: '顶视图', axes: '横向 X · 上方为 −Z' },
];

function ProjectionGrid({ projection, numbers }: { projection: CubeProjection; numbers: boolean }) {
  const bounds = projection.bounds;
  if (!bounds) return <div className="grid h-24 place-items-center text-caption text-muted-foreground">暂无方块</div>;
  const width = bounds.maxU - bounds.minU + 1;
  const height = bounds.maxV - bounds.minV + 1;
  // Sparse constructions keep their true spacing. No giant array of empty cells.
  const cellSize = 28;
  const padding = 3;
  const tooDenseForNumbers = Math.max(width, height) > 12;
  return <svg viewBox={`0 0 ${width * cellSize + padding * 2} ${height * cellSize + padding * 2}`} className="h-24 w-full" role="img" aria-label={`${VIEWS.find((view) => view.id === projection.view)?.label}轮廓，${projection.visibleCount} 格`}>
    {projection.cells.map((cell) => {
      const x = (cell.u - bounds.minU) * cellSize + padding;
      const y = (bounds.maxV - cell.v) * cellSize + padding;
      return <g key={`${cell.u},${cell.v}`}>
        <title>{numbers ? `此视线有 ${cell.count} 个方块，遮住 ${cell.count - 1} 个` : '想一想：这条视线后面还藏着方块吗？'}</title>
        <rect x={x} y={y} width={cellSize} height={cellSize} fill="var(--action-wash)" stroke="var(--brand)" strokeWidth={1.5} />
        {numbers && !tooDenseForNumbers && <text x={x + cellSize / 2} y={y + cellSize / 2} dominantBaseline="central" textAnchor="middle" className="dake-number" fill="var(--action-deep)" fontSize={13}>{cell.count}</text>}
      </g>;
    })}
  </svg>;
}

export function SpatialLearningPanel({ cubes, selectedLayer, onLayer, onView, busy = false }: {
  cubes: CubeCell[];
  selectedLayer: number | null;
  onLayer: (layer: number | null) => void;
  onView: (view: LearningView) => void;
  busy?: boolean;
}) {
  const [lesson, setLesson] = useState<'views' | 'layers' | 'surface'>('views');
  const [showCounts, setShowCounts] = useState(false);
  const [showSurface, setShowSurface] = useState(false);
  const analysis = useMemo(() => analyzeCubeLearning(cubes), [cubes]);
  const projections = useMemo(() => VIEWS.map((view) => projectCubes(cubes, view.id)), [cubes]);

  return <section aria-label="空间小课堂" className="mb-5 border-t border-border pt-4">
    <h3 className="flex items-center gap-2 text-lead font-semibold text-foreground"><BookOpen className="size-4 text-primary" />空间小课堂</h3>
    <div aria-label="选择学习内容" className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-card p-1 ring-1 ring-border">
      {([{ id: 'views', label: '三视图', icon: Scan }, { id: 'layers', label: '分层数', icon: Layers3 }, { id: 'surface', label: '表面积', icon: Eye }] as const).map((item) => <button key={item.id} type="button" aria-pressed={lesson === item.id} onClick={() => setLesson(item.id)} className={`flex min-h-10 items-center justify-center gap-1 rounded-lg text-caption font-medium ${lesson === item.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-secondary'}`}><item.icon className="size-3.5" />{item.label}</button>)}
    </div>

    {lesson === 'views' && <div className="mt-3">
      <p className="text-caption leading-5 text-muted-foreground">每张图都是沿一个方向看过去的轮廓，按不透明、正交观察计数。点图，合拢各层、关闭半透明，让大画布转到同一方向。</p>
      <div className="mt-3 space-y-2">
        {projections.map((projection, index) => <button key={projection.view} type="button" disabled={busy} onClick={() => onView(projection.view)} aria-label={`在大画布观察${VIEWS[index].label}`} className="w-full rounded-lg border border-border bg-card p-2 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60">
          <div className="mb-2 flex items-center justify-between gap-2 text-caption"><span className="font-semibold text-secondary-foreground">{VIEWS[index].label}</span><span className="text-muted-foreground"><span className="dake-number">{projection.visibleCount}</span> 格</span></div>
          <ProjectionGrid projection={projection} numbers={showCounts} />
          {showCounts && <p className="mt-2 text-center text-caption leading-5 text-primary">{analysis.count} 个 − 看到 {projection.visibleCount} 个 = 遮住 {projection.hiddenCount} 个</p>}
          <p className="mt-1 text-center text-caption text-muted-foreground">{VIEWS[index].axes}</p>
        </button>)}
      </div>
      <Button variant={showCounts ? 'secondary' : 'outline'} className="mt-3 min-h-10 w-full text-caption" aria-pressed={showCounts} onClick={() => setShowCounts((value) => !value)}>{showCounts ? '隐藏计数，先自己想一想' : '揭示每条视线有几个方块'}</Button>
      {showCounts && <p className="mt-2 text-caption leading-5 text-muted-foreground">格内数字是沿这条视线的实际方块数，不是高度；跨度超过 12 格时省略数字，避免挤在一起。</p>}
      <p className="mt-2 text-caption leading-5 text-muted-foreground">想一想：轮廓看不见前后遮挡的数量。即使三张轮廓相同，也可能是不同的立体。</p>
    </div>}

    {lesson === 'layers' && <div className="mt-3">
      <p className="text-caption leading-5 text-muted-foreground">从最低的一层往上数，每个方块只数一次。点一层，在大画布里拉开看看。</p>
      <div className="mt-3 max-h-64 space-y-1 overflow-auto">
        {[...analysis.layers].reverse().map((layer) => <button key={layer.y} type="button" disabled={busy || !layer.count} aria-pressed={selectedLayer === layer.y} onClick={() => onLayer(layer.y)} className={`flex min-h-10 w-full items-center justify-between rounded-lg border px-3 text-caption ${selectedLayer === layer.y ? 'border-primary bg-accent text-accent-foreground' : 'border-border bg-card text-secondary-foreground hover:border-primary'} disabled:opacity-50`}>
          <span>第 {layer.number} 层 <span className="dake-number text-caption text-muted-foreground">Y={layer.y}</span></span><span className="font-semibold">{layer.count} 个{layer.count === 0 ? '（空层）' : ''}</span>
        </button>)}
      </div>
      <p className="mt-3 break-words rounded-lg bg-card p-3 text-small font-semibold text-accent-foreground">{analysis.layers.length ? `${analysis.layers.map((layer) => layer.count).join(' + ')} = ${analysis.count} 个` : '添加方块后，一起分层数。'}</p>
      <Button variant="outline" className="mt-2 min-h-10 w-full text-caption" disabled={busy} onClick={() => onLayer(null)}>合拢，显示全部层</Button>
      <p className="mt-2 text-caption leading-5 text-muted-foreground">{analysis.canCountByCommonBaseHeight ? '如果每一柱都从同一底层连续堆起，也可以把每柱的高度相加。' : '这个图形有空隙或起点不同的柱子，不能把“最高到第几层”直接当作方块数。'} 直接分层相加，不会漏掉被挡住的方块。</p>
    </div>}

    {lesson === 'surface' && <div className="mt-3">
      <p className="text-caption leading-5 text-muted-foreground">一个小正方体有 6 个面。每有一对方块贴合，就藏起 2 个面。</p>
      <div className="mt-3 space-y-2 rounded-lg bg-card p-3 text-caption leading-6 text-muted-foreground">
        <p>先分开数：{analysis.count} × 6 = <strong className="text-foreground">{analysis.separateSurfaceArea}</strong> 个小面</p>
        <p>实际贴合：<strong className="text-foreground">{analysis.touchingPairs}</strong> 对（只在棱或顶点碰到不算）</p>
        <p>藏起的面：{analysis.touchingPairs} × 2 = <strong className="text-foreground">{analysis.removedSurfaceArea}</strong> 个小面</p>
      </div>
      <Button variant={showSurface ? 'secondary' : 'outline'} className="mt-3 min-h-10 w-full text-caption" aria-pressed={showSurface} onClick={() => setShowSurface((value) => !value)}>{showSurface ? '收起计算结果' : '我算好了，核对结果'}</Button>
      {showSurface && <p className="mt-3 rounded-lg bg-accent p-3 text-small font-semibold leading-6 text-accent-foreground">6 × {analysis.count} − 2 × {analysis.touchingPairs}<br />= {analysis.surfaceArea} 平方单位</p>}
      <p className="mt-2 text-caption leading-5 text-muted-foreground">这里算所有没有贴住另一个方块的面，包括底面和封闭空腔的内壁。如果题目只给外壳涂色，或不涂底面，要按题意另算。</p>
    </div>}
  </section>;
}
