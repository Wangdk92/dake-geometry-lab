'use client';

import { useEffect, useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import { Button } from './ui/button';
import { useLabStore } from '@/lib/store';
import { solidLabel, type PieceInstance } from '@/lib/geometry';
import { componentIds, connectorsFor } from '@/lib/solid-geometry';

function faceLabel(id: string, piece: PieceInstance) {
  if (id === 'top') return '上底面';
  if (id === 'bottom') return piece.kind === 'pyramid' || piece.kind === 'cone' ? '底面' : '下底面';
  return `侧面 ${Number(id.slice(5)) + 1}`;
}

export function SolidAssemblyControls() {
  const pieces = useLabStore(s => s.pieces);
  const connections = useLabStore(s => s.connections);
  const selectedId = useLabStore(s => s.selectedPiece);
  const selected = pieces.find(p => p.id === selectedId);
  const [targetId, setTargetId] = useState('');
  const [pairId, setPairId] = useState('');
  const [feedback, setFeedback] = useState('');
  useEffect(() => { setFeedback(''); }, [selectedId, selected?.kind, selected?.sides, selected?.base, selected?.height, selected?.topBase, selected?.width]);
  const group = useMemo(() => componentIds(selectedId ?? '', connections), [selectedId, connections]);
  const targets = pieces.filter(p => !group.has(p.id));
  const target = targets.find(p => p.id === targetId) ?? targets[0];
  const pairs = useMemo(() => {
    if (!selected || !target) return [];
    const occupied = new Set(connections.flatMap(c => [`${c.aId}:${c.aFace}`, `${c.bId}:${c.bFace}`]));
    const movingFaces = connectorsFor(selected).filter(f => !occupied.has(`${selected.id}:${f.id}`));
    const targetFaces = connectorsFor(target).filter(f => !occupied.has(`${target.id}:${f.id}`));
    targetFaces.sort((a, b) => (a.id === 'top' ? -1 : b.id === 'top' ? 1 : 0));
    return movingFaces.flatMap(a => targetFaces.filter(b => a.signature === b.signature).map(b => ({ id: `${a.id}:${b.id}`, moving: a.id, target: b.id })));
  }, [selected, target, connections]);
  const pair = pairs.find(p => p.id === pairId) ?? pairs[0];
  if (!pieces.length) return null;

  return <div className="assembly-controls">
    <label htmlFor="assembly-selected"><span className="dake-number">1</span> · 选择要移动的图形</label>
    <select id="assembly-selected" value={selectedId ?? ''} onChange={e => { useLabStore.getState().selectPiece(e.target.value); setPairId(''); setFeedback(''); }}>
      <option value="" disabled>点选一个图形</option>
      {pieces.map((p, i) => <option key={p.id} value={p.id}>{i + 1}. {solidLabel(p.kind, p.sides)}</option>)}
    </select>
    {selected && <>
      {target ? <>
        <label htmlFor="assembly-target"><span className="dake-number">2</span> · 选择目标图形</label>
        <select id="assembly-target" value={target.id} onChange={e => { setTargetId(e.target.value); setPairId(''); setFeedback(''); }}>
          {targets.map(p => <option key={p.id} value={p.id}>{pieces.indexOf(p) + 1}. {solidLabel(p.kind, p.sides)}</option>)}
        </select>
        <label htmlFor="assembly-faces">3 · 选择贴合的面</label>
        <select id="assembly-faces" value={pair?.id ?? ''} disabled={!pair} onChange={e => { setPairId(e.target.value); setFeedback(''); }}>
          {!pair && <option value="">没有尺寸相同的空闲面</option>}
          {pairs.map(p => <option key={p.id} value={p.id}>我的{faceLabel(p.moving, selected)} → 目标{faceLabel(p.target, target)}</option>)}
        </select>
        <Button className="mt-3 min-h-11 w-full" disabled={!pair} onClick={() => {
          if (pair && useLabStore.getState().snapPieces(selected.id, target.id, pair.moving, pair.target)) setPairId('');
          setFeedback(useLabStore.getState().status);
        }}><Link2 />按选定面拼接</Button>
        {!pair && <p>请调整底边或高度，使两个连接面相同，或换一个目标图形。</p>}
      </> : <p>{group.size > 1 ? `这 ${group.size} 个图形已连成一组。可以继续拼搭或展开。` : '添加另一个图形后，点选连接面拼搭。'}</p>}
      {feedback && <p role="status" className="assembly-feedback">{feedback}</p>}
    </>}
  </div>;
}
