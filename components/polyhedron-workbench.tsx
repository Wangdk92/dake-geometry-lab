'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Vector3} from 'three';
import {Pause,Play,Download} from 'lucide-react';
import {useLabStore} from '@/lib/store';
import {documentToSvg,pointsString} from '@/lib/geometry';
import type {CompositeResult} from '@/lib/composite-nets';
import {problemFaceLabels,problemDisplayLabels,problemEdgeQuestions,polyhedronSurface} from '@/lib/polyhedron-problem';
import type {PolyhedronData} from '@/lib/polyhedron-data';
import {ALL_NET_LABELS,NO_NET_LABELS,labelKindsPresent,enabledLabelKinds,polygonSvgMarkers,netLabelsToSvg,type NetLabelOptions} from '@/lib/net-labels';
import type {TrackedFeature} from '@/lib/question-geometry';
import {NetPreviewScene} from './lab-scenes';
import {useCameraView,ViewToolbar} from './camera-controls';
import {DepthControls} from './depth-controls';
import {WorkbenchLayout,PanelHeading,MetricCard} from './workbench-layout';
import {NetSvgFeature,NetSvgLabels} from './net-labels';
import {QuestionInspector} from './question-inspector';
import {Button} from './ui/button';
import {Slider} from './ui/slider';
import {LabelControls} from './label-controls';
import CompositeNetWorker from '@/lib/composite-net-worker?worker';

export function PolyhedronWorkbench({data,webglAvailable,onCapture,onExportSvg}:{data:PolyhedronData;webglAvailable:boolean;onCapture:(canvas:HTMLCanvasElement|null)=>void;onExportSvg:(content:string,name:string)=>void}){
  const saved=useLabStore(s=>s.net),update=useLabStore(s=>s.updateNet);
  const question=Boolean(saved.photo&&saved.photo.origin!=='custom');
  const shape=useMemo(()=>({...data,variant:undefined}),[data.vertices,data.faces,data.vertexLabels]);
  const [result,setResult]=useState<CompositeResult|null>(null),[index,setIndex]=useState(data.variant??0),[progress,setProgress]=useState(saved.foldProgress),[destination,setDestination]=useState<0|1|null>(null);
  const [pane,setPane]=useState<'net'|'preview'>('preview'),[transparent,setTransparent]=useState(false),[hiddenEdges,setHiddenEdges]=useState(true),[selectedFace,setSelectedFace]=useState<string|null>(null),[feature,setFeature]=useState<TrackedFeature|null>(null);
  const [labelOptions,setLabelOptions]=useState<NetLabelOptions>(()=>({...question?ALL_NET_LABELS:NO_NET_LABELS})),[duration,setDuration]=useState(10000),[labelSize,setLabelSize]=useState(.15);
  const [questionNumber,setQuestionNumber]=useState(''),[revealEdge,setRevealEdge]=useState(false);
  const progressRef=useRef(progress),paper=useRef<SVGSVGElement>(null);progressRef.current=progress;
  const sliderLabel=useId();
  const camera=useCameraView({preset:'free',projection:'orthographic',revision:0});
  const labels=useMemo(()=>problemFaceLabels(shape),[shape]),questions=useMemo(()=>problemEdgeQuestions(shape),[shape]);
  const paperLabels=useMemo(()=>problemDisplayLabels(shape,'paper',!question),[shape,question]),solidLabels=useMemo(()=>problemDisplayLabels(shape,'solid',!question),[shape,question]);
  const edgeCount=useMemo(()=>{try{return polyhedronSurface(shape).edgeCount;}catch{return '—';}},[shape]);
  const available=useMemo(()=>labelKindsPresent(paperLabels,solidLabels),[paperLabels,solidLabels]);
  const options=useMemo(()=>enabledLabelKinds(labelOptions,available),[labelOptions,available]);
  useEffect(()=>{
    setResult(null);setDestination(null);setSelectedFace(null);setFeature(null);setLabelOptions({...question?ALL_NET_LABELS:NO_NET_LABELS});setQuestionNumber('');setRevealEdge(false);setProgress(saved.foldProgress);setIndex(data.variant??0);
    let worker:Worker;
    try{worker=new CompositeNetWorker();}catch{setResult({nets:[],faceCount:shape.faces.length,removedFaces:0,message:'浏览器未能启动本地展开计算，请重新进入题图。'});return;}
    worker.onmessage=event=>{const value=event.data;value.nets.forEach((net:any)=>net.panels.forEach((p:any)=>{p.flatPosition=new Vector3(...p.flatPosition);p.hinge=new Vector3(...p.hinge);p.axis=new Vector3(...p.axis);p.joins.forEach((j:any)=>j.endpoints=j.endpoints.map((v:number[])=>new Vector3(...v)));}));setResult(value);};
    worker.onerror=()=>setResult({nets:[],faceCount:shape.faces.length,removedFaces:0,message:'展开方案计算失败，请重新打开这道题。'});
    worker.postMessage({polyhedron:shape});return()=>worker.terminate();
  },[shape,question]);
  useEffect(()=>setProgress(saved.foldProgress),[saved.foldProgress]);
  const net=result?.nets[index]??result?.nets[0],name=saved.photo?.title??'题图多面体';
  useEffect(()=>{
    const svg=paper.current;if(!svg||!net)return;
    const resize=()=>{const scale=Math.min((svg.clientWidth-48)/net.viewBox[2],(svg.clientHeight-48)/net.viewBox[3]);if(scale>0)setLabelSize(13/scale);};
    resize();const observer=new ResizeObserver(resize);observer.observe(svg);return()=>observer.disconnect();
  },[net,pane]);
  useEffect(()=>{
    if(destination===null)return;
    const from=progressRef.current,start=performance.now(),time=Math.max(500,Math.abs(destination-from)*duration),reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;let frame=0;
    const animate=(now:number)=>{const t=reduced?1:Math.min(1,(now-start)/time);setProgress(from+(destination-from)*(.5-.5*Math.cos(Math.PI*t)));if(t===1){setDestination(null);update({foldProgress:destination});}else frame=requestAnimationFrame(animate);};
    frame=requestAnimationFrame(animate);return()=>cancelAnimationFrame(frame);
  },[destination,duration,update]);
  const markers=useMemo(()=>net?polygonSvgMarkers(net.faces,paperLabels,options):[],[net,paperLabels,options]);
  const previewProgress = (value: number | readonly number[]) => {
    setDestination(null);
    setProgress((typeof value === 'number' ? value : value[0]) / 100);
  };
  const commitProgress = (value: number | readonly number[]) => {
    const next = (typeof value === 'number' ? value : value[0]) / 100;
    setProgress(next);
    if (next !== saved.foldProgress) update({ foldProgress: next });
  };
  const selectedQuestion=questions.find(q=>q.number===questionNumber);
  const chooseQuestion=(number:string)=>{const q=questions.find(v=>v.number===number);setQuestionNumber(number);setRevealEdge(false);setSelectedFace(null);setFeature(q?{kind:'edges',label:q.trackingLabel}:null);};
  const left=<><PanelHeading eyebrow="题图实验" title={name} description={shape.faces[0].points?'保留原题展开排列，沿真实公共边折回。':'按题图的面和顶点生成代表性展开方案。'}/>
    <p role="status" className="photo-help">{result?.message??'正在本地检查面片连接并寻找展开方案…'}</p>
    {!!result?.nets.length&&<div className="grid grid-cols-2 gap-2">{result.nets.map((n,i)=><button key={i} className="net-layout-option" aria-pressed={(index<result.nets.length?index:0)===i} onClick={()=>{setDestination(null);setIndex(i);setProgress(1);setSelectedFace(null);setFeature(null);update({polyhedron:{...data,variant:i},foldProgress:1});}}><svg className="net-thumbnail" viewBox={n.viewBox.join(' ')}>{n.faces.map(f=><polygon key={f.id} points={pointsString(f.points!)} fill={f.color} stroke="var(--ink-1)" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}</svg>{shape.faces[0].points?'原题展开图':`展开方案 ${i+1}`}</button>)}</div>}
    <LabelControls options={labelOptions} onChange={setLabelOptions} question={question} available={available}/>
    <p className="photo-help">点选或从右侧选择对象，观察它在折叠前后的对应。橙色点棱会透过遮挡显示，方便追踪。</p>
    {saved.photo?.notes.map((note,i)=><p key={i} className="photo-help">{note}</p>)}
    <Button variant="outline" onClick={()=>useLabStore.getState().setNetTarget('cube')}>回到标准立体</Button>
  </>;
  const right=<>{net&&<QuestionInspector panels={net.panels} labels={labels} originalLabels={question?(pane==='net'?paperLabels:solidLabels):undefined} cube={false} feature={feature} onFeature={setFeature} selectedFace={selectedFace} onFace={setSelectedFace}/>}
    <PanelHeading eyebrow="实际结构" title={shape.allowOpen?'原题纸面结构':'多面体数据'}/><dl className="grid grid-cols-2 gap-2"><MetricCard label="面片" value={shape.faces.length}/><MetricCard label={shape.allowOpen?'分段边':'棱'} value={edgeCount}/><MetricCard label="顶点" value={shape.vertices.length}/><MetricCard label="折叠进度" value={`${Math.round(progress*100)}%`}/></dl>
    <Button variant="outline" className="mt-4 w-full" disabled={!net} onClick={()=>net&&onExportSvg(documentToSvg(name,net.faces,net.viewBox,netLabelsToSvg(markers,labelSize)),`${name}-展开图.svg`)}><Download/>导出展开图</Button>
  </>;
  const center=<div className="composite-stage"><div className="fold-pane-switch"><button aria-pressed={pane==='net'} onClick={()=>setPane('net')}>二维展开</button><button aria-pressed={pane==='preview'} onClick={()=>setPane('preview')}>三维折叠</button></div>
    <div className={`composite-paper ${pane==='net'?'pane-active':''}`}>{net?<svg ref={paper} viewBox={net.viewBox.join(' ')} aria-label="题图多面体展开图" className="h-full w-full p-6">{net.faces.map(f=><polygon key={f.id} points={pointsString(f.points!)} fill={f.color} stroke="var(--ink-1)" strokeWidth={selectedFace===f.id?4:1.7} vectorEffect="non-scaling-stroke" tabIndex={0} role="button" aria-label={`追踪${labels[f.id]?.face??f.id}`} aria-pressed={selectedFace===f.id} onClick={()=>setSelectedFace(f.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedFace(f.id);}}}/>)}<NetSvgFeature faces={net.faces} labels={labels} feature={feature} size={labelSize}/><NetSvgLabels markers={markers} size={labelSize}/></svg>:<div className="grid h-full place-items-center p-8 text-center text-small">{result?.message??'正在本地计算展开方案…'}</div>}</div>
    <div className={`composite-preview ${pane==='preview'?'pane-active':''}`}><div className="fold-render">{net&&webglAvailable?<NetPreviewScene target="cube" sides={4} base={1} height={1} progress={progress} panels={net.panels} view={camera.view} transparent={transparent} hiddenEdges={hiddenEdges} selectedFaceId={selectedFace} onSelectFace={setSelectedFace} faceLabels={labels} displayLabels={solidLabels} labelOptions={options} feature={feature} onCapture={onCapture}/>:<div className="grid h-full place-items-center p-8 text-center text-small">{net?'当前环境无法开启 3D；二维展开与对应关系仍可使用。':result?.message??'正在本地计算…'}</div>}</div>
      <div className="fold-controls"><DepthControls transparent={transparent} hiddenEdges={hiddenEdges} onTransparent={setTransparent} onHiddenEdges={setHiddenEdges}/><div className="mb-2 flex items-center justify-between text-small"><span className="dake-number">折叠 {Math.round(progress*100)}%</span><select aria-label="题图折叠速度" value={duration} onChange={e=>setDuration(Number(e.target.value))}><option value={10000}>慢速 · 10 秒</option><option value={15000}>更慢 · 15 秒</option></select></div>
      <div className="flex items-center gap-2">
        <Button variant="outline" disabled={!net||progress===0} onClick={()=>setDestination(0)}><Play/>展开</Button>
        <Button variant="outline" disabled={!net||progress===1} onClick={()=>setDestination(1)}><Play/>折叠</Button>
        {destination!==null&&<Button variant="outline" aria-label="暂停题图折叠" onClick={()=>{setDestination(null);update({foldProgress:progress});}}><Pause/></Button>}
        <span className="sr-only" id={sliderLabel}>题图折叠进度</span>
        <Slider
          aria-labelledby={sliderLabel}
          className="flex h-11 min-w-0 flex-1 items-center"
          min={0}
          max={100}
          step={1}
          value={[Math.round(progress * 100)]}
          disabled={!net}
          onValueChange={previewProgress}
          onValueCommitted={commitProgress}
        />
      </div></div>
    </div></div>;
  return <WorkbenchLayout busy={destination!==null} contextControls={<div className="photo-origin-note"><span>{name} · {shape.allowOpen?'按原图保留背部开口':'原题展开图'}</span>{questions.length>0&&<div className="question-edge-toolbar"><span>追踪边</span>{questions.map(q=><button key={q.number} aria-label={`追踪原题边 ${q.number}`} aria-pressed={questionNumber===q.number} onClick={()=>chooseQuestion(q.number)}>{q.number}</button>)}<button className="question-edge-reveal" disabled={!selectedQuestion} onClick={()=>setRevealEdge(v=>!v)}>{revealEdge?'收起对应':'核对所选边'}</button>{revealEdge&&selectedQuestion&&<strong role="status">{selectedQuestion.number} 对应 {selectedQuestion.letters.join('、')||'原图未标字母'}</strong>}</div>}</div>} left={left} right={right} center={center} viewControls={<ViewToolbar {...camera} setView={next=>{camera.setView(next);setPane('preview');}}/>}/>;
}
