'use client';
import {useMemo,useState} from 'react';
import {useLabStore} from '@/lib/store';
import {roundCompositeSheets,roundCompositeSvg} from '@/lib/round-composite';
import {pointsString,type PieceInstance} from '@/lib/geometry';
import {useCameraView,ViewToolbar} from './camera-controls';
import {SolidScene} from './lab-scenes';
import {WorkbenchLayout,PanelHeading,MetricCard,SectionLabel} from './workbench-layout';
import {Button} from './ui/button';

export function RoundCompositeWorkbench({group,groups,webglAvailable,onCapture,onExportSvg}:{group:PieceInstance[];groups:PieceInstance[][];webglAvailable:boolean;onCapture:(canvas:HTMLCanvasElement|null)=>void;onExportSvg:(content:string,name:string)=>void}){
  const [variant,setVariant]=useState(0),[pane,setPane]=useState<'net'|'preview'>('net');
  const selected=useLabStore(s=>s.selectedPiece),select=useLabStore(s=>s.selectPiece),connections=useLabStore(s=>s.connections);
  const camera=useCameraView();
  const result=useMemo(()=>{try{return {data:roundCompositeSheets(group,variant),error:''};}catch(error){return {data:null,error:error instanceof Error?error.message:'无法展开这组图形'};}},[group,variant]);
  const data=result.data;
  const left=<><PanelHeading eyebrow="组合展开" title="沿圆周接缝分片展开" description="剪开圆周接缝，各段曲面分别铺平；内部贴合的圆面会自动去掉。"/>
    <SectionLabel>选择一组</SectionLabel><div className="space-y-2">{groups.map((g,i)=><button className="composite-group-option" key={g[0].id} aria-pressed={group===g} onClick={()=>select(g[0].id)}>第 <span className="dake-number">{i+1}</span> 组 · <span className="dake-number">{g.length}</span> 个图形</button>)}</div>
    <SectionLabel>展开方式</SectionLabel><div className="grid gap-2">{['居中剪开','错位连接 A','错位连接 B'].map((label,i)=><button key={i} className="net-layout-option" aria-pressed={variant===i} onClick={()=>setVariant(i)}>{label}</button>)}</div>
    <p className="mt-3 text-small leading-6 text-muted-foreground">图中每种颜色对应一个部件，各片使用相同长度比例。分片展开不会把内部接触面算作外表面。</p>
    <Button variant="outline" className="mt-3 min-h-11 w-full" onClick={()=>useLabStore.getState().setTool('solids')}>回到拼搭继续编辑</Button>
  </>;
  const right=<><PanelHeading eyebrow="组合数据" title="外表面"/><dl className="grid grid-cols-2 gap-2"><MetricCard label="外表面片" value={data?.faceCount??'—'}/><MetricCard label="去掉内部面" value={data?.removedFaces??'—'}/><MetricCard label="表面积" value={data?.surfaceArea.toFixed(3)??'—'}/></dl><Button className="mt-4 min-h-11 w-full" disabled={!data} onClick={()=>data&&onExportSvg(roundCompositeSvg(data),'曲面组合-外表面展开.svg')}>导出组合展开图</Button></>;
  const center=<div className="composite-stage round-composite-stage">
    <div className="fold-pane-switch"><button aria-pressed={pane==='net'} onClick={()=>setPane('net')}>外表面展开</button><button aria-pressed={pane==='preview'} onClick={()=>setPane('preview')}>组合立体</button></div>
    <div className={`composite-paper round-sheets ${pane==='net'?'pane-active':''}`}>
      <p className="round-sheet-intro">沿圆周剪开 · 分片展开 · 内部面不显示</p>
      {data?data.sheets.map(s=><section key={s.piece.id} className="round-sheet"><h3><span aria-hidden="true" className="mr-2 inline-block size-3 rounded-sm" style={{backgroundColor:s.piece.color}}/>{s.label}</h3><svg aria-label={`${s.label}外表面展开`} viewBox={s.layout.viewBox.join(' ')} style={{width:s.layout.viewBox[2]*s.scale,height:s.layout.viewBox[3]*s.scale}}>{s.layout.faces.map(f=>f.circle?<circle key={f.id} cx={f.circle.cx} cy={f.circle.cy} r={f.circle.r} fill={f.color} stroke="var(--ink-1)" vectorEffect="non-scaling-stroke"/>:f.path?<path key={f.id} d={f.path} fill={f.color} stroke="var(--ink-1)" vectorEffect="non-scaling-stroke"/>:<polygon key={f.id} points={pointsString(f.points!)} fill={f.color} stroke="var(--ink-1)" vectorEffect="non-scaling-stroke"/>)}</svg></section>):<p role="alert">{result.error}</p>}
    </div>
    <div className={`composite-preview ${pane==='preview'?'pane-active':''}`}>
      {webglAvailable?<SolidScene pieces={group} connections={connections.filter(c=>group.some(p=>p.id===c.aId))} selectedId={selected} view={camera.view} dragEnabled={false} onSelect={select} onUpdate={()=>{}} onConnect={()=>{}} onStatus={()=>{}} onCapture={onCapture}/>:<p className="m-auto p-8 text-center text-small">当前设备无法开启 3D；外表面展开图仍可查看。</p>}
    </div>
  </div>;
  return <WorkbenchLayout left={left} right={right} center={center} viewControls={<ViewToolbar {...camera} setView={next=>{camera.setView(next);setPane('preview');}}/>}/>;
}
