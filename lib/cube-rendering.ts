import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute, LineBasicMaterial, LineDashedMaterial, MeshBasicMaterial, MeshStandardMaterial, GreaterDepth, LessEqualDepth } from 'three';

export const CUBE_SIZE = .97;
export const CUBE_FILL = '#65a5df';
export const CUBE_OUTLINE = '#1e344f';
export const cubeDisplayColor = (color: string) => color.toLowerCase() === '#7296e8' ? CUBE_FILL : color;
export const CUBE_DRAW_ORDER = { depth: 10, fill: 20, hidden: 30, visible: 40 };

// Dither only the transient depth coverage: fading front layers progressively reveal layers behind.
// A settled layer (fade=1) has a solid depth mask without a dither pattern.
// Shared attribute makes all four passes follow exactly the same layer fade.
export function withCubeFade<T extends MeshBasicMaterial | MeshStandardMaterial | LineBasicMaterial | LineDashedMaterial>(material: T, depthOnly = false): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float cubeFade; varying float vCubeFade;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCubeFade = cubeFade;');
    shader.fragmentShader = 'varying float vCubeFade;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (vCubeFade < 0.015) discard;\n' + (depthOnly ? 'float coverage = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));\nif (vCubeFade < coverage) discard;' : 'diffuseColor.a *= vCubeFade;'));
  };
  material.customProgramCacheKey = () => depthOnly ? 'cube-depth-fade' : 'cube-color-fade';
  return material;
}

export function cubeMaterials() {
  return {
    depth: withCubeFade(new MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),true),
    fill: withCubeFade(new MeshStandardMaterial({ roughness: .85, metalness: 0, transparent: true, depthWrite: false, depthFunc: LessEqualDepth })),
    hidden: withCubeFade(new LineDashedMaterial({ color: '#557798', dashSize: .115, gapSize: .085, transparent: true, opacity: 0, depthWrite: false, depthFunc: GreaterDepth })),
    visible: withCubeFade(new LineBasicMaterial({ color: CUBE_OUTLINE, transparent: true, opacity: 1, depthWrite: false, depthFunc: LessEqualDepth })),
  };
}

export function cubeEdgeTemplate() {
  const box = new BoxGeometry(CUBE_SIZE,CUBE_SIZE,CUBE_SIZE);
  const edges = new EdgesGeometry(box);
  const positions = new Float32Array(edges.getAttribute('position').array);
  edges.dispose(); box.dispose();
  return positions;
}

export function cubeLineGeometry(capacity: number, template: Float32Array) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(new Float32Array(capacity*template.length),3));
  geometry.setAttribute('cubeFade',new Float32BufferAttribute(new Float32Array(capacity*template.length/3),1));
  const distances = new Float32Array(capacity*template.length/3);
  for(let i=0;i<distances.length;i++) distances[i] = i%2 === 0 ? 0 : CUBE_SIZE;
  geometry.setAttribute('lineDistance',new Float32BufferAttribute(distances,1));
  geometry.setDrawRange(0,0);
  return geometry;
}
