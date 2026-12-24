'use client';

import { useLabStore } from '@/lib/store';
import { Button } from './ui/button';

/** All entry points use the saved workspace, never a substitute demonstration. */
export function NetSourceControls() {
  const source = useLabStore(s => s.netSource);
  const pieces = useLabStore(s => s.pieces);
  const cubes = useLabStore(s => s.cubes);
  const open = (next: 'solids' | 'cubes') => {
    const store = useLabStore.getState();
    if (next === 'solids' && !pieces.length) { store.setTool('solids'); return; }
    if (next === 'cubes' && !cubes.length) { store.setTool('cubes'); return; }
    store.openCompositeNet(next);
  };
  return <div className="net-source-controls">
    <p className="section-label">展开什么？</p>
    <div className="net-source-options">
      <button aria-pressed={source === null} onClick={() => useLabStore.getState().setTool('nets')}>单个立体</button>
      <button aria-pressed={source === 'solids'} onClick={() => open('solids')}>我的立体组合<span>{pieces.length ? `${pieces.length} 个图形` : '去拼搭'}</span></button>
      <button aria-pressed={source === 'cubes'} onClick={() => open('cubes')}>我的方块组合<span>{cubes.length ? `${cubes.length} 个方块` : '去拼搭'}</span></button>
    </div>
    <Button variant="outline" className="mt-2 min-h-11 w-full" onClick={() => useLabStore.getState().setTool('solids')}>自由拼搭立体 →</Button>
  </div>;
}
