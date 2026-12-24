import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {cornerCutExample,polyhedronSurface,buildProblemNets,problemFaceLabels} from './polyhedron-problem';
import {foldedCorners,openBoundaryCount} from './net-folding';
import {cubeFoldPoses} from './cube-folding';
import {parsePolyhedronData} from './polyhedron-data';
import {initialDocument,validateImportedDocument} from './geometry';
import {preparePhotoPlan,parsePhotoPlan} from './photo-geometry';
import {CUT_CORNER_DEMO} from './photo-examples';

describe('irregular polyhedron questions',()=>{
  it('reconstructs a real clipped cuboid and two valid folding trees',()=>{
    const data=cornerCutExample(),surface=polyhedronSurface(data),nets=buildProblemNets(data);
    expect(surface.edgeCount).toBe(15);expect(data.vertices).toHaveLength(10);expect(surface.faces).toHaveLength(7);expect(surface.faces.map(f=>f.points.length).sort()).toEqual([3,4,4,4,5,5,5]);
    expect(nets.length).toBeGreaterThan(0);
    for(const net of nets){
      expect(openBoundaryCount(net.panels)).toBe(0);
      for(const t of [0,.25,.5,.75,1])expect(cubeFoldPoses(net.panels,t).collisions).toEqual([]);
      const corners=foldedCorners(net.panels,1),byVertex=new Map<number,Vector3>();
      net.panels.forEach((panel,i)=>data.faces.find(f=>f.id===panel.id)!.vertices.forEach((v,j)=>{if(byVertex.has(v))expect(corners[i][j].distanceTo(byVertex.get(v)!)).toBeLessThan(1e-5);else byVertex.set(v,corners[i][j]);}));
    }
  },20000);
  it('preserves a supplied irregular net rather than selecting a template',()=>{
    const data=cornerCutExample(),net=buildProblemNets(data)[0];
    const exact={...data,faces:data.faces.map(f=>({...f,points:net.faces.find(p=>p.id===f.id)!.points!}))};
    const rebuilt=buildProblemNets(exact);expect(rebuilt).toHaveLength(1);expect(rebuilt[0].faces.map(f=>f.points)).toEqual(exact.faces.map(f=>f.points));expect(openBoundaryCount(rebuilt[0].panels)).toBe(0);
  },20000);
  it('rejects open shells, malformed faces, concave cuts and nonplanar faces',()=>{
    const data=cornerCutExample();expect(()=>polyhedronSurface({...data,faces:data.faces.slice(1)})).toThrow('闭合');
    const crossed=structuredClone(data);crossed.faces[0].vertices=[0,2,3,1];expect(()=>polyhedronSurface(crossed)).toThrow();
    const warped=structuredClone(data);warped.vertices[7][0]=2.8;expect(()=>polyhedronSurface(warped)).toThrow();
    const duplicate=structuredClone(data);duplicate.vertices.push(duplicate.vertices[0]);duplicate.vertexLabels!.push('Z');expect(()=>polyhedronSurface(duplicate)).toThrow('重复');
    expect(()=>parsePolyhedronData({...data,variant:99})).toThrow();
  });
  it('keeps the model, labels and assumptions through project save/import',()=>{
    const result=preparePhotoPlan(parsePhotoPlan(CUT_CORNER_DEMO),initialDocument());
    const restored=validateImportedDocument(JSON.parse(JSON.stringify(result.document)));
    expect(restored.net.polyhedron).toEqual(CUT_CORNER_DEMO.polyhedron);expect(restored.net.photo?.labels.cut).toBe('切面 PQR');
    expect(problemFaceLabels(restored.net.polyhedron!).cut.vertices).toEqual(['P','R','Q']);
    expect(()=>preparePhotoPlan({...CUT_CORNER_DEMO,source:'net'},initialDocument())).toThrow('平面坐标');
  });
});
