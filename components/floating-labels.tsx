'use client';
import {Html} from '@react-three/drei';
import {uniqueMarkers,type NetMarker} from '@/lib/net-labels';
import {SpaceLabel} from './net-labels';

/** Screen-facing text follows geometry, without raycast occlusion or changing depth order. */
export function GeometryLabels({markers}:{markers:NetMarker[]}){
  return <>{uniqueMarkers(markers).map((marker,index)=>{
    const layer=marker.kind==='vertices'?22:marker.kind==='edges'?21:20;
    return <Html key={marker.id??`${marker.kind}-${marker.text}-${index}`} position={marker.position} center occlude={false} zIndexRange={[layer,layer]} style={{pointerEvents:'none',transform:marker.kind==='vertices'?'translate(-8px,-10px)':undefined}}><SpaceLabel marker={marker}/></Html>;
  })}</>;
}
