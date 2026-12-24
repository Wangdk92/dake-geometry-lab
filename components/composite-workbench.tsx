'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Vector3} from 'three';
import {Pause,Play,ArrowLeft,Download} from 'lucide-react';
import {useLabStore} from '@/lib/store';
import {componentIds,faceSnap} from '@/lib/solid-geometry';
import {isRoundSolid,documentToSvg,pointsString,solidLabel,type PieceInstance} from '@/lib/geometry';
import type {CompositeResult} from '@/lib/composite-nets';
import {NetPreviewScene} from './lab-scenes';
import {useCameraView,ViewToolbar} from './camera-controls';
import {DepthControls} from './depth-controls';
import {WorkbenchLayout,PanelHeading,MetricCard,SectionLabel} from './workbench-layout';
import {Button} from './ui/button';

import {RoundCompositeWorkbench} from './round-composite-workbench';
import CompositeNetWorker from '@/lib/composite-net-worker?worker';

function examplePieces():PieceInstance[] {
  const body:PieceInstance={id:'body',kind:'prism',sides:4,base:2,height:3,position:[0,0,0],quaternion:[0,0,0,1],color:'#3b82f6'};
  const cap:PieceInstance={...body,id:'top',kind:'pyramid',height:2};
  return [body,...(['top','bottom'] as const).map(id=>{const pose=faceSnap(cap,'bottom',body,id)!;return {...cap,id,position:pose.position,quaternion:pose.quaternion};})];
}
export function CompositeWorkbench({webglAvailable,onCapture,onExportSvg}:{webglAvailable:boolean;onCapture:(canvas:HTMLCanvasElement|null)=>void;onExportSvg:(content:string,name:string)=>void}) {
  const source=useLabStore(s=>s.netSource),cubes=useLabStore(s=>s.cubes),pieces=useLabStore(s=>s.pieces),connections=useLabStore(s=>s.connections),selected=useLabStore(s=>s.selectedPiece);
  const [result,setResult]=useState<CompositeResult|null>(null),[index,setIndex]=useState(0),[progress,setProgress]=useState(1),[destination,setDestination]=useState<0|1|null>(null);
  const [pane,setPane]=useState<'net'|'preview'>('preview'),[transparent,setTransparent]=useState(false),[hiddenEdges,setHiddenEdges]=useState(true),[selectedFace,setSelectedFace]=useState<string|null>(null);
  const [duration,setDuration]=useState(10000);
  const progressRef=useRef(1);progressRef.current=progress;
  const camera=useCameraView({preset:'free',projection:'orthographic',revision:0});
  const groups=useMemo(()=>{
    const seen=new Set<string>();
    return pieces.flatMap(piece=>{
      if(seen.has(piece.id))return [];
      const ids=componentIds(piece.id,connections);
      ids.forEach(id=>seen.add(id));
      return [pieces.filter(p=>ids.has(p.id))];
    });
  },[pieces,connections]);
  const group=useMemo(()=>{
    if(source==='example')return examplePieces();
    return groups.find(g=>g.some(p=>p.id===selected)) ?? [...groups].sort((a,b)=>b.length-a.length)[0] ?? [];
  },[groups,selected,source]);
  const hasCurves=source!=='cubes'&&group.some(p=>isRoundSolid(p.kind));
  useEffect(()=>{
    if(hasCurves)return;
    setResult(null);setIndex(0);setProgress(1);setDestination(null);setSelectedFace(null);
    let worker:Worker;
    try {worker=new CompositeNetWorker();}
    catch {setResult({nets:[],faceCount:0,removedFaces:0,message:'浏览器未能启动组合计算，请重新打开本站。原拼搭作品已保留。'});return;}
    worker.onmessage=event=>{
      const data=event.data;
      // Structured clone intentionally strips Three.js prototypes.
      data.nets.forEach((net:any)=>net.panels.forEach((p:any)=>{p.flatPosition=new Vector3(...p.flatPosition);p.hinge=new Vector3(...p.hinge);p.axis=new Vector3(...p.axis);p.joins.forEach((j:any)=>j.endpoints=j.endpoints.map((v:number[])=>new Vector3(...v)));}));
      setResult(data);
    };
    worker.onerror=()=>setResult({nets:[],faceCount:0,removedFaces:0,message:'组合计算暂时未完成，请重新进入；原拼搭作品已保留。'});
    worker.postMessage(source==='cubes'?{cubes}:{pieces:group});
    return()=>worker.terminate();
  },[source,cubes,group,hasCurves]);
  useEffect(()=>{
    if(destination===null)return;
    const from=progressRef.current,start=performance.now(),time=Math.max(500,Math.abs(destination-from)*duration),reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame=0;
    const animate=(now:number)=>{const t=reduced?1:Math.min(1,(now-start)/time);setProgress(from+(destination-from)*(.5-.5*Math.cos(Math.PI*t)));if(t===1)setDestination(null);else frame=requestAnimationFrame(animate);};
    frame=requestAnimationFrame(animate);return()=>cancelAnimationFrame(frame);
  },[destination,duration]);
  const net=result?.nets[index],name=source==='cubes'?'我的方块组合':source==='example'?'四棱柱＋上下四棱锥':'我的立体组合';
  const back=()=>useLabStore.getState().setTool(source==='cubes'?'cubes':'solids');
  const left=<>
    <PanelHeading eyebrow="整组展开" title={name} description="贴合在里面的面不展开，只打开组合的外表面。"/>

    <Button variant="outline" className="mb-3 min-h-11 w-full" onClick={back}><ArrowLeft/>{source==='example'?'去拼搭自己的组合':'回到拼搭继续编辑'}</Button>
    {source==='solids'&&<div className="mb-4">
      <SectionLabel>选择要展开的一组</SectionLabel>
      <div className="space-y-2">{groups.map((g,i)=><button key={g[0].id} className="composite-group-option" aria-pressed={group===g} onClick={()=>useLabStore.getState().selectPiece(g[0].id)}><strong>第 <span className="dake-number">{i+1}</span> 组 · <span className="dake-number">{g.length}</span> 个图形</strong><span>{g.map(p=>solidLabel(p.kind,p.sides)).join(' ＋ ')}</span></button>)}</div>
      <p className="mt-2 text-caption leading-5 text-muted-foreground">以贴面相连的图形为一组。</p>
    </div>}
    <SectionLabel>{name}</SectionLabel>
    <p role="status" className="mb-4 text-small leading-6 text-muted-foreground">{result?.message??'正在检查外表面、生成展开方案…'}</p>
    {!!result?.nets.length&&<div className="grid grid-cols-2 gap-2">{result.nets.map((n,i)=><button key={i} className="net-layout-option" aria-pressed={index===i} onClick={()=>{setDestination(null);setIndex(i);setProgress(1);setSelectedFace(null);}}><svg className="net-thumbnail" viewBox={n.viewBox.join(' ')}>{n.faces.map(f=><polygon key={f.id} points={pointsString(f.points!)} fill={f.color} stroke="var(--ink-1)" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}</svg>展开方案 <span className="dake-number">{i+1}</span></button>)}</div>}
    <div className="mt-4 rounded-lg bg-secondary p-3 text-small leading-6 text-muted-foreground">支持完整平面贴合的方块、长方体、棱柱、棱锥和棱台；最多 54 片外表面。棱锥的斜边、组合的凹角都按真实尺寸折回。这里保留了方块的单位格线。</div>
    <p className="mt-3 text-caption leading-5 text-muted-foreground">仅列出找到并通过检查的方案，不穷举所有展开方式。可暂停、倒放，并拖动滑杆逐步观察边角怎样合拢。</p>
  </>;
  const right=<><PanelHeading eyebrow="组合数据" title={name}/><dl className="grid grid-cols-2 gap-2"><MetricCard label="外表面片" value={result?.faceCount??'—'}/><MetricCard label="去掉内部面" value={result?.removedFaces??'—'}/><MetricCard label="展开方案" value={result?.nets.length??'—'}/><MetricCard label="折叠进度" value={`${Math.round(progress*100)}%`}/></dl><Button className="mt-4 min-h-11 w-full" disabled={!net} onClick={()=>net&&onExportSvg(documentToSvg(`${name}展开图`,net.faces,net.viewBox),`${name}-展开方案${index+1}.svg`)}><Download/>导出组合展开图</Button></>;
  const center=<div className="composite-stage">
    <div className="fold-pane-switch"><button aria-pressed={pane==='net'} onClick={()=>setPane('net')}>二维展开</button><button aria-pressed={pane==='preview'} onClick={()=>setPane('preview')}>三维折叠</button></div>
    <div className={`composite-paper ${pane==='net'?'pane-active':''}`}>
      {net?<svg viewBox={net.viewBox.join(' ')} aria-label="组合外表面展开图" className="h-full w-full p-8">{net.faces.map((f,i)=><polygon key={f.id} points={pointsString(f.points!)} fill={f.color} stroke={selectedFace===f.id?'var(--action-deep)':'var(--ink-1)'} strokeWidth={selectedFace===f.id?4:1.7} vectorEffect="non-scaling-stroke" tabIndex={0} role="button" aria-label={`追踪第 ${i+1} 个面片`} aria-pressed={selectedFace===f.id} onClick={()=>setSelectedFace(f.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedFace(f.id);}}}/>)}</svg>:<div className="grid h-full place-items-center p-8 text-center text-small">{result?.message??'正在计算展开方案…'}</div>}
    </div>
    <div className={`composite-preview ${pane==='preview'?'pane-active':''}`}>
      <div className="fold-render">{net&&webglAvailable?<NetPreviewScene target="cube" sides={4} base={1} height={1} progress={progress} panels={net.panels} view={camera.view} transparent={transparent} hiddenEdges={hiddenEdges} selectedFaceId={selectedFace} onSelectFace={setSelectedFace} onCapture={onCapture}/>:<div className="grid h-full place-items-center p-8 text-center text-small">{net?'当前设备无法开启 3D；可切换二维展开查看。':result?.message??'正在生成组合…'}</div>}</div>
      <div className="fold-controls">
        <DepthControls transparent={transparent} hiddenEdges={hiddenEdges} onTransparent={setTransparent} onHiddenEdges={setHiddenEdges}/>
        <div className="mb-2 flex items-center justify-between text-small"><span>折叠 {Math.round(progress*100)}%</span><select aria-label="组合折叠速度" value={duration} onChange={e=>setDuration(Number(e.target.value))}><option value={10000}>慢速 · 10 秒</option><option value={15000}>更慢 · 15 秒</option></select></div>
        <div className="flex items-center gap-2"><Button variant="outline" disabled={!net||progress===0} onClick={()=>setDestination(0)}><Play/>展开</Button><Button variant="outline" disabled={!net||progress===1} onClick={()=>setDestination(1)}><Play/>折叠</Button>{destination!==null&&<Button variant="outline" aria-label="暂停组合折叠" onClick={()=>setDestination(null)}><Pause/></Button>}<input aria-label="组合折叠进度" type="range" min="0" max="100" step="1" disabled={!net} value={Math.round(progress*100)} onChange={e=>{setDestination(null);setProgress(Number(e.target.value)/100);}} className="min-w-0 flex-1"/></div>
      </div>
    </div>
  </div>;
  if(hasCurves)return <RoundCompositeWorkbench group={group} groups={groups} webglAvailable={webglAvailable} onCapture={onCapture} onExportSvg={onExportSvg}/>;
  return <WorkbenchLayout busy={destination!==null} left={left} right={right} center={center} viewControls={<ViewToolbar {...camera} setView={next=>{camera.setView(next);setPane('preview');}}/>}/>;
}
