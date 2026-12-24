'use client';
import {useEffect,useMemo,useState} from 'react';
import type {CubeFoldPanel} from '@/lib/cube-folding';
import type {NetLabelMap} from '@/lib/net-labels';
import type {DiceOption} from '@/lib/polyhedron-data';
import {checkDiceOption,diceGeometry,featureFaces,type TrackedFeature} from '@/lib/question-geometry';
import {Button} from './ui/button';

export function QuestionInspector({panels,labels,originalLabels,cube,valid=true,feature,onFeature,selectedFace,onFace,options,onRename}:{panels:CubeFoldPanel[];labels:NetLabelMap;originalLabels?:NetLabelMap;cube:boolean;valid?:boolean;feature:TrackedFeature|null;onFeature:(v:TrackedFeature|null)=>void;selectedFace:string|null;onFace:(id:string|null)=>void;options?:DiceOption[];onRename?:(id:string,label:string)=>void}){
  const [kind,setKind]=useState<'faces'|'edges'|'vertices'>('faces'),[reveal,setReveal]=useState(false),[rows,setRows]=useState<DiceOption[]>([]),[showOpposite,setShowOpposite]=useState(false);
  useEffect(()=>{setRows(options?.length?options:Array.from('ABCD',label=>({label,top:'',front:'',right:''})));setReveal(false);setShowOpposite(false);onFeature(null);},[panels,options]);
  const geometry=useMemo(()=>cube&&valid?diceGeometry(panels):null,[panels,cube,valid]);
  const names=useMemo(()=>{
    const entries=new Map<string,Set<string>>();if(kind==='faces')return entries;
    for(const [id,value] of Object.entries(labels))value[kind].forEach((key,i)=>{const text=originalLabels?originalLabels[id]?.[kind][i]:key;if(text){const values=entries.get(key)??new Set<string>();values.add(text);entries.set(key,values);}});
    return entries;
  },[labels,originalLabels,kind]);
  const faceName=(id:string)=>originalLabels?(originalLabels[id]?.face||'未标记面'):(labels[id]?.face||`面 ${panels.find(p=>p.id===id)?.number??'?'}`);
  const namedPanels=originalLabels?panels.filter(p=>originalLabels[p.id]?.face):panels;
  const featureName=feature?(names.get(feature.label)?[...names.get(feature.label)!].join(' / '):originalLabels?'所选标记':feature.label):'';
  const changeKind=(next:typeof kind)=>{setKind(next);onFeature(null);onFace(null);};
  return <div className="question-inspector">
    <h3>面 · 棱 · 点对应</h3><div className="question-kind">{([['faces','面'],['edges','棱'],['vertices','点']] as const).map(([k,title])=><button key={k} aria-pressed={kind===k} onClick={()=>changeKind(k)}>{title}</button>)}</div>
    <label className="question-select-label">选择要追踪的{kind==='faces'?'面':kind==='edges'?'棱':'点'}
      <select aria-label="选择追踪对象" value={kind==='faces'?selectedFace??'':feature?.kind===kind?feature.label:''} onChange={e=>{if(kind==='faces')onFace(e.target.value||null);else onFeature(e.target.value?{kind,label:e.target.value}:null);}}>
        <option value="">请选择</option>{kind==='faces'?namedPanels.map(p=><option key={p.id} value={p.id}>{faceName(p.id)}{!originalLabels&&` · 第 ${p.number} 面`}</option>):[...names].map(([key,texts])=><option key={key} value={key}>{[...texts].join(' / ')}</option>)}
      </select>
    </label>
    {feature&&<p className="question-explanation">{featureName.includes(' / ')?`${featureName} 折合后对应同一个${kind==='vertices'?'顶点':'棱'}。`: `已高亮${kind==='vertices'?'点':'棱'} ${featureName}。`} 位于：{[...new Set(featureFaces(labels,feature).map(faceName))].join('、')}。{!valid?'当前试折未闭合，只追踪已连接面片。':'拖动折叠进度，查看分开的标记怎样合拢。'}</p>}
    {!feature&&<p className="photo-help">{originalLabels?'只列出原题已标记的对象；未标记的面可直接点选。':'选择对象可追踪二维与三维中的对应位置；编号可按需开启。'}</p>}
    {onRename&&<details className="question-edit-labels"><summary>填写或纠正面上的数字</summary>{panels.map(p=>{const value=(originalLabels??labels)[p.id]?.face??'';return <label key={p.id}>{originalLabels?faceName(p.id):`第 ${p.number} 面`}<input aria-label={`第 ${p.number} 面的标记`} maxLength={24} defaultValue={value} key={`${p.id}-${value}`} onBlur={e=>onRename(p.id,e.target.value)}/></label>;})}</details>}
    {cube&&<div className="dice-checker"><h3>骰子选项验证</h3><p className="photo-help">填写上面、正面和右面的原题标记。</p>
      <div className="dice-table"><div className="dice-table-head"><span>选项</span><span>上</span><span>正面</span><span>右面</span></div>{rows.map((row,i)=><div key={i}><div className="dice-table-row"><b className="dake-number">{row.label}</b>{(['top','front','right'] as const).map(position=><select key={position} aria-label={`${row.label}选项${{top:'上面',front:'正面',right:'右面'}[position]}`} value={row[position]} onChange={e=>{setRows(r=>r.map((o,j)=>j===i?{...o,[position]:e.target.value}:o));setReveal(false);}}><option value="">选择</option>{namedPanels.map(p=><option key={p.id} value={p.id}>{faceName(p.id)}{!originalLabels&&`（${p.number}）`}</option>)}</select>)}</div>{reveal&&(()=>{const result=checkDiceOption(panels,row);return <p className={`dice-answer ${result.possible===false?'dice-impossible':''}`}><strong>{result.possible===true?'面位置可行':result.possible===false?'可排除':'待确认'}</strong> · {result.reason}</p>;})()}</div>)}</div>
      <Button variant="outline" disabled={!geometry} onClick={()=>setReveal(v=>!v)}>{reveal?'收起验证结果':'验证这些选项'}</Button>
      {!geometry&&<p className="photo-warning">当前图形未通过正方体闭合检查，不能据此判断选项。</p>}
      {geometry&&<><button className="photo-demo-button" onClick={()=>setShowOpposite(v=>!v)}>{showOpposite?'收起相对面':'查看三组相对面'}</button>{showOpposite&&<p className="question-explanation">{geometry.opposite.map(([a,b])=>`${faceName(a)} ↔ ${faceName(b)}`).join('；')}。</p>}</>}
      <p className="photo-help">数字、箭头和花纹的朝向请对照原图。</p>
    </div>}
  </div>;
}
