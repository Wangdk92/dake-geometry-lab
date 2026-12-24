import { describe, it, expect } from 'vitest';
import { problemDisplayLabels } from './polyhedron-problem';
import { questionDisplayLabels, questionLabels } from './question-geometry';
import { buildPolyhedronFold } from './net-folding';
import { cornerCutExample } from './polyhedron-problem';
const words=(labels:ReturnType<typeof problemDisplayLabels>)=>Object.values(labels).flatMap(f=>[f.face,...f.vertices,...f.edges]).filter(Boolean);
const unmarked=()=>{const data=cornerCutExample();data.vertexLabels=undefined;data.faces=data.faces.map(f=>({...f,label:''}));return data;};
describe('original marks versus optional automatic numbering',()=>{
  it('hides generated labels on an unmarked original solid',()=>{
    const data=unmarked();for(const side of ['paper','solid'] as const)expect(words(problemDisplayLabels(data,side))).toEqual([]);
    data.faces[0].label='★';
    for(const side of ['paper','solid'] as const){expect(words(problemDisplayLabels(data,side))).toEqual(['★']);expect(words(problemDisplayLabels(data,side,true)).length).toBeGreaterThan(20);}
  });
  it('retains original point and edge marks',()=>{
    const data=unmarked();data.vertexLabels=data.vertices.map((_,i)=>i===0?'P':'');data.faces[0].edgeLabels=data.faces[0].vertices.map((_,i)=>i===0?'k':'');
    expect(new Set(words(problemDisplayLabels(data,'paper')))).toEqual(new Set(['P','k']));
    expect(problemDisplayLabels(data,'solid')[data.faces[0].id].edges[0]).toBe('k');
  });
  it('keeps paper and solid labels separate',()=>{
    const data=unmarked();const f=data.faces[0];f.edgeLabels=f.vertices.map((_,i)=>i===0?'2':'');f.solidEdgeLabels=f.vertices.map((_,i)=>i===0?'A':'');
    expect(problemDisplayLabels(data,'paper')[f.id].edges[0]).toBe('2');
    expect(problemDisplayLabels(data,'solid')[f.id].edges[0]).toBe('A');
  });
  it('keeps standard question marks separate from tracking map',()=>{
    const panels=buildPolyhedronFold('cube',4,2,2,0,0),id=panels[0].id;
    const names={[id]:'5'},annotations={[id]:{vertices:['P','','',''],edges:['k','','','']}};
    const canonical=questionLabels(panels,true,names,annotations),original=structuredClone(canonical);
    expect(new Set(words(questionDisplayLabels(canonical,names,annotations)))).toEqual(new Set(['5','P','k']));
    expect(canonical).toEqual(original);
  });
});
