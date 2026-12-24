'use client';
import {useState,useEffect} from 'react';
import {Input} from './ui/input';
export function DimensionInput({id,label,value,onChange,min=.1,max=30}:{id:string;label:string;value:number;onChange:(value:number)=>void;min?:number;max?:number}) {
  const [draft,setDraft]=useState(String(value));
  useEffect(()=>setDraft(String(value)),[value]);
  const commit=()=>{
    const parsed=Number(draft);
    if(!draft.trim()||!Number.isFinite(parsed)){setDraft(String(value));return;}
    const next=Math.round(Math.max(min,Math.min(max,parsed))*1000)/1000;
    setDraft(String(next));onChange(next);
  };
  return <label htmlFor={id} className="text-caption font-medium text-muted-foreground">{label}<Input id={id} type="number" inputMode="decimal" min={min} max={max} step="0.1" value={draft} onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} className="mt-1 h-11"/></label>;
}

