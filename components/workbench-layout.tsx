'use client';

import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChartNoAxesCombined, Maximize2, Minimize2, SlidersHorizontal, X, Expand, Shrink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLabStore } from '@/lib/store';
import { MAIN_WORKBENCHES, mainWorkbench } from '@/lib/workbench-navigation';
import { WorkbenchFlow } from './workbench-flow';
import { protectCanvasGestures } from '@/lib/canvas-gesture-guard';
import { InteractionLockContext } from '@/components/interaction-lock';
import {PhotoImportButton} from './photo-import';

const descriptions = {
  cubes: '搭方块，换个方向观察。',
  solids: '选两个相同的面，把立体图形拼起来。',
  soma: <>用 <span className="dake-number">7</span> 块拼成立方体。</>,
  nets: '选立体图形，观察它怎样展开和折叠。',
  tiling: '沿等长的边拼接，试着铺满平面。',
  matchsticks: '试着取走火柴，再数一数图形。',
};
const FOCUS_KEY = 'geometry-lab-focused-v1';

export function WorkbenchLayout({ left, center, right, actions, viewControls, contextControls, busy = false }: { left: ReactNode; center: ReactNode; right: ReactNode; actions?: ReactNode; viewControls?: ReactNode; contextControls?: ReactNode; busy?: boolean }) {
  const lockOwner = useId();
  const reportLock = useContext(InteractionLockContext);
  useLayoutEffect(() => { reportLock(lockOwner, busy); return () => reportLock(lockOwner, false); }, [lockOwner, busy, reportLock]);
  const tool = useLabStore((state) => state.activeTool);
  const source=useLabStore(s=>s.netSource);
  const question=useLabStore(s=>Boolean(s.net.photo||s.net.polyhedron));
  const main=mainWorkbench(tool,source);
  const title = MAIN_WORKBENCHES.find((item) => item.id === main)!.label;
  const hint = question && tool === 'nets' && !source ? '折叠题图，观察面、棱和点怎样对应。' : descriptions[tool];
  const surface=useRef<HTMLElement>(null);
  useEffect(()=>surface.current?protectCanvasGestures(surface.current):undefined,[]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [fullscreen,setFullscreen]=useState(false);
  const [fullscreenNotice,setFullscreenNotice]=useState(false);
  useEffect(()=>{const sync=()=>setFullscreen(Boolean(document.fullscreenElement));sync();document.addEventListener('fullscreenchange',sync);return()=>document.removeEventListener('fullscreenchange',sync);},[]);
  const changeFocus = (next: boolean) => {
    setFocused(next);
    setPanelOpen(!next && window.matchMedia('(min-width: 1000px)').matches);
    try { localStorage.setItem(FOCUS_KEY, String(next)); } catch { /* Focus also works without storage. */ }
  };
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('focus');
    let saved: string | null = null;
    try { saved = localStorage.getItem(FOCUS_KEY); } catch { /* Use the standard workspace view when storage is unavailable. */ }
    const next = requested === '1' || (requested !== '0' && saved === 'true');
    setFocused(next);
    setPanelOpen(!next && window.matchMedia('(min-width: 1000px)').matches);
  }, []);
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='Escape' && !document.fullscreenElement) setPanelOpen(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  const toggleFullscreen=async()=>{
    if(document.fullscreenElement){try { await document.exitFullscreen(); } catch { setFullscreenNotice(true); } return;}
    changeFocus(true);
    setFullscreenNotice(false);
    try {if(!document.documentElement.requestFullscreen)throw new Error('unsupported');await document.documentElement.requestFullscreen();}
    catch {setFullscreenNotice(true);useLabStore.getState().setStatus('已进入专注画布；此浏览器暂不支持全屏。');}
  };
  const [panel, setPanel] = useState('tools');
  const open = panelOpen;
  return <section ref={surface} className="lab-workbench" data-focused={focused}>
    <div className="workbench-heading">
      <div className="workbench-title">{focused ? <select className="focused-tool-select" aria-label="切换工作台" value={main} onChange={event => useLabStore.getState().setTool(event.target.value==='solids'?'nets':event.target.value as 'cubes'|'tiling'|'matchsticks')}>{MAIN_WORKBENCHES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select> : <h1>{title}</h1>}<p>{hint}</p></div>
      <div className="workbench-actions">{actions}
        <PhotoImportButton disabled={busy}/>
        {tool==='nets'&&!source&&<Button variant="outline" className="question-panel-toggle" onClick={()=>{setPanel('data');setPanelOpen(true);}}><ChartNoAxesCombined/><span>对应与验证</span></Button>}
        <Button variant="outline" className="panel-toggle" aria-label="显示或收起操作面板" aria-expanded={open} onClick={() => setPanelOpen(!open)}><SlidersHorizontal /><span>{tool==='nets'?'尺寸与展开方式':tool==='solids'?'添加与拼接':'操作'}</span></Button>
        <Button variant="ghost" className="focus-toggle" aria-label={focused ? '退出专注' : '专注画布'} aria-pressed={focused} title={focused ? '显示完整界面' : '专注画布'} onClick={() => changeFocus(!focused)}>{focused ? <Minimize2 /> : <Maximize2 />}<span>{focused?'完整界面':'专注'}</span></Button>
        <Button variant="outline" className="fullscreen-toggle" onClick={toggleFullscreen} aria-label={fullscreen?'退出全屏':'全屏'}>{fullscreen?<Shrink/>:<Expand/>}<span>{fullscreen?'退出全屏':'全屏'}</span></Button>
      </div>
    </div>
    {focused&&fullscreenNotice&&<p role="status" className="fullscreen-note">画布已铺满可用区域；此环境暂不支持浏览器全屏。</p>}
    <div className={`workspace-body ${open ? 'has-panel' : ''}`}>
      <div className="workspace-stage">
        <WorkbenchFlow />
        {contextControls}
        {viewControls}
        <section aria-label="实验画布" className="lab-canvas">{center}</section>
      </div>
      <aside aria-label="操作与数据" aria-hidden={!open} inert={!open} className="workspace-panel">
        <Tabs value={panel} onValueChange={setPanel} className="h-full min-h-0 gap-0">
          <div className="inspector-header">
            <TabsList className="w-full bg-secondary">
              <TabsTrigger value="tools"><SlidersHorizontal />{tool==='nets'?'展开方式':'搭建'}</TabsTrigger>
              <TabsTrigger value="data"><ChartNoAxesCombined />{tool==='nets'&&!source?'对应与验证':'数据'}</TabsTrigger>
            </TabsList>
            <Button variant="ghost" className="size-10 shrink-0" aria-label="收起操作面板" onClick={() => setPanelOpen(false)}><X /></Button>
          </div>
          <TabsContent value="tools" keepMounted className="lab-panel-scroll lab-build-panel">{left}</TabsContent>
          <TabsContent value="data" keepMounted className="lab-panel-scroll">{right}</TabsContent>
        </Tabs>
      </aside>
    </div>
  </section>;
}

export function PanelHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return <div className="lab-panel-heading"><p className="panel-eyebrow">{eyebrow}</p><h2>{title}</h2>{description && <p className="panel-description">{description}</p>}</div>;
}
export function MetricCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <div className="lab-metric"><dt>{label}</dt><dd className={/\d/.test(String(value)) ? 'dake-number' : undefined}>{value}</dd>{hint && <p>{hint}</p>}</div>;
}
export function StatusPill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' }) {
  return <div className={`status-pill status-${tone}`}>{children}</div>;
}
export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="section-label">{children}</p>;
}
