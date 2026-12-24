import { describe, expect, it } from 'vitest';
import { GreaterDepth, LessEqualDepth, OrthographicCamera, PerspectiveCamera, ShaderLib, Vector3, type WebGLRenderer } from 'three';
import { observationProjection, VIEW_CHANGE_MS, LAYER_CHANGE_MS, easeObservation } from './learning-motion';
import { CUBE_SIZE, cubeEdgeTemplate, cubeLineGeometry, cubeMaterials, CUBE_DRAW_ORDER } from './cube-rendering';

describe('continuous observation projection', () => {
  it('ends at exactly the native projections without changing target-plane scale', () => {
    for (const aspect of [.6,1.8]) {
      const distance=14, near=.01, far=180, h=distance*Math.tan(42*Math.PI/360);
      const perspective = new PerspectiveCamera(42,aspect,near,far);
      const orthographic = new OrthographicCamera(-h*aspect,h*aspect,h,-h,near,far);
      for (const [p,camera] of [[1,perspective],[0,orthographic]] as const) {
        const matrix = observationProjection(aspect,h,distance,p,near,far);
        for (const point of [new Vector3(2,3,-7),new Vector3(-1,-2,-14),new Vector3(3,1,-30)]) {
          expect(point.clone().applyMatrix4(matrix).distanceTo(point.clone().applyMatrix4(camera.projectionMatrix))).toBeLessThan(1e-12);
        }
      }
      for (const p of [0,.1,.25,.5,.8,1]) {
        const matrix=observationProjection(aspect,h,distance,p,near,far);
        expect(new Vector3(0,0,-near).applyMatrix4(matrix).z).toBeCloseTo(-1,10);
        expect(new Vector3(0,0,-far).applyMatrix4(matrix).z).toBeCloseTo(1,10);
        expect(new Vector3(0,h,-distance).applyMatrix4(matrix).y).toBeCloseTo(1,10);
        expect(Math.abs(matrix.determinant())).toBeGreaterThan(1e-10);
      }
    }
  });
  it('allows time to observe with gentle starts and stops', () => {
    expect(VIEW_CHANGE_MS).toBeGreaterThanOrEqual(1100);
    expect(LAYER_CHANGE_MS).toBeGreaterThanOrEqual(1000);
    expect(easeObservation(0)).toBe(0); expect(easeObservation(1)).toBe(1);
    expect(easeObservation(.1)).toBeLessThan(.05);
    expect(easeObservation(.9)).toBeGreaterThan(.95);
  });
});

describe('transparent cube depth and hidden lines', () => {
  it('uses all twelve real edges and restarts the dash pattern on every edge', () => {
    const template=cubeEdgeTemplate();
    expect(template.length).toBe(12*2*3);
    for(let i=0;i<template.length;i+=6) {
      const start=new Vector3().fromArray(template,i),end=new Vector3().fromArray(template,i+3);
      expect(start.distanceTo(end)).toBeCloseTo(CUBE_SIZE,6);
    }
    const geometry=cubeLineGeometry(27,template);
    const distances=geometry.getAttribute('lineDistance');
    expect(distances.count).toBe(27*24);
    for(let i=0;i<distances.count;i+=2) { expect(distances.getX(i)).toBe(0); expect(distances.getX(i+1)).toBeCloseTo(CUBE_SIZE,6); }
    geometry.dispose();
  });
  it('classifies lines against cube depth without transparent fills corrupting that depth', () => {
    const materials=cubeMaterials();
    expect(materials.depth.colorWrite).toBe(false); expect(materials.depth.depthWrite).toBe(true);
    expect(materials.fill.depthWrite).toBe(false);
    expect(materials.hidden.depthFunc).toBe(GreaterDepth);
    expect(materials.visible.depthFunc).toBe(LessEqualDepth);
    expect(Object.values(materials).every(m=>m.transparent)).toBe(true);
    expect(CUBE_DRAW_ORDER.depth).toBeLessThan(CUBE_DRAW_ORDER.fill);
    expect(CUBE_DRAW_ORDER.fill).toBeLessThan(CUBE_DRAW_ORDER.hidden);
    expect(CUBE_DRAW_ORDER.hidden).toBeLessThan(CUBE_DRAW_ORDER.visible);
    for(const [key,material] of Object.entries(materials)) {
      const source=key==='hidden'?ShaderLib.dashed:key==='fill'?ShaderLib.standard:ShaderLib.basic;
      const shader={vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,uniforms:{}};
      material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0],{} as WebGLRenderer);
      expect(shader.vertexShader).toContain('vCubeFade = cubeFade;');
      expect(shader.fragmentShader).toContain('if (vCubeFade < 0.015) discard;');
      if(key==='depth') expect(shader.fragmentShader).toContain('if (vCubeFade < coverage) discard;');
      else expect(shader.fragmentShader).toContain('diffuseColor.a *= vCubeFade;');
      material.dispose();
    }
  });
});
