'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, Pause, Play, Plus, RotateCcw, RotateCw, Scissors, Shapes, Square, Trash2, Triangle } from 'lucide-react';

import { useCameraView, ViewToolbar } from '@/components/camera-controls';
import { NetPreviewScene } from '@/components/lab-scenes';
import { DepthControls } from '@/components/depth-controls';

import { TileCanvas } from '@/components/polygon-canvas';
import { MetricCard, PanelHeading, SectionLabel, StatusPill, WorkbenchLayout } from '@/components/workbench-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DimensionInput } from './dimension-input';
import { Slider } from '@/components/ui/slider';
import {LabelControls} from './label-controls';
import { NetSvgLabels,NetSvgFeature } from '@/components/net-labels';
import {QuestionInspector} from './question-inspector';
import {questionLabels,questionDisplayLabels,type TrackedFeature} from '@/lib/question-geometry';
import {
  CUBE_NETS,
  documentToSvg,
  layoutForTarget,
  netTargetFaceSides,
  overlapTileIds,
  pointsString,
  isCurvedNet,
  netTargetLabel,
  tilePoints,
  validateNet,
  type NetTarget,
  type NetState,
  type SvgFace,
} from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import { cubeFoldPoses } from '@/lib/cube-folding';
import { buildPolyhedronFold, netVariantAvailable, openBoundaryCount } from '@/lib/net-folding';
import { netFaceDescription } from '@/lib/net-appearance';
import {photoNetCheck} from '@/lib/photo-geometry';
import { ALL_NET_LABELS,NO_NET_LABELS,labelKindsPresent,enabledLabelKinds,polygonSvgMarkers, curvedSvgMarkers, netLabelsToSvg, type NetLabelOptions } from '@/lib/net-labels';

const targetOptions: { value: NetTarget; label: string }[] = [
  {value:'cube',label:'正方体（立方体）'},{value:'cuboid',label:'长方体'},
  {value:'cylinder',label:'圆柱'},{value:'cone',label:'圆锥'},{value:'frustum',label:'圆台'},
  {value:'prism',label:'正棱柱（三棱柱等）'},{value:'pyramid',label:'正棱锥（四棱锥等）'},{value:'pyramidFrustum',label:'正棱台（四棱台等）'},
];


function FaceShape({face,...props}:{face:SvgFace}&React.SVGAttributes<SVGElement>) {
  return face.circle?<circle cx={face.circle.cx} cy={face.circle.cy} r={face.circle.r} {...props}/>:face.path?<path d={face.path} {...props}/>:<polygon points={pointsString(face.points??[])} {...props}/>;
}
const formatSize=(x:number)=>Number(x.toFixed(3)).toLocaleString('zh-CN');
function NetSizeGuide({net}:{net:NetState}) {
  const {target,base:b,height:h,sides:n}=net,w=net.width??3,r=net.topBase??1;
  const f=formatSize;
  let items:string[]=[],hint='所有长度使用同一种单位；画面按比例缩放。';
  if(target==='cube')items=[`6 个边长为 ${f(b)} 的正方形`,`表面积：6 × ${f(b)}² = ${f(6*b*b)}`];
  if(target==='cuboid')items=[`长 × 宽 × 高：${f(b)} × ${f(w)} × ${f(h)}`,`三对面：${f(b)}×${f(w)}、${f(b)}×${f(h)}、${f(w)}×${f(h)}`,`表面积：${f(2*(b*w+b*h+w*h))}`];
  if(target==='cylinder')items=[`2 个半径 ${f(b)} 的圆`,`侧面长方形：${f(2*Math.PI*b)} × ${f(h)}`,`长 = 底面周长 2πr；宽 = 高 h`];
  if(target==='cone') {
    const l=Math.hypot(b,h);
    items=[`1 个半径 ${f(b)} 的圆 + 1 个扇形`,`母线 l = √(r²+h²) = ${f(l)}`,`扇形圆心角：${f(360*b/l)}°`,`弧长 = 底面周长 = ${f(2*Math.PI*b)}`];
    hint='扇形的半径是母线，不是圆锥的高。';
  }
  if(target==='frustum') {
    const l=Math.hypot(b-r,h),outer=l*b/(b-r),inner=l*r/(b-r);
    items=[`大圆半径 R = ${f(b)}；小圆半径 r = ${f(r)}`,`侧面是一块扇环，带宽（母线）s = ${f(l)}`,`扇环外半径 ${f(outer)}；内半径 ${f(inner)}`,`圆心角：${f(360*(b-r)/l)}°`,`外弧长 = 2πR = ${f(2*Math.PI*b)}`,`内弧长 = 2πr = ${f(2*Math.PI*r)}`];
    hint='扇环的带宽是斜着量的母线，不是竖直的高。上下底沿圆周剪开，图中用相切处演示合拢。';
  }
  if(target==='prism')items=[`2 个正 ${n} 边形 + ${n} 个长方形`,`每个侧面：${f(b)} × ${f(h)}`];
  if(target==='pyramid')items=[`1 个正 ${n} 边形 + ${n} 个等腰三角形`,`底边 ${f(b)}；竖直高 ${f(h)}`,`侧面三角形高：${f(Math.hypot(h,b/(2*Math.tan(Math.PI/n))))}`];
  if(target==='pyramidFrustum')items=[`2 个大小不同的正 ${n} 边形 + ${n} 个梯形`,`下底边 ${f(b)}；上底边 ${f(r)}；竖直高 ${f(h)}`,`侧面梯形高：${f(Math.hypot(h,(b-r)/(2*Math.tan(Math.PI/n))))}`];
  return <div className="mt-4 rounded-lg border border-border bg-secondary p-3"><h3 className="text-small font-semibold text-foreground">尺寸与组成</h3><ul className="mt-2 space-y-2 text-small leading-5 text-secondary-foreground">{items.map(item=><li key={item}>{item}</li>)}</ul><p className="mt-3 text-caption leading-5 text-muted-foreground">{hint} 数值保留至小数点后三位。</p></div>;
}

export function NetWorkbench({ webglAvailable, onCapture, onExportSvg }: { webglAvailable: boolean; onCapture: (canvas: HTMLCanvasElement | null) => void; onExportSvg: (content: string, name: string) => void }) {
  const net = useLabStore((state) => state.net);
  const selectedId = useLabStore((state) => state.selectedNetTile);
  const updateNet = useLabStore((state) => state.updateNet);
  const setNetTarget = useLabStore((state) => state.setNetTarget);
  const addNetTile = useLabStore((state) => state.addNetTile);
  const updateNetTile = useLabStore((state) => state.updateNetTile);
  const removeNetTile = useLabStore((state) => state.removeNetTile);
  const clearNetTiles = useLabStore((state) => state.clearNetTiles);
  const loadNetFaceKit = useLabStore((state) => state.loadNetFaceKit);
  const selectNetTile = useLabStore((state) => state.selectNetTile);
  const [faceSides, setFaceSides] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [animatedProgress, setAnimatedProgress] = useState<number | null>(null);
  const animationProgressRef = useRef(0);
  const [playTarget, setPlayTarget] = useState<0 | 1>(1);
  const [foldDuration,setFoldDuration]=useState(6000);
  const [tabletPane, setTabletPane] = useState<'net' | 'preview'>('preview');
  const [transparent,setTransparent]=useState(false);
  const [hiddenEdges,setHiddenEdges]=useState(true);
  const [standardFaceId, setStandardFaceId] = useState<string | null>(null);
  const question=Boolean(net.photo&&net.photo.origin!=='custom');
  const [labelOptions,setLabelOptions]=useState<NetLabelOptions>(()=>({...question?ALL_NET_LABELS:NO_NET_LABELS}));
  const [feature,setFeature]=useState<TrackedFeature|null>(null);
  useLayoutEffect(()=>{setLabelOptions({...question?ALL_NET_LABELS:NO_NET_LABELS});setFeature(null);},[question,net.photo?.title,net.photo?.labels]);
  const paperRef=useRef<SVGSVGElement>(null);
  const [paperLabelSize,setPaperLabelSize]=useState(8);
  const activeFaceId = net.freeBuild ? selectedId : standardFaceId;
  const selectFace = net.freeBuild ? selectNetTile : setStandardFaceId;
  const cameraView = useCameraView({preset:'free',projection:'orthographic',revision:0});
  const curved=isCurvedNet(net.target);
  const truncated=net.target==='frustum'||net.target==='pyramidFrustum';
  const box=net.target==='cube'||net.target==='cuboid';
  const freeBuildAvailable=!curved&&net.target!=='cuboid'&&net.target!=='pyramidFrustum';
  const variantAvailability=useMemo(()=>[0,1,2].map(layoutVariant=>net.target!=='pyramidFrustum'||netVariantAvailable(net.target,net.sides,net.base,net.height,{topBase:net.topBase,layoutVariant})),[net.target,net.sides,net.base,net.height,net.topBase]);
  const effectiveVariant=variantAvailability[net.layoutVariant??0]?(net.layoutVariant??0):0;
  const dimensions=useMemo(()=>({width:net.width??3,topBase:net.topBase??1,layoutVariant:effectiveVariant,paperUnit:net.photo?.paperUnit}),[net.width,net.topBase,effectiveVariant,net.photo?.paperUnit]);
  useEffect(()=>{if(effectiveVariant!==(net.layoutVariant??0))updateNet({layoutVariant:effectiveVariant});},[effectiveVariant,net.layoutVariant,updateNet]);
  const layout=useMemo(()=>net.photo?.mode==='exact'?{faces:net.tiles.map(tile=>({id:tile.id,points:tilePoints(tile),color:tile.color} as SvgFace)),viewBox:[0,0,800,600] as [number,number,number,number]}:layoutForTarget(net.target,net.sides,net.base,net.height,net.cubeNetIndex,net.cubeNetRotation??0,dimensions),[net.photo,net.tiles,net.target,net.sides,net.base,net.height,net.cubeNetIndex,net.cubeNetRotation,dimensions]);
  const variants=useMemo(()=>Array.from({length:box?11:3},(_,i)=>layoutForTarget(net.target,net.sides,net.base,net.height,box?i:net.cubeNetIndex,net.cubeNetRotation??0,{...dimensions,layoutVariant:box?0:i})),[net.target,net.sides,net.base,net.height,net.cubeNetIndex,net.cubeNetRotation,dimensions,box]);
  const variantNames=net.target==='prism'?['上下错位','上下对齐','两端错位']:net.target==='pyramid'?['围绕底面','扇形侧带 · 底接端部','扇形侧带 · 底接中部']:net.target==='pyramidFrustum'?['围绕下底','扇形侧带 · 底接端部','扇形侧带 · 底接中部']:['居中连接','错位连接 A','错位连接 B'];

  useLayoutEffect(()=>{
    const svg=paperRef.current;if(!svg)return;
    const fitLabels=()=>{
      const scale=Math.min((svg.clientWidth-48)/layout.viewBox[2],(svg.clientHeight-48)/layout.viewBox[3]);
      if(scale>0)setPaperLabelSize(13/scale);
    };
    fitLabels();const observer=new ResizeObserver(fitLabels);observer.observe(svg);return()=>observer.disconnect();
  },[layout,net.freeBuild,tabletPane]);
  const overlaps = useMemo(() => overlapTileIds(net.tiles), [net.tiles]);
  const inventoryCheck = useMemo(() => net.photo?.mode==='exact'?photoNetCheck(net):validateNet(net.tiles, net.target, net.sides,net.base,net.height), [net]);
  const selected = net.tiles.find((tile) => tile.id === selectedId);
  const targetSides = netTargetFaceSides(net.target, net.sides);
  const displayProgress = animatedProgress ?? net.foldProgress;
  const canFold = net.freeBuild ? !curved && net.tiles.length>0 : true;
  const cubePanels=useMemo(()=>isCurvedNet(net.target) ? [] : buildPolyhedronFold(net.target,net.sides,net.base,net.height,net.cubeNetIndex,net.cubeNetRotation ?? 0,net.freeBuild?net.tiles:undefined,dimensions),[net.target,net.sides,net.base,net.height,net.cubeNetIndex,net.cubeNetRotation,net.freeBuild,net.tiles,dimensions]);
  const finalOpenBoundaries=useMemo(()=>openBoundaryCount(cubePanels),[cubePanels]);
  const finalFoldFrame=useMemo(()=>cubePanels.length ? cubeFoldPoses(cubePanels,1) : undefined,[cubePanels]);
  const validation=inventoryCheck.valid && !curved ? finalOpenBoundaries || finalFoldFrame?.collisions.length ? {valid:false,message:'这些面片折叠后仍有缺口或重叠，可以试折观察原因。'} : {valid:true,message:'尺寸、连接和折叠后的闭合检查均通过。'} : inventoryCheck;
  const inspectionLabels=useMemo(()=>questionLabels(cubePanels,!net.freeBuild||validation.valid,net.photo?.labels,net.photo?.annotations),[cubePanels,net.freeBuild,validation.valid,net.photo]);
  const faceLabels=useMemo(()=>question&&net.photo?questionDisplayLabels(inspectionLabels,net.photo.labels,net.photo.annotations):inspectionLabels,[inspectionLabels,net.photo,question]);
  const availableLabels=useMemo(()=>question?labelKindsPresent(faceLabels):{vertices:!curved||net.target==='cone',edges:true,faces:true},[question,faceLabels,curved,net.target]);
  const displayLabelOptions=useMemo(()=>enabledLabelKinds(labelOptions,availableLabels),[labelOptions,availableLabels]);
  const svgMarkers=useMemo(()=>isCurvedNet(net.target) ? curvedSvgMarkers(net.target,net.base,net.height,displayLabelOptions,dimensions)
    : polygonSvgMarkers(net.freeBuild?net.tiles.map(tile=>({id:tile.id,points:tilePoints(tile)})):layout.faces,faceLabels,displayLabelOptions),[net.target,net.base,net.height,net.freeBuild,net.tiles,layout,faceLabels,displayLabelOptions,dimensions]);
  const foldFrame=useMemo(()=>{
    if(displayProgress===1)return finalFoldFrame;
    if(cubePanels.length)return cubeFoldPoses(cubePanels,displayProgress);
  },[cubePanels,displayProgress,finalFoldFrame]);
  const collisionText=foldFrame?.collisions.length ? '红色虚线框出的面片发生了重叠或相交，原来的面色保持不变。' : '';
  const openJoinText=foldFrame?.openJoins.length ? '红色虚线框出的面片连接无法同时保持，边缘已分离。' : '';
  const componentCount=cubePanels.filter(panel=>panel.parent<0).length;
  const releasedEdges=useMemo(()=>{
    if(!net.freeBuild || curved || !net.tiles.length) return [];
    const root=tilePoints(net.tiles[0]);
    const unit=Math.hypot(root[1][0]-root[0][0],root[1][1]-root[0][1])/net.base;
    const x=root.reduce((s,p)=>s+p[0],0)/root.length,y=root.reduce((s,p)=>s+p[1],0)/root.length;
    return cubePanels.flatMap((panel,i)=>panel.joins.filter(join=>join.other>i && panel.parent!==join.other && cubePanels[join.other].parent!==i).map(join=>join.endpoints.map(p=>[x+p.x*unit,y-p.y*unit] as [number,number])));
  },[cubePanels,net.freeBuild,net.target,net.tiles,net.base,curved]);


  useEffect(()=>{setPlaying(false);setAnimatedProgress(null);},[net.tiles,net.target,net.freeBuild,net.cubeNetIndex,net.cubeNetRotation,net.sides,net.base,net.height,net.width,net.topBase,net.layoutVariant]);
  useEffect(()=>{setStandardFaceId(null);},[net.target,net.freeBuild,net.cubeNetIndex,net.sides,net.layoutVariant]);

  useEffect(() => {
    if (!playing) return;
    animationProgressRef.current = net.foldProgress;
    let frame = 0;
    const initialProgress = net.foldProgress;
    const started = performance.now();
    const destination = playTarget;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animate = (now: number) => {
      const duration=Math.max(800,foldDuration*Math.abs(destination-initialProgress));
      const progress = reduced ? 1 : Math.min(1,(now-started)/duration);
      const eased = .5-.5*Math.cos(Math.PI*progress);
      animationProgressRef.current = initialProgress+(destination-initialProgress)*eased;
      setAnimatedProgress(animationProgressRef.current);
      if (progress >= 1) {
        setPlaying(false); setAnimatedProgress(null); updateNet({ foldProgress: destination });
      }
      else frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, playTarget, net.foldProgress, updateNet, foldDuration]);

  const left = (
    <>
      <PanelHeading eyebrow="折叠实验" title="单个立体" description="形状在画布上方选择；这里修改尺寸和展开方式。" />
      <fieldset disabled={net.photo?.mode==='exact'}>
      {(net.target === 'prism' || net.target === 'pyramid' || net.target==='pyramidFrustum') && (
        <label htmlFor="net-sides" className="mt-2 block text-caption font-medium text-muted-foreground">底面边数
          <Input id="net-sides" type="number" min={3} max={12} value={net.sides} onChange={(event) => updateNet({ sides: Math.min(12, Math.max(3, Number(event.target.value))) })} className="mt-1 h-11" />
        </label>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <DimensionInput id="net-base" label={box?(net.target==='cube'?'边长 a':'长 l'):curved?(truncated?'下底半径 R':'半径 r'):(truncated?'下底边长':'底边长')} value={net.base} min={truncated?.2:.1} onChange={base=>updateNet({base})}/>
        {net.target==='cuboid'&&<DimensionInput id="net-width" label="宽 w" value={net.width??3} onChange={width=>updateNet({width})}/>}
        {truncated&&<DimensionInput id="net-top-base" label={curved?'上底半径 r':'上底边长'} value={net.topBase??1} max={Number((net.base-.1).toFixed(3))} onChange={topBase=>updateNet({topBase})}/>}
        {net.target!=='cube'&&<DimensionInput id="net-height" label="竖直高 h" value={net.height} onChange={height=>updateNet({height})}/>}
      </div>
      <p className="mt-2 text-caption leading-5 text-muted-foreground">支持 0.1–30 的小数尺寸，按 Enter 或移开确认；长度单位保持一致。{truncated?'下底大于上底；缩小下底时，上底会相应限小。':''}</p>
      </fieldset>
      {net.photo?.mode==='exact'&&<p className="mt-3 text-caption leading-6 text-primary">题图模式保留原面片尺寸与排列。要修改尺寸或重新拼面，请先切到“标准展开”。</p>}

      {net.photo?.mode==='exact'?<Button variant="outline" className="mt-3 w-full" onClick={()=>updateNet({freeBuild:false,foldProgress:0,photo:undefined})}>退出题图，使用标准展开</Button>:<div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-secondary p-1">
        <button type="button" onClick={() => updateNet({ freeBuild: false,foldProgress:0 })} className={`min-h-11 rounded-lg text-small font-medium ${!net.freeBuild ? 'bg-card text-primary' : 'text-muted-foreground'}`}>标准展开</button>
        <button type="button" disabled={!freeBuildAvailable} onClick={() => {updateNet({ freeBuild: true,foldProgress:0 });setTabletPane('net');}} className={`min-h-11 rounded-lg text-small font-medium disabled:cursor-not-allowed disabled:opacity-40 ${net.freeBuild ? 'bg-card text-primary' : 'text-muted-foreground'}`}>自由拼面片</button>
      </div>}
      {curved && <p className="mt-2 text-small leading-6 text-muted-foreground">先卷合侧面，再合上底面。圆周已剪开，圆形底面在相切处演示翻转；可选不同连接位置。</p>}
      {!freeBuildAvailable&&!curved&&<p className="mt-2 text-caption leading-5 text-muted-foreground">选择下方标准布局，所有面片随尺寸一起更新。</p>}


      {!net.freeBuild&&<div className="mt-5 border-t pt-4">
        <SectionLabel>{box?`${netTargetLabel(net.target,net.sides)} · 11 类展开布局`:'选择展开方式'}</SectionLabel>
        <div className={`grid gap-2 ${box?'grid-cols-3':'grid-cols-1'}`}>
          {variants.map((item,index)=><button key={index} type="button" disabled={!box&&!variantAvailability[index]} onClick={()=>updateNet(box?{cubeNetIndex:index,foldProgress:0}:{layoutVariant:index,foldProgress:0})} aria-label={box?`第 ${index+1} 种展开图`:variantNames[index]} aria-pressed={(box?net.cubeNetIndex:effectiveVariant)===index} className={`net-layout-option disabled:cursor-not-allowed disabled:opacity-35 ${!box?'!flex-row !justify-start gap-3 !p-2':''}`}>
            <svg aria-hidden="true" className={`net-thumbnail ${!box?'!h-12 !w-20 shrink-0':''}`} viewBox={item.viewBox.join(' ')}>{item.faces.map(face=><FaceShape key={face.id} face={face} fill={face.color} stroke="var(--ink-1)" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}</svg>
            <span className={box ? 'dake-number text-caption' : 'text-caption'}>{box?String(index+1).padStart(2,'0'):variantNames[index]}{!box&&!variantAvailability[index]?' · 此比例会重叠':''}</span>
          </button>)}
        </div>
        <p className="mt-2 text-caption leading-5 text-muted-foreground">{box?net.target==='cube'?'11 种按连接形状区分；旋转和翻面不另计。':'这里提供对应正方体 11 类连接方式的长方体布局。':curved?'改变剪口与底面连接位置可以得到更多布局，这里选取 3 个例子。':net.target==='pyramidFrustum'?'极端尺寸下会停用重叠的布局；仍可使用围绕下底的展开图。':'这些是不同的面片连接方式；可直接比较如何折回同一个立体。'}</p>
      </div>}

      <LabelControls options={labelOptions} onChange={setLabelOptions} question={question} available={availableLabels}/>

      {net.freeBuild && !question && (
        <div className="mt-5 border-t pt-4">
          <SectionLabel>面片工具</SectionLabel>
          <Button variant="outline" className="mb-2 min-h-11 w-full" disabled={net.target === 'cylinder' || net.target === 'cone'} onClick={loadNetFaceKit}><Shapes /> 载入目标面片组</Button>
          <div className="grid grid-cols-[72px_1fr] gap-2">
            <Input type="number" min={3} max={12} value={faceSides} onChange={(event) => setFaceSides(Math.min(12, Math.max(3, Number(event.target.value))))} className="h-11" aria-label="面片边数" />
            <Button className="min-h-11" onClick={() => addNetTile(faceSides)}><Plus /> {faceSides===4 ? '添加正方形' : `添加正${faceSides}边形`}</Button>
          </div>
          {selected && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button variant="outline" className="min-h-11" onClick={() => updateNetTile(selected.id, { rotation: selected.rotation - Math.PI / 12 }, false)}><RotateCcw /> 15°</Button>
              <Button variant="outline" className="min-h-11" onClick={() => updateNetTile(selected.id, { rotation: selected.rotation + Math.PI / 12 }, false)}><RotateCw /> 15°</Button>
              <Button variant="destructive" className="min-h-11" onClick={() => removeNetTile(selected.id)}><Trash2 /></Button>
            </div>
          )}
          {selected && <Button variant="ghost" className="mt-2 min-h-11 w-full text-muted-foreground" onClick={() => updateNetTile(selected.id, { x: selected.x + 32, y: selected.y + 32 })}><Scissors /> 断开选中面片</Button>}
          <Button variant="ghost" className="mt-2 min-h-11 w-full text-muted-foreground" disabled={!net.tiles.length} onClick={clearNetTiles}><Scissors /> 清空散面</Button>
        </div>
      )}
    </>
  );

  const standardSvg = (
    <svg ref={paperRef} viewBox={layout.viewBox.join(' ')} aria-label={net.photo?.mode==='exact'?'原题展开图':'当前立体的标准展开图'} className="h-full min-h-0 w-full bg-background p-6" onClick={()=>selectFace(null)}>
      <title>当前立体的标准展开图</title>
      {layout.faces.map((face,index) => {
        const active=face.id===activeFaceId;
        const outline={stroke:active ? 'var(--action-deep)' : 'var(--ink-1)',strokeWidth:active?4:1.6,vectorEffect:'non-scaling-stroke' as const,strokeLinejoin:'round' as const};
        return <g key={face.id} role="button" tabIndex={0} aria-label={`追踪${netFaceDescription(index,face.label)}`} aria-pressed={active} className="cursor-pointer outline-none" onFocus={()=>selectFace(face.id)} onClick={event=>{event.stopPropagation();selectFace(face.id);}} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectFace(face.id);}else if(event.key==='Escape'){selectFace(null);}}}>
          <FaceShape face={face} fill={face.color} {...outline}/>
          {active&&<FaceShape face={face} fill="none" stroke="var(--paper-1)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
        </g>;
      })}
      <NetSvgFeature faces={layout.faces} labels={inspectionLabels} feature={feature} size={paperLabelSize}/>
      <NetSvgLabels markers={svgMarkers} size={paperLabelSize}/>
    </svg>
  );

  const center = (
    <div className="composite-stage">
      <div className="fold-pane-switch">
        <button type="button" aria-pressed={tabletPane === 'net'} onClick={() => setTabletPane('net')}>二维展开</button>
        <button type="button" aria-pressed={tabletPane === 'preview'} onClick={() => setTabletPane('preview')}>三维折叠</button>
      </div>
      <div className={`composite-paper ${tabletPane === 'net' ? 'pane-active' : ''}`}>
        <div className="absolute left-4 top-4 z-10"><StatusPill>{net.photo?.mode==='exact'?'原题展开图':net.freeBuild ? '自由面片组合' : '标准展开图'}</StatusPill></div>
        {net.freeBuild && !net.photo ? (
          <TileCanvas tiles={net.tiles} selectedId={selectedId} overlaps={overlaps} ariaLabel="自由展开图编辑画布" onSelect={selectNetTile} onUpdate={updateNetTile} allowDetachGesture releasedEdges={releasedEdges} annotations={<><NetSvgFeature faces={net.tiles.map(t=>({id:t.id,points:tilePoints(t)}))} labels={inspectionLabels} feature={feature} size={18}/><NetSvgLabels markers={svgMarkers} size={18}/></>}/>
        ) : standardSvg}
        {!net.freeBuild && <p className="pointer-events-none absolute inset-x-4 bottom-4 rounded-lg bg-card px-3 py-2 text-center text-small text-muted-foreground">点选一个面，二维和三维会同步描边；转动视角可找被挡住的面。</p>}
      </div>
      <div className={`composite-preview ${tabletPane === 'preview' ? 'pane-active' : ''}`}>
        <div className="absolute left-4 top-4 z-10"><StatusPill tone={displayProgress >= .99 && (!net.freeBuild || validation.valid) ? 'success' : 'neutral'}>折叠 {Math.round(displayProgress * 100)}%</StatusPill></div>
        <div className="fold-render">{!canFold ? <div className="grid h-full place-items-center p-8 text-center text-small leading-6 text-muted-foreground">{net.tiles.length ? validation.message : '先添加面片，再来试着折一折。'}</div> : webglAvailable ? <NetPreviewScene target={net.target} sides={net.sides} base={net.base} height={net.height} dimensions={dimensions} progress={displayProgress} panels={curved ? undefined : cubePanels} foldFrame={foldFrame} view={cameraView.view} selectedFaceId={activeFaceId} onSelectFace={selectFace} labelOptions={displayLabelOptions} faceLabels={inspectionLabels} displayLabels={faceLabels} feature={feature} onCapture={onCapture} transparent={transparent} hiddenEdges={hiddenEdges}/> : <div className="grid h-full place-items-center p-6 text-center text-small text-muted-foreground">3D 预览不可用，二维展开图可继续编辑。</div>}</div>
        <div className="fold-controls">
          <DepthControls transparent={transparent} hiddenEdges={hiddenEdges} onTransparent={setTransparent} onHiddenEdges={setHiddenEdges}/>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-small">
            <span>{playing ? playTarget===1 ? '正在慢慢折叠' : '正在慢慢展开' : '拖动滑杆，观察每一步'}</span>
            <select aria-label="折叠速度" className="min-h-9 rounded-lg border bg-card px-2" value={foldDuration} onChange={event=>{if(playing){updateNet({foldProgress:displayProgress});setAnimatedProgress(null);}setFoldDuration(Number(event.target.value));}}>
              <option value={6000}>慢速 · 6 秒</option><option value={10000}>更慢 · 10 秒</option><option value={15000}>仔细看 · 15 秒</option>
            </select>
          </div>
          {!curved && (collisionText || openJoinText) && <p className="mb-2 rounded-lg bg-destructive-wash px-2 py-1.5 text-small text-destructive">{collisionText || openJoinText}</p>}
          {!curved && net.freeBuild && !collisionText && !openJoinText && <p className="mb-2 text-small text-muted-foreground">{releasedEdges.length ? '连接围成了环：试折时暂时松开橙色虚线边，观察这些边能否保持相连。' : componentCount>1 ? `现在有 ${componentCount} 组未连在一起的面片，只沿已连接的边折叠。` : !validation.valid ? '可以照样试折，看看哪里重叠、缺面或合不拢。' : '沿共享边折叠，观察面片如何合拢。'}</p>}
          {curved && <p className="mb-2 text-small text-muted-foreground">{displayProgress<.7 ? playing && playTarget===0 ? '正在展开侧面，曲面长度保持不变。' : '先卷合侧面，曲面长度保持不变。' : displayProgress<1 ? playing && playTarget===0 ? '正在打开底面，侧面仍保持卷合。' : '侧面已卷合，再合上底面。' : '侧面接缝与底面边缘已对齐。'}</p>}
          <div className="flex items-center gap-3">
            <div className="flex shrink-0 gap-1">
              {([0,1] as const).map(destination=><Button key={destination} variant={playing && playTarget===destination ? 'default' : 'outline'} className="h-10 px-2 text-caption" disabled={!canFold || displayProgress===destination} aria-label={destination===1?'缓慢折叠':'缓慢展开'} onClick={()=>{
                const current=displayProgress;
                updateNet({foldProgress:current});setAnimatedProgress(null);setPlayTarget(destination);
                setPlaying(true);
              }}><Play className="size-3"/>{destination===1?'折叠':'展开'}</Button>)}
              {playing && <Button size="icon-lg" variant="outline" className="size-10" aria-label="暂停动画" onClick={()=>{setPlaying(false);updateNet({foldProgress:displayProgress});setAnimatedProgress(null);}}><Pause/></Button>}
            </div>
            <Slider min={0} max={100} value={[Math.round(displayProgress * 100)]} disabled={!canFold} onValueChange={(value) => { setPlaying(false); setAnimatedProgress((Array.isArray(value) ? value[0] : value) / 100); }} onValueCommitted={(value) => { updateNet({ foldProgress: (Array.isArray(value) ? value[0] : value) / 100 }); setAnimatedProgress(null); }} className="flex h-11 flex-1 items-center" aria-label="折叠进度" />
          </div>
        </div>
      </div>
    </div>
  );

  const currentTargetLabel=netTargetLabel(net.target,net.sides);
  const right = (
    <>
      {!curved&&<QuestionInspector panels={cubePanels} labels={inspectionLabels} originalLabels={question?faceLabels:undefined} cube={net.target==='cube'} valid={!net.freeBuild||validation.valid} feature={feature} onFeature={setFeature} selectedFace={activeFaceId} onFace={selectFace} options={net.photo?.options} onRename={(id,value)=>updateNet({photo:{title:net.photo?.title??'自定义面标记',mode:net.photo?.mode??'representative',notes:net.photo?.notes??[],...net.photo,origin:net.photo?.origin??(net.photo?'question':'custom'),labels:{...net.photo?.labels,[id]:value.trim()}}})}/>}
      <PanelHeading eyebrow="展开检查" title={currentTargetLabel} description={curved ? '侧面保持长度卷合；底面沿相切处翻转，最后圆周与侧面边缘重合。' : '面片保持形状与颜色，沿公共边转动；重叠或相交用红色虚线描边。'} />
      <dl className="grid grid-cols-2 gap-2">
        <MetricCard label="目标面数" value={net.target === 'cylinder' || net.target==='frustum' ? 3 : net.target === 'cone' ? 2 : targetSides.length} />
        <MetricCard label="当前面片" value={net.freeBuild ? net.tiles.length : layout.faces.length} />
        <MetricCard label={curved?"侧面状态":"折叠相交面数"} value={curved?(displayProgress>=.7?"已卷合":"展开中"):new Set(foldFrame?.collisions.flat()).size} />
        <MetricCard label="折叠进度" value={`${Math.round(displayProgress * 100)}%`} />
      </dl>
      <NetSizeGuide net={{...net,layoutVariant:effectiveVariant}}/>
      <div className={`mt-4 rounded-lg border p-3 text-caption leading-5 ${net.freeBuild ? validation.valid ? 'border-success/25 bg-success-wash text-success' : 'border-warning/25 bg-warning-wash text-warning' : 'border-border bg-accent text-accent-foreground'}`}>
        <p className="flex items-center gap-2 font-semibold">{net.freeBuild ? validation.valid ? <CheckCircle2 className="size-4" /> : <Shapes className="size-4" /> : <CheckCircle2 className="size-4" />}{net.freeBuild ? validation.valid ? '基础检查通过' : net.target==='cube' ? '不拦住实验，试着折一折' : '继续组合' : '标准展开图'}</p>
        <p className="mt-1">{net.freeBuild ? validation.message : '这是已验证的标准布局，可以直接拖动滑杆观察展开与折叠。'}</p>
      </div>
      {net.freeBuild && (
        <div className="mt-5 border-t pt-4">
          <SectionLabel>目标面片清单</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {(net.target==='cube'?['6 个正方形']:net.target==='prism'?[`2 个正 ${net.sides} 边形底面`,`${net.sides} 个长方形侧面`]:net.target==='pyramid'?[`1 个正 ${net.sides} 边形底面`,`${net.sides} 个等腰三角形侧面`]:[]).map(label=><span key={label} className="inline-flex min-h-9 items-center rounded-lg border bg-secondary px-2.5 text-small">{label}</span>)}
          </div>
        </div>
      )}
      <Button variant="outline" className="mt-5 min-h-11 w-full" onClick={() => {
        const exportFaces = net.freeBuild ? net.tiles.map((tile) => ({ id: tile.id, points: tilePoints(tile), color: tile.color })) : layout.faces;
        onExportSvg(documentToSvg(`${currentTargetLabel}展开图`, exportFaces, net.freeBuild ? [0, 0, 800, 600] : layout.viewBox,netLabelsToSvg(svgMarkers,net.freeBuild?18:paperLabelSize)), `${currentTargetLabel}-${box?net.cubeNetIndex+1:effectiveVariant+1}-展开图.svg`);
      }}>导出 SVG 展开图</Button>
    </>
  );

  return <WorkbenchLayout contextControls={<>{net.photo&&<p className="photo-origin-note">题图：{net.photo.title} · {net.photo.mode==='exact'?'按原展开图排列':'常见展开示意'}。{net.photo.notes.join(' ')}</p>}<div className="shape-strip"><div className="shape-picker" aria-label="选择立体形状">{targetOptions.map(item=><button key={item.value} type="button" aria-pressed={net.target===item.value} onClick={()=>setNetTarget(item.value)}>{item.label.split('（')[0].replace('正棱','棱')}</button>)}</div></div></>} busy={playing} viewControls={<ViewToolbar {...cameraView} setView={(next)=>{ cameraView.setView(next); setTabletPane('preview'); }} />} left={left} center={center} right={right} />;
}
