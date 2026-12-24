'use client';

import {labelWidth,type NetMarker} from '@/lib/net-labels';
import type {NetLabelMap} from '@/lib/net-labels';
import type {TrackedFeature} from '@/lib/question-geometry';
import type {Vec2} from '@/lib/geometry';

export function NetSvgFeature({faces,labels,feature,size=14}:{faces:{id:string;points?:Vec2[]}[];labels:NetLabelMap;feature:TrackedFeature|null;size?:number}){
  if(!feature)return null;
  return <g pointerEvents="none" aria-label="追踪中的点或棱">{faces.flatMap(face=>face.points?.flatMap((p,i)=>{
    if(labels[face.id]?.[feature.kind][i]!==feature.label)return [];
    const q=face.points![(i+1)%face.points!.length];
    return feature.kind==='vertices'?<circle key={`${face.id}-${i}`} cx={p[0]} cy={p[1]} r={size*.45} fill="var(--ochre)" stroke="var(--paper-1)" strokeWidth={2} vectorEffect="non-scaling-stroke"/>:<line key={`${face.id}-${i}`} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="var(--ochre)" strokeWidth={6} vectorEffect="non-scaling-stroke"/>;
  })??[])}</g>;
}

export function NetSvgLabels({markers,size=14}:{markers:NetMarker[];size?:number}) {
  return <g aria-label="几何编号" pointerEvents="none">
    {markers.map((marker,i)=>{
      const {kind,text,position}=marker;
      const x=position.x+(kind==='vertices'?-size*.65:0),y=position.y+(kind==='vertices'?-size*.65:0);
      const width=labelWidth(text,size);
      return <g key={marker.id??`${kind}-${text}-${i}`} transform={`translate(${x} ${y})`} data-label-kind={kind}>
        {kind!=='vertices'&&<rect x={-width/2} y={-size*.7} width={width} height={size*1.4} rx={kind==='faces'?size*.65:size*.2} fill="var(--paper-1)" stroke={kind==='faces'?'var(--ink-1)':undefined} strokeWidth={size*.08}/>}
        <text y={size*.35} textAnchor="middle" fontSize={size} className={/\d/.test(text) ? 'dake-number' : undefined} fill={kind==='edges'?'var(--action-deep)':'var(--ink-0)'} stroke={kind==='vertices'?'var(--paper-1)':undefined} strokeWidth={kind==='vertices'?size*.28:undefined} strokeLinejoin="round" paintOrder="stroke">{text}</text>
      </g>;
    })}
  </g>;
}

export function SpaceLabel({marker}:{marker:NetMarker}) {
  return <span className={`inline-flex h-5 min-w-5 select-none items-center justify-center whitespace-nowrap bg-card px-1 text-caption leading-none ${/\d/.test(marker.text) ? 'dake-number' : 'font-semibold'} ${marker.kind==='faces'?'rounded-[var(--radius-label)] border border-input text-foreground':marker.kind==='edges'?'rounded-[var(--radius-label)] text-primary':'rounded-[var(--radius-label)] text-foreground'}`}>{marker.text}</span>;
}
