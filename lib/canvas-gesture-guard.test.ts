// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {protectCanvasGestures} from './canvas-gesture-guard';
it('contains gestures on the canvas while keeping inspector scrolling and ordinary taps',()=>{
  const root=document.createElement('div'),canvas=document.createElement('canvas'),input=document.createElement('input');root.appendChild(canvas);root.appendChild(input);document.body.appendChild(root);
  const dispose=protectCanvasGestures(root);
  const event=(type:string,x=100)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'touches',{value:[{clientX:x}]});return e;};
  let e=event('touchmove');canvas.dispatchEvent(e);expect(e.defaultPrevented).toBe(true);
  e=event('touchstart',5);canvas.dispatchEvent(e);expect(e.defaultPrevented).toBe(true);
  e=event('touchstart');canvas.dispatchEvent(e);expect(e.defaultPrevented).toBe(false);
  e=event('touchmove');input.dispatchEvent(e);expect(e.defaultPrevented).toBe(false);
  dispose();e=event('touchmove');canvas.dispatchEvent(e);expect(e.defaultPrevented).toBe(false);root.remove();
});
