'use client';
export function DepthControls({transparent,hiddenEdges,onTransparent,onHiddenEdges}:{transparent:boolean;hiddenEdges:boolean;onTransparent:(value:boolean)=>void;onHiddenEdges:(value:boolean)=>void}) {
  return <div className="depth-controls">
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={transparent} onClick={()=>onTransparent(!transparent)}>{transparent?'半透明：开':'半透明：关'}</button>
      <button type="button" aria-pressed={hiddenEdges} onClick={()=>onHiddenEdges(!hiddenEdges)}>{hiddenEdges?'遮挡虚线：开':'遮挡虚线：关'}</button>
    </div>
    <p><span className="edge-sample"/>可见边 <span className="edge-sample hidden-edge"/>遮挡边 · 面的颜色在折叠中保持对应</p>
  </div>;
}
