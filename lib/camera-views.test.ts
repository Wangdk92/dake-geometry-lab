import { describe, expect, it } from 'vitest';
import { Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraPlan, DEFAULT_VIEW, selectCameraPreset, selectProjection, VIEW_PRESETS } from './camera-views';

const bounds = new Box3(new Vector3(-2,0,-1), new Vector3(4,3,5));
function makeCamera(preset: typeof VIEW_PRESETS[number]['id'], orthographic: boolean, box = bounds, width = 900, height = 600) {
  const plan = cameraPlan(box,preset,width,height);
  const camera = orthographic ? new OrthographicCamera(-width/2,width/2,height/2,-height/2,plan.near,plan.far) : new PerspectiveCamera(42,width/height,plan.near,plan.far);
  camera.position.copy(plan.position); camera.up.copy(plan.up); camera.quaternion.copy(plan.quaternion);
  if (orthographic) camera.zoom = plan.zoom;
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return { camera,plan };
}
describe('standard geometry views',()=>{
  it('uses true orthographic projection for every named view and perspective for free view',()=>{
    for (const preset of VIEW_PRESETS) expect(selectCameraPreset(DEFAULT_VIEW,preset.id).projection).toBe(preset.id==='free'?'perspective':'orthographic');
    expect(selectProjection(selectCameraPreset(DEFAULT_VIEW,'top'),'perspective').preset).toBe('free');
  });
  it('looks along the exact requested axis with stable top and bottom orientation',()=>{
    for (const preset of VIEW_PRESETS.filter(view=>view.id!=='free')) {
      const {camera,plan}=makeCamera(preset.id,true);
      const expected=new Vector3(...preset.direction).normalize().negate();
      expect(camera.getWorldDirection(new Vector3()).distanceTo(expected)).toBeLessThan(1e-12);
      const controls=new OrbitControls(camera,null);
      controls.target.copy(plan.target); controls.enableRotate=false; controls.update();
      expect(camera.getWorldDirection(new Vector3()).distanceTo(expected)).toBeLessThan(1e-12);
      expect(camera.up.toArray()).toEqual(preset.up);
      // No DOM was attached, so there are no event listeners to disconnect.
    }
  });
  it('orthographic views give equal screen size regardless of depth',()=>{
    const {camera}=makeCamera('front',true);
    const widthAt=(z:number)=>new Vector3(2,1,z).project(camera).x-new Vector3(1,1,z).project(camera).x;
    expect(widthAt(-8)).toBeCloseTo(widthAt(8),12);
    const {camera:perspective}=makeCamera('free',false);
    expect(perspective).toBeInstanceOf(PerspectiveCamera);
  });
  it('fits every corner in portrait and landscape, including large distant models',()=>{
    const boxes=[bounds,new Box3(new Vector3(700,-100,-50),new Vector3(950,300,50))];
    for(const box of boxes) for(const preset of VIEW_PRESETS) for(const orthographic of [true,false]) for(const [w,h] of [[900,600],[360,720]]) {
      const {camera,plan}=makeCamera(preset.id,orthographic,box,w,h);
      for(const x of [box.min.x,box.max.x]) for(const y of [box.min.y,box.max.y]) for(const z of [box.min.z,box.max.z]) {
        const p=new Vector3(x,y,z).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(1); expect(Math.abs(p.y)).toBeLessThan(1); expect(Math.abs(p.z)).toBeLessThan(1);
      }
      camera.position.copy(plan.target).add(new Vector3(...preset.direction).normalize().multiplyScalar(plan.maxDistance));camera.updateMatrixWorld();
      expect(Math.abs(plan.target.clone().project(camera).z)).toBeLessThan(1);
    }
  });
});
