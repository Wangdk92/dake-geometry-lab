import {describe,it,expect} from 'vitest';
import {initialDocument} from './geometry';
import {buildPolyhedronFold} from './net-folding';
import {polyhedronLabels} from './net-labels';
import {diceGeometry,checkDiceOption,questionLabels} from './question-geometry';
import {preparePhotoPlan,parsePhotoPlan} from './photo-geometry';
import {PHOTO_DEMO} from './photo-examples';
import {Vector3} from 'three';
import {cubeFoldPoses} from './cube-folding';

describe('local dice and correspondence checks',()=>{
  it('accepts exactly 24 rotations for each of the 11 cube nets, rejecting mirrors',()=>{
    for(let n=0;n<11;n++){
      const panels=buildPolyhedronFold('cube',4,2,2,n,0);let possible=0;
      for(const a of panels)for(const b of panels)for(const c of panels)if(new Set([a.id,b.id,c.id]).size===3){if(checkDiceOption(panels,{label:'X',top:a.id,front:b.id,right:c.id}).possible)possible++;}
      expect(possible).toBe(24);expect(diceGeometry(panels)?.opposite).toHaveLength(3);
      const geometry=diceGeometry(panels)!,state=cubeFoldPoses(panels,1);
      geometry.normals.forEach((outward,i)=>expect(outward.dot(new Vector3(0,0,1).applyQuaternion(state.poses[i].quaternion))).toBeGreaterThan(.999));
    }
  },20000);
  it('checks numbers such as 5 and 12 by geometry, and rejects opposite or mirrored faces',()=>{
    const {document}=preparePhotoPlan(parsePhotoPlan(PHOTO_DEMO),initialDocument()),net=document.net;
    const panels=buildPolyhedronFold('cube',net.sides,net.base,net.height,0,0,net.tiles,{...net,paperUnit:net.photo?.paperUnit});
    expect(net.photo?.labels['face-1']).toBe('12');
    const answers=net.photo!.options!.map(o=>checkDiceOption(panels,o));expect(answers.map(a=>a.possible)).toEqual([true,false,false,false]);expect(answers[2].reason).toContain('镜像');
    expect(checkDiceOption(panels,{label:'?',top:'none',front:'',right:''}).possible).toBeNull();
    expect(checkDiceOption([],PHOTO_DEMO.options![0]).possible).toBeNull();
  });
  it('merges cut-point aliases only when they meet at the same folded vertex',()=>{
    const panels=buildPolyhedronFold('cube',4,2,2,0,0),canonical=polyhedronLabels(panels,true);
    const first=panels[0],key=canonical[first.id].vertices[0];
    const other=panels.find(p=>p.id!==first.id&&canonical[p.id].vertices.includes(key))!;
    const a=['原A','','',''],b=Array(4).fill('');b[canonical[other.id].vertices.indexOf(key)]='原D';
    const labels=questionLabels(panels,true,{}, {[first.id]:{vertices:a},[other.id]:{vertices:b}});
    expect(labels[first.id].vertices[0]).toBe('原A / 原D');expect(labels[other.id].vertices).toContain('原A / 原D');
  });
});
