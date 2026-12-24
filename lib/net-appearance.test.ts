import { describe,expect,it } from 'vitest';
import { clearNetFaceColors,NET_FACE_COLORS,nextNetFaceColor } from './net-appearance';
import { layoutForTarget,netFaceKit,documentToSvg,validateImportedDocument,initialDocument,type NetTarget } from './geometry';
import { buildPolyhedronFold } from './net-folding';

describe('face identity and visibility',()=>{
  it('gives every standard face its own color, also across both prism bases',()=>{
    for(const target of ['cube','prism','pyramid','cylinder','cone'] as NetTarget[]) for(let sides=3;sides<=12;sides++) for(let rotation=0;rotation<4;rotation++){
      const layout=layoutForTarget(target,sides,2,3,0,rotation);
      expect(new Set(layout.faces.map(face=>face.color)).size).toBe(layout.faces.length);
      expect(layout.faces.every(face=>NET_FACE_COLORS.includes(face.color as typeof NET_FACE_COLORS[number]))).toBe(true);
      if(target!=='cylinder'&&target!=='cone'&&target!=='frustum'){
        const panels=buildPolyhedronFold(target,sides,2,3,0,rotation);
        expect(Object.fromEntries(panels.map(p=>[p.id,p.color]))).toEqual(Object.fromEntries(layout.faces.map(f=>[f.id,f.color])));
        expect(netFaceKit(target,sides,2,3).map(t=>t.color)).toEqual(layout.faces.map(f=>f.color));
      }
      expect(documentToSvg('test',layout.faces,layout.viewBox)).not.toContain('fill-opacity');
    }
  });
  it('keeps colors stable through deletion and fills unused slots instead of repeating',()=>{
    const colors=Array.from(NET_FACE_COLORS);
    expect(nextNetFaceColor(colors.filter((_,i)=>i!==2))).toBe(NET_FACE_COLORS[2]);
    const used=new Set<string>(colors);
    for(let i=0;i<300;i++) {const next=nextNetFaceColor(used);expect(used.has(next)).toBe(false);used.add(next);}
  });
  it('upgrades legacy defaults, repairs duplicate colors and preserves geometry/custom unique colors',()=>{
    const old=netFaceKit('prism',4,2,3).map((face,i)=>({...face,color:['#7296e8','#ef8c79','#f0bd58','#71b89a','#f0bd58','#71b89a'][i]}));
    const document=initialDocument();document.net.tiles=old;
    const next=validateImportedDocument(document).net.tiles;
    expect(new Set(next.map(f=>f.color)).size).toBe(6);
    expect(next.map(({color,...geometry})=>geometry)).toEqual(old.map(({color,...geometry})=>geometry));
    expect(clearNetFaceColors(next)).toEqual(next);
    const custom=clearNetFaceColors([{color:'#123456'},{color:'#123456'},{color:NET_FACE_COLORS[0]}]);
    expect(custom[0].color).toBe('#123456');expect(custom[2].color).toBe(NET_FACE_COLORS[0]);
    expect(new Set(custom.map(f=>f.color)).size).toBe(3);
  });
});
