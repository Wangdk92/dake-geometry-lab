'use client';
import {useId} from 'react';
import {Checkbox} from './ui/checkbox';
import {Button} from './ui/button';
import {ALL_NET_LABELS,NO_NET_LABELS,type NetLabelOptions} from '@/lib/net-labels';

export function LabelControls({options,onChange,question=false,available=ALL_NET_LABELS}:{options:NetLabelOptions;onChange:(options:NetLabelOptions)=>void;question?:boolean;available?:NetLabelOptions}){
  const id=useId();
  return <fieldset className="mt-4 rounded-lg border border-border p-3">
    <legend className="px-1 text-small font-semibold text-secondary-foreground">{question?'原题标记':'几何编号'}</legend>
    <div className="space-y-1">{([['vertices','点标记'],['edges','棱标记'],['faces','面标记']] as const).map(([kind,title])=><div key={kind} className="flex min-h-10 items-center gap-3 text-small text-secondary-foreground">
      <Checkbox id={`${id}-${kind}`} aria-label={title} checked={options[kind]&&available[kind]} disabled={!available[kind]} onCheckedChange={checked=>onChange({...options,[kind]:Boolean(checked)})}/>
      <label htmlFor={`${id}-${kind}`} className="cursor-pointer">{title}{question&&!available[kind]&&<span className="ml-2 text-caption text-muted-foreground">原题未标</span>}</label>
    </div>)}</div>
    <Button variant="outline" className="mt-2 w-full" onClick={()=>onChange({...NO_NET_LABELS})}>全部隐藏</Button>
    <p className="mt-2 text-caption leading-5 text-muted-foreground">{question?'只使用原题标记，未标记处不补编号。':'自动编号默认关闭，可分别开启。'}</p>
  </fieldset>;
}
