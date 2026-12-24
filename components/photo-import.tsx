'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,Copy,FileJson,ImagePlus,X} from 'lucide-react';
import {Button} from './ui/button';
import {currentDocument,useLabStore} from '@/lib/store';
import {FACE_COLORS,layoutForTarget,pointsString,tilePoints} from '@/lib/geometry';
import {PHOTO_CHAT_PROMPT,parsePhotoText,photoPlanFromHash,preparePhotoPlan,type PhotoPlan} from '@/lib/photo-geometry';
import {readPhoto,type PhotoImage} from '@/lib/photo-image';
import {PHOTO_DEMO,CUT_CORNER_DEMO} from '@/lib/photo-examples';
import {loadQuestion} from '@/lib/question-catalog';
import {QuestionLibrary} from './question-library';
import {problemDisplayLabels} from '@/lib/polyhedron-problem';
import {ALL_NET_LABELS,enabledLabelKinds,labelKindsPresent,polygonSvgMarkers,type NetLabelOptions} from '@/lib/net-labels';
import {NetSvgLabels} from './net-labels';
import {LabelControls} from './label-controls';
export {PHOTO_DEMO} from '@/lib/photo-examples';

function PaperPlanPreview({plan,options}:{plan:PhotoPlan;options:NetLabelOptions}){
  const data=plan.polyhedron!;
  if(!data.faces.every(f=>f.points))return <div className="photo-combination-preview"><p>{data.vertices.length} 个顶点 · {data.faces.length} 个面</p>{options.faces&&<p>{data.faces.map(f=>f.label).filter(Boolean).join('、')}</p>}</div>;
  const points=data.faces.flatMap(f=>f.points!),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(w,h)*.1;
  const labels=problemDisplayLabels(data,'paper'),markers=polygonSvgMarkers(data.faces,labels,options);
  return <svg className="photo-model-preview" viewBox={[x-pad,y-pad,w+2*pad,h+2*pad].join(' ')} aria-label="原题展开图预览">{data.faces.map((f,i)=><polygon key={f.id} points={pointsString(f.points!)} fill={FACE_COLORS[i%FACE_COLORS.length]} stroke="var(--ink-1)" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>)}<NetSvgLabels markers={markers} size={Math.max(w,h)*.035}/></svg>;
}

function PlanPreview({plan}:{plan:PhotoPlan}){
  const [labelOptions,setLabelOptions]=useState<NetLabelOptions>({...ALL_NET_LABELS});
  useEffect(()=>setLabelOptions({...ALL_NET_LABELS}),[plan]);
  const result=useMemo(()=>{try{return {value:preparePhotoPlan(plan,currentDocument(),'preview'),error:''};}catch(error){return {value:null,error:error instanceof Error?error.message:'无法生成预览。'};}},[plan]);
  if(!result.value)return <p role="alert" className="photo-error">{result.error}</p>;
  const {document,summary,warnings,foldable}=result.value,net=document.net;
  const layout=plan.target==='combination'||plan.target==='polyhedron'?null:net.freeBuild?{faces:net.tiles.map(t=>({id:t.id,points:tilePoints(t),color:t.color,circle:undefined,path:undefined})),viewBox:[0,0,800,600]}:layoutForTarget(net.target,net.sides,net.base,net.height,0,0,net);
  const originalLabels=plan.polyhedron?problemDisplayLabels(plan.polyhedron,'paper'):Object.fromEntries((layout?.faces??[]).map(f=>[f.id,{face:net.photo?.labels[f.id]??'',vertices:net.photo?.annotations?.[f.id]?.vertices??[],edges:net.photo?.annotations?.[f.id]?.edges??[]}]));
  const available=labelKindsPresent(originalLabels),options=enabledLabelKinds(labelOptions,available);
  const originalMarkers=layout?polygonSvgMarkers(layout.faces,originalLabels,options):[];
  return <div className="photo-result-content"><div className="photo-result-title"><strong>{summary}</strong><span>{plan.source==='net'?'保留原展开图排列':'代表性展开示意'}</span></div>
    {layout?<svg className="photo-model-preview" viewBox={layout.viewBox.join(' ')} aria-label="待导入的展开图预览">{layout.faces.map(f=><g key={f.id}>{f.circle?<circle cx={f.circle.cx} cy={f.circle.cy} r={f.circle.r} fill={f.color} stroke="var(--ink-1)"/>:f.path?<path d={f.path} fill={f.color} stroke="var(--ink-1)"/>:<polygon points={pointsString(f.points??[])} fill={f.color} stroke="var(--ink-1)"/>}</g>)}<NetSvgLabels markers={originalMarkers} size={18}/></svg>:plan.polyhedron?null:<p className="photo-combination-preview">{plan.parts.map((p,i)=><span key={i}>部件 {i+1} · {({cube:'正方体',cuboid:'长方体',prism:'棱柱',pyramid:'棱锥',pyramidFrustum:'棱台',cylinder:'圆柱',cone:'圆锥',frustum:'圆台'}[p.target])}</span>)}</p>}
    {plan.polyhedron&&<PaperPlanPreview plan={plan} options={options}/>}
    {plan.target!=='combination'&&<details><summary className="cursor-pointer text-small text-primary">标记显示设置</summary><LabelControls options={labelOptions} onChange={setLabelOptions} question available={available}/></details>}
    <p className={foldable===false?'photo-warning':'photo-check'}>{foldable===false?'这张图不能按当前方式完全闭合，可进入试折观察。':foldable===true?'本地几何检查通过；请核对面上的数字和标记。':'结构检查通过；确认后在本地计算展开方案。'}</p>
    {warnings.length>0&&<ul className="photo-notes">{warnings.map((note,i)=><li key={i}>{note}</li>)}</ul>}
  </div>;
}

export function PhotoImportButton({disabled=false}:{disabled?:boolean}){
  const [open,setOpen]=useState(false),hydrated=useLabStore(s=>s.hydrationComplete);
  const [initial,setInitial]=useState<PhotoPlan|null>(null),[initialError,setInitialError]=useState('');
  useEffect(()=>{
    if(!hydrated)return;
    const controller=new AbortController();let sequence=0;
    const receive=async()=>{const hash=window.location.hash;if(!hash.startsWith('#geometry=')&&!hash.startsWith('#question='))return;const version=++sequence;history.replaceState(history.state,'',window.location.pathname+window.location.search);try{const id=hash.slice(10),plan=hash.startsWith('#question=')?await loadQuestion(id,controller.signal):photoPlanFromHash(hash);if(controller.signal.aborted||version!==sequence)return;if(!plan)throw new Error('未找到这道题，请使用题图导入。');setInitial(plan);setInitialError('');}catch(error){if(controller.signal.aborted||version!==sequence)return;setInitial(null);setInitialError(error instanceof Error?error.message:'题图链接无效。');}setOpen(true);};
    void receive();window.addEventListener('hashchange',receive);return()=>{controller.abort();window.removeEventListener('hashchange',receive);};
  },[hydrated]);
  return <><Button variant="outline" className="photo-import-trigger" disabled={disabled} onClick={()=>{setInitial(null);setInitialError('');setOpen(true);}}><FileJson/><span>题图导入</span></Button>{open&&<PhotoImportDialog key={initial?JSON.stringify(initial):initialError} initialPlan={initial} initialError={initialError} onClose={()=>setOpen(false)}/>}</>;
}

export function PhotoImportDialog({onClose,initialPlan=null,initialError=''}:{onClose:()=>void;initialPlan?:PhotoPlan|null;initialError?:string}){
  const dialog=useRef<HTMLDialogElement>(null),modelFile=useRef<HTMLInputElement>(null),imageFile=useRef<HTMLInputElement>(null),generation=useRef(0);
  const [photo,setPhoto]=useState<PhotoImage|null>(null),[error,setError]=useState(initialError),[plan,setPlan]=useState<PhotoPlan|null>(initialPlan);
  const [manual,setManual]=useState(''),[copied,setCopied]=useState(false),[showPrompt,setShowPrompt]=useState(false),[loading,setLoading]=useState(false),[resultSource,setResultSource]=useState(initialPlan?'来自题图链接 · 请核对后生成':'');
  useEffect(()=>{dialog.current?.showModal();return()=>{generation.current++;};},[]);
  const readModel=(value:string)=>{setError('');setPlan(null);try{setPlan(parsePhotoText(value));setResultSource('从 JSON 导入 · 尚未加入工作区');}catch(e){setError(e instanceof Error?e.message:'题图数据格式有误。');}};
  const readFile=async(file:File,kind:'image'|'model')=>{const version=++generation.current;setLoading(true);setError('');try{if(kind==='image'){const image=await readPhoto(file);if(generation.current===version)setPhoto(image);}else{if(file.size>100000)throw new Error('题图文件需小于 100 KB。');const value=await file.text();if(generation.current===version)readModel(value);}}catch(e){if(generation.current===version)setError(e instanceof Error?e.message:'文件读取失败。');}finally{if(generation.current===version)setLoading(false);}};
  const apply=()=>{if(!plan)return;try{const result=preparePhotoPlan(plan,currentDocument(),`photo-${Date.now()}`);useLabStore.getState().replaceDocument(result.document);useLabStore.getState().setStatus(`${result.summary}已生成。${result.foldable===false?'原图无法完全闭合，可慢放试折。':'点折叠、展开或拖动进度条观察。'}`);onClose();}catch(e){setError(e instanceof Error?e.message:'生成题图失败。');}};
  const canApply=useMemo(()=>{if(!plan)return false;try{preparePhotoPlan(plan,currentDocument(),'check');return true;}catch{return false;}},[plan]);
  const copy=async()=>{try{await navigator.clipboard.writeText(PHOTO_CHAT_PROMPT);setCopied(true);}catch{setShowPrompt(true);}};
  return <dialog ref={dialog} className="photo-dialog" aria-labelledby="photo-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="photo-dialog-header"><div><h2 id="photo-title">题图导入</h2></div><Button variant="ghost" aria-label="关闭题图导入" onClick={onClose}><X/></Button></div>
    <div className="photo-dialog-body"><section className="photo-upload-section" aria-label="选择题图">
      <QuestionLibrary onSelect={q=>{setError('');setPlan(q);setResultSource('按题图重建 · 请核对图形');}}/>
      <details className="photo-import-result"><summary>新增题目的方法</summary>
      <p className="photo-help">可将题目转为结构化几何 JSON，或用自己信任的 AI 工具生成 JSON 后导入。本站不会调用 AI API。</p>
      <p className="photo-help">复制下方模型格式说明，生成后从文件或数据导入，核对图形再试折。</p>
      <Button variant="outline" onClick={()=>void copy()}><Copy/>{copied?'识图说明已复制':'复制识图说明'}</Button><button className="photo-demo-button" onClick={()=>setShowPrompt(v=>!v)}>查看说明</button>
      {showPrompt&&<textarea aria-label="识图说明" readOnly value={PHOTO_CHAT_PROMPT} onFocus={e=>e.target.select()}/>}</details>
      <Button variant="ghost" disabled={loading} onClick={()=>imageFile.current?.click()}><ImagePlus/>添加对照照片</Button>
      <input ref={imageFile} type="file" accept="image/*" hidden aria-label="本地对照题图" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void readFile(f,'image');}}/>
      {photo&&<img className="photo-reference" src={photo.dataUrl} alt="仅在本地显示的原题照片"/>}
      <div className="photo-example-list"><p>先试试内置演示</p><button onClick={()=>{setError('');setPlan(PHOTO_DEMO);setResultSource('内置演示样例 · 非照片识别结果');}}>数字骰子 · 四选项验证</button><button onClick={()=>{setError('');setPlan(CUT_CORNER_DEMO);setResultSource('内置演示样例 · 非照片识别结果');}}>长方体切角 · 点棱面对应</button></div>
    </section><section className="photo-review-section" aria-label="核对图形"><h3>图形预览</h3>
      <details className="photo-import-result"><summary>从文件或数据导入</summary>
      <Button variant="outline" disabled={loading} onClick={()=>modelFile.current?.click()}><FileJson/>{loading?'正在读取…':'导入题图文件'}</Button>
      <input ref={modelFile} type="file" accept=".json,application/json" hidden aria-label="导入题图文件" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void readFile(f,'model');}}/>
      <textarea aria-label="识别结果 JSON" placeholder="粘贴题图数据" value={manual} maxLength={100000} onChange={e=>setManual(e.target.value)}/><Button variant="outline" disabled={!manual.trim()||loading} onClick={()=>readModel(manual)}>读取并预览</Button></details>
      {plan?<><p className="photo-source">{resultSource}</p><h4>{plan.title}</h4><PlanPreview plan={plan}/><Button className="photo-apply" disabled={!canApply||loading} onClick={apply}><Check/>确认图形，生成折叠</Button></>:<div className="photo-review-empty"><p>选题后预览展开图。</p></div>}
      {error&&<p role="alert" className="photo-error">{error}</p>}
    </section></div>
  </dialog>;
}
