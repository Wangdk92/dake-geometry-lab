'use client';

import { Activity, Component, lazy, Suspense, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { Box, Boxes, Check, Download, FileJson, Flame, Grid3X3, HelpCircle, Import, Redo2, Save, Undo2, X } from 'lucide-react';

import { mainWorkbench } from '@/lib/workbench-navigation';
import { CubeWorkbench } from '@/components/cube-workbench';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { currentDocument, hydrateWorkspace, travelHistory, useLabStore, useTemporalStore } from '@/lib/store';
import { validateImportedDocument } from '@/lib/geometry';
import { InteractionLockContext, useInteractionLocks } from '@/components/interaction-lock';
import brandStyles from './geometry-brand.module.css';

const NetWorkbench = lazy(() => import('./net-workbench').then(({ NetWorkbench }) => ({ default: NetWorkbench })));
const PolyhedronWorkbench = lazy(() => import('./polyhedron-workbench').then(({ PolyhedronWorkbench }) => ({ default: PolyhedronWorkbench })));
const CompositeWorkbench = lazy(() => import('./composite-workbench').then(({ CompositeWorkbench }) => ({ default: CompositeWorkbench })));
const SolidWorkbench = lazy(() => import('./solid-workbench').then(({ SolidWorkbench }) => ({ default: SolidWorkbench })));
const SomaWorkbench = lazy(() => import('./soma-workbench').then(({ SomaWorkbench }) => ({ default: SomaWorkbench })));
const TilingWorkbench = lazy(() => import('./tiling-workbench').then(({ TilingWorkbench }) => ({ default: TilingWorkbench })));
const MatchstickWorkbench = lazy(() => import('./matchsticks/matchstick-workbench').then(({ MatchstickWorkbench }) => ({ default: MatchstickWorkbench })));

function WorkbenchLoading() {
  return <div className="workbench-loading" role="status"><span>正在打开工作台…</span></div>;
}

const tools = [
  { id: 'cubes' as const, label: '单位方块', icon: Boxes },
  { id: 'solids' as const, label: '立体图形', icon: Box },
  { id: 'tiling' as const, label: '密铺', icon: Grid3X3 },
  { id: 'matchsticks' as const, label: '火柴棍', icon: Flame },
];

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

class WorkbenchErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Workbench render failed', error, info.componentStack); }
  render() {
    if (this.state.failed) return <div className="grid flex-1 place-items-center p-6"><div role="alert" className="max-w-md border-t border-border py-4 text-center"><h2 className="text-title-m">工作台加载失败</h2><p className="mt-2 text-small text-muted-foreground">项目数据已保留。</p><Button size="lg" className="mt-4" onClick={() => this.setState({ failed: false })}>重新打开</Button></div></div>;
    return this.props.children;
  }
}

export function GeometryLab() {
  const interaction = useInteractionLocks();
  const activeTool = useLabStore((state) => state.activeTool);
  const netSource = useLabStore((state) => state.netSource);
  const polyhedron = useLabStore((state) => state.net.polyhedron);
  const setTool = useLabStore((state) => state.setTool);
  const status = useLabStore((state) => state.status);
  const storageReady = useLabStore((state) => state.storageReady);
  const setStatus = useLabStore((state) => state.setStatus);
  const replaceDocument = useLabStore((state) => state.replaceDocument);
  const pastCount = useTemporalStore((state) => state.pastStates.length);
  const futureCount = useTemporalStore((state) => state.futureStates.length);
  const [helpOpen, setHelpOpen] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(false);
  const [matchsticksVisited, setMatchsticksVisited] = useState(false);
  const checkedWebgl = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    void hydrateWorkspace().then(()=>{const tool=new URLSearchParams(window.location.search).get('tool');if(tool==='nets'||tool==='matchsticks')useLabStore.getState().setTool(tool);});
  }, []);

  const needsWebgl = activeTool !== 'tiling' && activeTool !== 'matchsticks';
  useEffect(() => {
    if (!needsWebgl || checkedWebgl.current) return;
    const frame = window.requestAnimationFrame(() => {
      const tool = useLabStore.getState().activeTool;
      if (tool === 'tiling' || tool === 'matchsticks') return;
      checkedWebgl.current = true;
      const canvas = document.createElement('canvas');
      try {
        const context = canvas.getContext('webgl2');
        setWebglAvailable(Boolean(context));
        context?.getExtension('WEBGL_lose_context')?.loseContext();
      } catch { setWebglAvailable(false); }
    });
    return () => { window.cancelAnimationFrame(frame); };
  }, [needsWebgl]);

  useEffect(() => {
    if (activeTool === 'matchsticks') setMatchsticksVisited(true);
  }, [activeTool]);

  useEffect(() => {
    const storageError = () => useLabStore.getState().markStorageUnavailable();
    window.addEventListener('geometry-lab-storage-error', storageError);
    return () => window.removeEventListener('geometry-lab-storage-error', storageError);
  }, [setStatus]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (helpOpen) { if (event.key === 'Escape') { event.preventDefault(); setHelpOpen(false); } return; }
      const target = event.target as HTMLElement;
      if(target.closest('dialog'))return;
      if (target.matches('input, textarea, select') || target.isContentEditable) return;
      if (useLabStore.getState().activeTool === 'matchsticks') return;
      const editingKey = event.key === 'Delete' || event.key === 'Backspace' || ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase()));
      if (editingKey && interaction.isLocked()) { event.preventDefault(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        travelHistory(event.shiftKey ? 'redo' : 'undo');
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); travelHistory('redo'); }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        const state = useLabStore.getState();
        if (state.activeTool === 'cubes') state.removeSelectedCube();
        else if (state.activeTool === 'solids' && state.selectedPiece) state.removePiece(state.selectedPiece);
        else if (state.activeTool === 'nets' && state.selectedNetTile) state.removeNetTile(state.selectedNetTile);
        else if (state.activeTool === 'tiling' && state.selectedTilingTile) state.removeTilingTile(state.selectedTilingTile);
      }
    };
    window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard);
  }, [helpOpen, interaction.isLocked]);

  useEffect(() => {
    const dialog = helpDialogRef.current;
    if (helpOpen && dialog && !dialog.open) dialog.showModal();
  }, [helpOpen]);

  const registerCanvas = (canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
    if (!canvas || canvas.dataset.geometryLabListeners) return;
    canvas.dataset.geometryLabListeners = 'true';
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      window.requestAnimationFrame(() => {
        if (canvasRef.current === canvas && canvas.isConnected) setStatus('3D 画布连接已中断，正在尝试恢复；作品数据仍已保留。');
      });
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (canvasRef.current === canvas && canvas.isConnected) {
        setWebglAvailable(true);
        setStatus('3D 画布已恢复。');
      }
    });
  };

  const exportProject = () => {
    const json = JSON.stringify(currentDocument(), null, 2); downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), '大可图形空间系统项目.json'); setStatus('已导出完整项目文件。');
  };

  const importProject = async (file: File) => {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('项目文件不能超过 5 MB。');
      const text = await file.text(); const document = validateImportedDocument(JSON.parse(text));
      if (interaction.isLocked()) throw new Error('请等当前动作完成，或先暂停折叠动画，再导入。');
      replaceDocument(document); useLabStore.temporal.getState().clear();
    } catch (error) { setStatus(error instanceof Error ? `导入失败：${error.message}` : '导入失败。'); }
    if (importRef.current) importRef.current.value = '';
  };

  const exportPng = () => {
    const canvas = canvasRef.current; if (!canvas?.isConnected) { setStatus('当前没有可导出的 3D 画布。'); return; }
    const name = { cubes: '单位方块', solids: '立体模型', soma: '立体七巧板', nets: '展开图', tiling: '密铺', matchsticks: '火柴棍' }[activeTool];
    canvas.toBlob((blob) => { if (blob) { downloadBlob(blob, `${name}.png`); setStatus('已导出 PNG 图片。'); } else setStatus('PNG 导出失败，请重试。'); }, 'image/png');
  };

  const exportSvg = (content: string, name: string) => { downloadBlob(new Blob([content], { type: 'image/svg+xml;charset=utf-8' }), name); setStatus('已导出 SVG 图形。'); };

  const undo = () => { if (!interaction.isLocked()) travelHistory('undo'); };
  const redo = () => { if (!interaction.isLocked()) travelHistory('redo'); };

  const renderWorkbench = () => {
    if (activeTool === 'cubes') return <CubeWorkbench webglAvailable={webglAvailable} onCapture={registerCanvas} onExportPng={exportPng} />;
    if (activeTool === 'solids') return <SolidWorkbench webglAvailable={webglAvailable} onCapture={registerCanvas} onExportPng={exportPng} />;
    if (activeTool === 'soma') return <SomaWorkbench webglAvailable={webglAvailable} onCapture={registerCanvas} onExportPng={exportPng} />;
    if (activeTool === 'nets') return netSource ? <CompositeWorkbench webglAvailable={webglAvailable} onCapture={registerCanvas} onExportSvg={exportSvg}/> : polyhedron ? <PolyhedronWorkbench data={polyhedron} webglAvailable={webglAvailable} onCapture={registerCanvas} onExportSvg={exportSvg}/> : <NetWorkbench webglAvailable={webglAvailable} onCapture={registerCanvas} onExportSvg={exportSvg} />;
    return <TilingWorkbench onExportSvg={exportSvg} />;
  };

  return (
    <InteractionLockContext.Provider value={interaction.report}><main className="lab-app">
      <header className="lab-topbar">
        <img
          className={brandStyles.wordmark}
          src={import.meta.env.BASE_URL + "brand/dake-geometry-lab-header.svg"}
          alt="大可图形空间系统 · Dake Geometry Lab"
          width={182}
          height={70}
          loading="eager"
        />
        <div className="lab-file-actions">
          {activeTool === 'matchsticks' ? <><span className="save-indicator">火柴操作在本页保留</span><Button variant="ghost" className="size-10" aria-label="操作帮助" onClick={() => setHelpOpen(true)}><HelpCircle /></Button></> : <>
          <span className={`save-indicator ${storageReady ? '' : 'save-warning'}`} title={storageReady ? '作品自动保存在当前浏览器' : '请导出项目文件备份'}>{storageReady ? <Check size={14} /> : <Save size={14} />}{storageReady ? '已保存' : '未保存'}</span>
          <div className="history-actions"><Button variant="ghost" className="size-10" aria-label="撤销" title={interaction.locked ? '请等当前动作完成，折叠播放可先暂停' : '撤销 · Ctrl/⌘ Z'} onClick={undo} disabled={!pastCount || interaction.locked}><Undo2 /></Button><Button variant="ghost" className="size-10" aria-label="重做" title={interaction.locked ? '请等当前动作完成，折叠播放可先暂停' : '重做 · Ctrl/⌘ Shift Z'} onClick={redo} disabled={!futureCount || interaction.locked}><Redo2 /></Button></div>
          <DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" className="h-10 px-3" />}><FileJson />项目</DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52"><DropdownMenuItem className="min-h-11" onClick={exportProject}><Download />导出项目备份</DropdownMenuItem><DropdownMenuItem className="min-h-11" onClick={() => importRef.current?.click()}><Import />导入项目</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="min-h-11" onClick={() => setHelpOpen(true)}><HelpCircle />操作帮助与快捷键</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
          <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importProject(file); }} />
          </>}
        </div>
      </header>
      <div className="lab-shell">
        <nav aria-label="工作台" className="lab-rail">
          {tools.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-label={`切换到${label}`} onClick={() => setTool(id==='solids'?'nets':id)} aria-current={mainWorkbench(activeTool,netSource) === id ? 'page' : undefined}><span className="mode-icon"><Icon aria-hidden="true" size={23} /></span><span>{label}</span></button>)}
          <button className="rail-help" type="button" aria-label="帮助" onClick={() => setHelpOpen(true)}><HelpCircle size={21} /><span>帮助</span></button>
        </nav>
        <div className="lab-main">
          {activeTool !== 'matchsticks' && (
            <WorkbenchErrorBoundary key={activeTool}>
              <Suspense fallback={<WorkbenchLoading />}>{renderWorkbench()}</Suspense>
            </WorkbenchErrorBoundary>
          )}
          {(matchsticksVisited || activeTool === 'matchsticks') && (
            <Activity mode={activeTool === 'matchsticks' ? 'visible' : 'hidden'}>
              <WorkbenchErrorBoundary>
                <Suspense fallback={<WorkbenchLoading />}>
                  <div className="matchsticks-workspace"><MatchstickWorkbench /></div>
                </Suspense>
              </WorkbenchErrorBoundary>
            </Activity>
          )}
          <footer className="lab-statusbar"><output aria-live="polite" aria-atomic="true" title={status}>{status}</output><span>{activeTool === 'matchsticks' ? '点火柴试取 · 点虚线放回' : 'Ctrl / ⌘ Z 撤销'}</span></footer>
        </div>
      </div>

      {helpOpen && (
        <dialog ref={helpDialogRef} aria-modal="true" aria-labelledby="help-title" onCancel={() => setHelpOpen(false)} className="lab-help-dialog fixed inset-0 z-[100] m-0 h-full max-h-none w-full max-w-none place-items-center border-0 bg-foreground/40 p-4 open:grid">
          <button type="button" aria-label="关闭帮助" className="absolute inset-0 cursor-default" onClick={() => setHelpOpen(false)} />
          <div className="lab-help-card relative max-h-[90vh] w-full max-w-2xl overflow-auto rounded-md border bg-card p-5">
            <div className="flex items-start justify-between gap-4"><h2 id="help-title" className="text-title-l">操作帮助</h2><Button autoFocus variant="ghost" size="icon-lg" className="size-11" aria-label="关闭帮助" onClick={() => setHelpOpen(false)}><X /></Button></div>
            <div className="mt-4 grid gap-x-5 sm:grid-cols-2">
              {[
                ['单位方块', '点击方块外露面后用“＋”添加；拖动三轴手柄移动到整数网格。'],
                ['立体图形', '单个立体可直接调尺寸、展开和折叠；组合立体先添加模型，选面拼接后再展开。'],
                ['立体七巧板', '从画布下方选择彩块，在“搭建”中逐格移动、绕 X/Y/Z 轴旋转；上方可一键拼成并切换 240 种方案。'],
                ['标准视图', '主视、左视、顶视等是观察的起点；随后直接拖动就能旋转。双指平移、捏合缩放。'],
                ['展开图', '常见立体支持小数尺寸与多种展开布局，包含长方体、圆台和正棱台。可慢放、暂停、反向展开；数据页可导出 SVG。'],
                ['密铺', '正多边形顶点会显示内角和；360° 是局部闭合，小于或大于 360° 分别表示缺口或冲突。'],
                ['火柴棍', '点火柴试取，点虚线放回；可逐步撤销。选照片或拍照后可框选、补画、删除误识的线段。照片只在当前设备处理。切换工作台会保留操作，刷新页面会重置。'],
              ].map(([title, body]) => <div key={title} className="border-t border-border py-3"><h3 className="text-lead font-semibold">{title}</h3><p className="mt-1 text-small text-muted-foreground">{body}</p></div>)}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-caption text-muted-foreground"><span>Ctrl / ⌘ Z 撤销</span><span>Ctrl / ⌘ Y 重做</span><span>Delete 删除选中项</span></div>
            {activeTool !== 'matchsticks' && <div className="mt-5 grid gap-2 sm:grid-cols-2"><Button variant="outline" className="min-h-11" onClick={() => importRef.current?.click()}><FileJson /> 导入项目</Button><Button className="min-h-11" onClick={exportProject}><Download /> 导出完整项目</Button></div>}
          </div>
        </dialog>
      )}
    </main></InteractionLockContext.Provider>
  );
}
