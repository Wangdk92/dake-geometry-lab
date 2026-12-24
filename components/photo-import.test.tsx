// @vitest-environment jsdom
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {PhotoImportButton,PhotoImportDialog,PHOTO_DEMO} from './photo-import';
import {photoPlanLink} from '@/lib/photo-geometry';
import {initialDocument} from '@/lib/geometry';
import {useLabStore} from '@/lib/store';

vi.mock('@/lib/photo-image',()=>({readPhoto:vi.fn().mockResolvedValue({dataUrl:'data:image/jpeg;base64,photo',width:800,height:600})}));
beforeEach(()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({questions:[]})}));HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};useLabStore.setState({...initialDocument(),netSource:null,hydrationComplete:false});useLabStore.temporal.getState().clear();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();history.replaceState(null,'','/');});
describe('local-only question import',()=>{
  it('does not add generated labels to the initial question preview',async()=>{
    render(<PhotoImportDialog initialPlan={({...PHOTO_DEMO, options: undefined, faces: PHOTO_DEMO.faces.map(f=>({...f,label:''}))})} onClose={()=>{}}/>);
    await screen.findByRole('heading',{name:'示例题库'});
    expect(screen.getByLabelText('待导入的展开图预览').querySelectorAll('text')).toHaveLength(0);
  });
  it('preserves only the printed face, vertex and edge marks in a standard preview',async()=>{
    const plan={...PHOTO_DEMO,faces:PHOTO_DEMO.faces.map((f,i)=>({...f,label:i===0?'X':'',vertexLabels:i===0?['P','','','']:undefined,edgeLabels:i===0?['k','','','']:undefined}))};
    render(<PhotoImportDialog initialPlan={plan} onClose={()=>{}}/>);await screen.findByRole('heading',{name:'示例题库'});
    expect([...screen.getByLabelText('待导入的展开图预览').querySelectorAll('text')].map(t=>t.textContent).sort()).toEqual(['P','X','k']);
    fireEvent.click(screen.getByText('标记显示设置'));
    fireEvent.click(screen.getByRole('button',{name:'全部隐藏'}));
    expect(screen.getByLabelText('待导入的展开图预览').querySelectorAll('text')).toHaveLength(0);
    fireEvent.click(screen.getByRole('checkbox',{name:'棱标记'}));
    expect([...screen.getByLabelText('待导入的展开图预览').querySelectorAll('text')].map(t=>t.textContent)).toEqual(['k']);
  });
  it('waits for saved work before opening a model link and requires review before applying',async()=>{
    history.replaceState(null,'',new URL(photoPlanLink(window.location.origin,PHOTO_DEMO)).hash);
    render(<PhotoImportButton/>);expect(screen.queryByRole('button',{name:'确认图形，生成折叠'})).toBeNull();expect(window.location.hash).toContain('geometry=');
    act(()=>useLabStore.setState({hydrationComplete:true}));await screen.findByRole('button',{name:'确认图形，生成折叠'});expect(window.location.hash).toBe('');expect(useLabStore.getState().net.photo).toBeUndefined();
  });
  it('does not fetch or send a comparison photo',async()=>{
    const fetcher=vi.mocked(fetch);render(<PhotoImportDialog onClose={()=>{}}/>);
    fireEvent.change(screen.getByLabelText('本地对照题图'),{target:{files:[new File(['image'],'question.jpg',{type:'image/jpeg'})]}});
    await screen.findByAltText('仅在本地显示的原题照片');expect(fetcher).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:'识别这张题图'})).toBeNull();
  });
  it('keeps the dice demo clearly separate from recognition and preserves other work',async()=>{
    const before=useLabStore.getState().cubes,close=vi.fn();render(<PhotoImportDialog onClose={close}/>);
    await screen.findByRole('heading',{name:'示例题库'});
    fireEvent.click(screen.getByRole('button',{name:'数字骰子 · 四选项验证'}));expect(screen.getByText('内置演示样例 · 非照片识别结果')).toBeTruthy();expect(useLabStore.getState().net.photo).toBeUndefined();
    fireEvent.click(screen.getByRole('button',{name:'确认图形，生成折叠'}));expect(close).toHaveBeenCalledOnce();expect(useLabStore.getState().net.photo?.labels['face-0']).toBe('5');expect(useLabStore.getState().cubes).toEqual(before);
  });
  it('rejects invalid pasted data and imports a real cut-corner model',async()=>{
    render(<PhotoImportDialog onClose={()=>{}}/>);await screen.findByRole('heading',{name:'示例题库'});fireEvent.click(screen.getByText('从文件或数据导入'));fireEvent.change(screen.getByLabelText('识别结果 JSON'),{target:{value:'{}'}});fireEvent.click(screen.getByRole('button',{name:'读取并预览'}));expect(screen.getByRole('alert').textContent).toContain('版本');expect(useLabStore.getState().net.polyhedron).toBeUndefined();
    fireEvent.click(screen.getByRole('button',{name:'长方体切角 · 点棱面对应'}));fireEvent.click(screen.getByRole('button',{name:'确认图形，生成折叠'}));expect(useLabStore.getState().net.polyhedron?.faces).toHaveLength(7);
  });
});
