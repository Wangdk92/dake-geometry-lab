'use client';
import {useLabStore} from '@/lib/store';
import {mainWorkbench} from '@/lib/workbench-navigation';
export function WorkbenchFlow(){
  const tool=useLabStore(s=>s.activeTool),source=useLabStore(s=>s.netSource);
  const question=useLabStore(s=>Boolean(s.net.polyhedron||s.net.photo));
  const count=useLabStore(s=>s.pieces.length),cubes=useLabStore(s=>s.cubes.length);
  const main=mainWorkbench(tool,source);
  const setTool=useLabStore(s=>s.setTool),open=useLabStore(s=>s.openCompositeNet);
  if(main==='tiling'||main==='matchsticks')return null;
  const single=tool==='nets'&&!source;
  return <div className="workbench-flow" aria-label="当前学习流程">
    {main==='solids'?<>
      <div className="flow-tabs" aria-label="立体图形模式">
        <button aria-pressed={single} onClick={()=>setTool('nets')}>单个立体</button>
        <button aria-pressed={!single} onClick={()=>setTool('solids')}>组合立体</button>
      </div>
      {single?<span className="flow-hint">{question?'题图 · 面棱点对应':'选形状 → 调尺寸 → 展开 / 折叠'}</span>:<div className="flow-steps" aria-label="组合操作步骤">
        <button aria-current={tool==='solids'?'step':undefined} onClick={()=>setTool('solids')}><span className="dake-number">1</span> · 拼搭组合</button><span>→</span>
        <button aria-current={tool==='nets'?'step':undefined} disabled={!count&&source!=='example'} onClick={()=>open(source==='example'?'example':'solids')}><span className="dake-number">2</span> · 展开组合</button>
      </div>}
    </>:<div className="flow-tabs" aria-label="单位方块模式">
      <button aria-pressed={tool==='cubes'} onClick={()=>setTool('cubes')}>方块搭建</button>
      <button aria-pressed={source==='cubes'} disabled={!cubes} onClick={()=>open('cubes')}>展开这组方块</button>
      <button aria-pressed={tool==='soma'} onClick={()=>setTool('soma')}>立体七巧板</button>
    </div>}
  </div>;
}
