// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetWorkbench } from './net-workbench';
import { initialDocument,validateImportedDocument } from '@/lib/geometry';
import { useLabStore } from '@/lib/store';
import {preparePhotoPlan} from '@/lib/photo-geometry';
import {PHOTO_DEMO} from '@/lib/photo-examples';
import type {NetLabelMap,NetLabelOptions} from '@/lib/net-labels';

vi.mock('@/components/lab-scenes',()=>({NetPreviewScene:({progress,displayLabels,labelOptions}:{progress:number;displayLabels:NetLabelMap;labelOptions:NetLabelOptions})=><><output data-testid="fold-progress">{progress}</output><output data-testid="visible-labels">{JSON.stringify(displayLabels)}</output><output data-testid="visible-label-options">{JSON.stringify(labelOptions)}</output></>}));
vi.mock('@/components/polygon-canvas',()=>({TileCanvas:()=> <div>自由画布</div>}));
vi.mock('@/components/workbench-layout',()=>({
  WorkbenchLayout:({left,center,right,contextControls}:any)=><div>{contextControls}{left}{center}{right}</div>,
  PanelHeading:()=>null, SectionLabel:({children}:{children:React.ReactNode})=><div>{children}</div>,
  StatusPill:({children}:{children:React.ReactNode})=><span>{children}</span>, MetricCard:()=>null,
}));

beforeEach(()=>{
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia',vi.fn(()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
  vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>window.setTimeout(()=>callback(performance.now()),16));
  vi.stubGlobal('cancelAnimationFrame',(id:number)=>window.clearTimeout(id));
  useLabStore.setState({...initialDocument(),selectedNetTile:null});
  useLabStore.temporal.getState().clear();
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});
const mount=()=>render(<NetWorkbench webglAvailable onCapture={()=>{}} onExportSvg={()=>{}}/>);
const progress=()=>Number(screen.getByTestId('fold-progress').textContent);
const advance=(ms:number)=>act(()=>{vi.advanceTimersByTime(ms);});

describe('question label defaults',()=>{
  it('separately hides original marks without ever filling unmarked parts',()=>{
    const plan={...PHOTO_DEMO,faces:PHOTO_DEMO.faces.map((f,i)=>({...f,label:i===0?'原题标记':'',vertexLabels:i===0?['P','','','']:undefined,edgeLabels:i===0?['k','','','']:undefined}))};
    const load=(title:string)=>useLabStore.setState(preparePhotoPlan({...plan,title},initialDocument()).document);
    load('题一');mount();
    const visible=()=>JSON.parse(screen.getByTestId('visible-labels').textContent!) as NetLabelMap;
    const options=()=>JSON.parse(screen.getByTestId('visible-label-options').textContent!) as NetLabelOptions;
    const words=()=>Object.values(visible()).flatMap(f=>[f.face,...f.vertices,...f.edges]).filter(Boolean);
    expect(words()).toEqual(['原题标记','P','k']);
    fireEvent.click(screen.getByRole('checkbox',{name:'面标记'}));
    expect(options()).toEqual({faces:false,vertices:true,edges:true});expect(words()).toEqual(['原题标记','P','k']);
    act(()=>useLabStore.getState().updateNet({foldProgress:.5}));expect(options().faces).toBe(false);
    fireEvent.click(screen.getByRole('button',{name:'全部隐藏'}));expect(Object.values(options()).every(v=>!v)).toBe(true);
    fireEvent.click(screen.getByRole('checkbox',{name:'棱标记'}));expect(options()).toEqual({faces:false,vertices:false,edges:true});
    fireEvent.click(screen.getByRole('button',{name:/^棱$/}));
    const select=screen.getByLabelText('选择追踪对象'),items=[...select.querySelectorAll('option')];
    expect(items.map(o=>o.textContent)).toEqual(['请选择','k']);
    fireEvent.change(select,{target:{value:items[1].getAttribute('value')}});
    expect(options()).toEqual({faces:false,vertices:false,edges:true});expect(words()).toEqual(['原题标记','P','k']);
    act(()=>load('题二'));expect(words()).toEqual(['原题标记','P','k']);
    expect(options()).toEqual({faces:true,vertices:true,edges:true});
  });
  it('lets custom diagrams enable each kind and preserves custom origin after editing and saving',()=>{
    mount();fireEvent.click(screen.getByRole('checkbox',{name:'点标记'}));
    expect(JSON.parse(screen.getByTestId('visible-label-options').textContent!)).toEqual({vertices:true,edges:false,faces:false});
    fireEvent.click(screen.getByText('填写或纠正面上的数字'));
    const input=screen.getByLabelText('第 1 面的标记');fireEvent.change(input,{target:{value:'自选'}});fireEvent.blur(input);
    expect(useLabStore.getState().net.photo?.origin).toBe('custom');
    expect(validateImportedDocument({...initialDocument(),net:useLabStore.getState().net}).net.photo?.origin).toBe('custom');
    fireEvent.click(screen.getByRole('checkbox',{name:'面标记'}));
    expect(JSON.parse(screen.getByTestId('visible-label-options').textContent!)).toEqual({vertices:false,edges:false,faces:true});
    fireEvent.click(screen.getByRole('button',{name:'全部隐藏'}));
    expect(JSON.parse(screen.getByTestId('visible-label-options').textContent!)).toEqual({vertices:false,edges:false,faces:false});
  });
  it('does not enable automatic curved labels for an imported question',()=>{
    useLabStore.setState(preparePhotoPlan({...PHOTO_DEMO,source:'solid',target:'frustum',faces:[],options:undefined},initialDocument()).document);mount();
    expect(JSON.parse(screen.getByTestId('visible-label-options').textContent!)).toEqual({vertices:false,edges:false,faces:false});
  });
});

describe('folding playback interaction',()=>{
  it('runs slowly, pauses without jumping, and reverses from the current pose',()=>{
    mount();fireEvent.click(screen.getByRole('button',{name:'缓慢折叠'}));
    advance(1800);const folded=progress();expect(folded).toBeGreaterThan(.1);expect(folded).toBeLessThan(.4);
    fireEvent.click(screen.getByRole('button',{name:'暂停动画'}));advance(500);expect(progress()).toBe(folded);
    fireEvent.click(screen.getByRole('button',{name:'缓慢展开'}));expect(progress()).toBe(folded);
    advance(500);expect(progress()).toBeLessThan(folded);
    const reverse=progress();fireEvent.click(screen.getByRole('button',{name:'缓慢折叠'}));expect(progress()).toBe(reverse);
    advance(6500);expect(progress()).toBe(1);
  });
  it('changing the target cancels the old animation and resets the new shape',()=>{
    mount();fireEvent.click(screen.getByRole('button',{name:'缓慢折叠'}));advance(2000);
    fireEvent.click(screen.getByRole('button',{name:'棱锥'}));
    expect(progress()).toBe(1);advance(7000);expect(progress()).toBe(1);
  });
  it('speed changes continue from the current pose and labels start disabled',()=>{
    mount();expect(screen.getByRole('checkbox',{name:'点标记'}).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button',{name:'缓慢折叠'}));advance(2400);
    const before=progress();fireEvent.change(screen.getByLabelText('折叠速度'),{target:{value:'15000'}});
    expect(progress()).toBe(before);advance(1000);expect(progress()).toBeGreaterThan(before);expect(progress()).toBeLessThan(before+.1);
  });
});


describe('expanded solid controls',()=>{
  it('keeps all three decimal cuboid dimensions independent, selects each layout, and resets playback on resize',()=>{
    mount();fireEvent.click(screen.getByRole('button',{name:'长方体'}));
    for(const [label,value] of [['长 l','4.5'],['宽 w','2.25'],['竖直高 h','3.75']]) {
      const input=screen.getByLabelText(label);fireEvent.change(input,{target:{value}});fireEvent.blur(input);
    }
    expect(useLabStore.getState().net).toMatchObject({base:4.5,width:2.25,height:3.75});
    for(let i=1;i<=11;i++){fireEvent.click(screen.getByRole('button',{name:`第 ${i} 种展开图`}));expect(useLabStore.getState().net.cubeNetIndex).toBe(i-1);}
    fireEvent.click(screen.getByRole('button',{name:'缓慢折叠'}));advance(2000);expect(progress()).toBeGreaterThan(0);
    const width=screen.getByLabelText('宽 w');fireEvent.change(width,{target:{value:'1.1'}});fireEvent.blur(width);expect(progress()).toBe(0);advance(6500);expect(progress()).toBe(0);
  });
  it('keeps frustum radii valid, stops invalid fan layouts and exports exact circular arcs',()=>{
    const exported=vi.fn();render(<NetWorkbench webglAvailable onCapture={()=>{}} onExportSvg={exported}/>);
    fireEvent.click(screen.getByRole('button',{name:'圆台'}));
    const small=screen.getByLabelText('上底半径 r');fireEvent.change(small,{target:{value:'20'}});fireEvent.blur(small);
    expect(useLabStore.getState().net.topBase).toBe(1.9);
    fireEvent.click(screen.getByRole('button',{name:'错位连接 B'}));
    fireEvent.click(screen.getByRole('button',{name:'导出 SVG 展开图'}));
    expect(exported.mock.calls[0][0]).toContain('<path d=');expect(exported.mock.calls[0][0].match(/<circle/g)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button',{name:'棱台'}));
    act(()=>useLabStore.getState().updateNet({sides:3,base:10,topBase:.1,height:.2,layoutVariant:1}));
    expect(useLabStore.getState().net.layoutVariant).toBe(0);
    expect(screen.getByRole('button',{name:'扇形侧带 · 底接端部'}).hasAttribute('disabled')).toBe(true);
  });
});
