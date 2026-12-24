// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {Vector3} from 'three';
import {GeometryLabels} from './floating-labels';
import type {NetMarker} from '@/lib/net-labels';

vi.mock('@react-three/drei',()=>({Html:({children,occlude,zIndexRange,position}:any)=><div data-occlusion={String(occlude)} data-layer={zIndexRange.join(',')} data-position={position.toArray().join(',')}>{children}</div>}));
afterEach(cleanup);
const marker=(id:string,text:string,x:number,y=0,z=0):NetMarker=>({id,text,kind:'edges',position:new Vector3(x,y,z)});

describe('stable labels during rotation and folding',()=>{
  it('keeps existing labels mounted and unoccluded as their projected positions change',()=>{
    const {rerender}=render(<GeometryLabels markers={[marker('a','A',1),marker('b','1',-1)]}/>);
    const originalA=screen.getByText('A'),originalOne=screen.getByText('1');
    for(let step=0;step<24;step++){
      const angle=step*Math.PI/12;
      rerender(<GeometryLabels markers={[marker('a','A',Math.cos(angle),.3,Math.sin(angle)),marker('b','1',-Math.cos(angle),-.3,-Math.sin(angle))]}/>);
      expect(screen.getByText('A')).toBe(originalA);expect(screen.getByText('1')).toBe(originalOne);
      for(const element of [originalA,originalOne]){expect(element.parentElement?.getAttribute('data-occlusion')).toBe('false');expect(element.parentElement?.getAttribute('data-layer')).toBe('21,21');}
    }
  });
  it('merges duplicate seam labels without remounting unrelated labels',()=>{
    const {rerender}=render(<GeometryLabels markers={[marker('a1','A',0),marker('a2','A',1),marker('b','B',2)]}/>);
    const existing=screen.getByText('B');expect(screen.getAllByText('A')).toHaveLength(2);
    rerender(<GeometryLabels markers={[marker('a1','A',0),marker('a2','A',0),marker('b','B',2)]}/>);
    expect(screen.getAllByText('A')).toHaveLength(1);expect(screen.getByText('B')).toBe(existing);
  });
});
