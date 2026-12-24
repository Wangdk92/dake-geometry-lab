import { createInitialSomaState, validateSomaState, type SomaState } from '@/lib/soma';
import { clearNetFaceColors, NET_FACE_COLORS } from './net-appearance';
import {parsePolyhedronData,parseFaceAnnotations,parseDiceOptions,type PolyhedronData,type FaceAnnotations,type DiceOption} from './polyhedron-data';

export type Tool = 'cubes' | 'solids' | 'soma' | 'nets' | 'tiling' | 'matchsticks';
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type QuaternionTuple = [number, number, number, number];

export interface CubeCell {
  x: number;
  y: number;
  z: number;
  color: string;
}

export type SolidKind = 'prism' | 'pyramid' | 'cylinder' | 'cone' | 'frustum' | 'pyramidFrustum' | 'cuboid';
export const isRoundSolid = (kind: SolidKind) => ['cylinder','cone','frustum'].includes(kind);
export const isTruncatedSolid = (kind: SolidKind) => kind === 'frustum' || kind === 'pyramidFrustum';

export interface PieceInstance {
  id: string;
  kind: SolidKind;
  sides: number;
  base: number;
  height: number;
  topBase?: number;
  width?: number;
  position: Vec3;
  quaternion: QuaternionTuple;
  color: string;
}

export interface FaceConnection {
  id: string;
  aId: string;
  bId: string;
  aFace: string;
  bFace: string;
}

export type NetTarget = 'cube' | 'cuboid' | 'frustum' | 'pyramidFrustum' | SolidKind;
export type CurvedNetTarget = 'cylinder' | 'cone' | 'frustum';
export interface NetDimensions { width?: number; topBase?: number; layoutVariant?: number; paperUnit?:number; }
export const isCurvedNet = (target: NetTarget): target is CurvedNetTarget => target === 'cylinder' || target === 'cone' || target === 'frustum';
export function netTargetLabel(target: NetTarget, sides: number) {
  return target === 'cube' ? '正方体' : target === 'cuboid' ? '长方体' : target === 'frustum' ? '圆台' : target === 'pyramidFrustum' ? `正${chineseNumber(sides)}棱台` : solidLabel(target, sides);
}

export interface NetTile {
  id: string;
  sides: number;
  side: number;
  x: number;
  y: number;
  rotation: number;
  color: string;
  localPoints?: Vec2[];
  role?: 'base' | 'side' | 'free';
}

export interface PolygonTile {
  id: string;
  sides: number;
  side: number;
  x: number;
  y: number;
  rotation: number;
  color: string;
  localPoints?: Vec2[];
}

export interface NetState extends NetDimensions {
  polyhedron?: PolyhedronData;
  photo?: {title:string;mode:'exact'|'representative';origin?:'question'|'custom';notes:string[];labels:Record<string,string>;annotations?:Record<string,FaceAnnotations>;options?:DiceOption[];paperUnit?:number};
  target: NetTarget;
  sides: number;
  base: number;
  height: number;
  cubeNetIndex: number;
  cubeNetRotation?: number;
  foldProgress: number;
  freeBuild: boolean;
  tiles: NetTile[];
}

export interface TilingState {
  selectedSides: number;
  selectedSide: number;
  tiles: PolygonTile[];
}

export interface WorkspaceDocument {
  schemaVersion: 1;
  activeTool: Tool;
  netSource?: 'cubes'|'solids'|'example'|null;
  selectedPiece?: string|null;
  cubes: CubeCell[];
  pieces: PieceInstance[];
  connections: FaceConnection[];
  soma: SomaState;
  net: NetState;
  tiling: TilingState;
}

export const DEFAULT_CUBE_COLOR = '#7296e8';
export const FACE_COLORS = ['#7296e8', '#ef8c79', '#f0bd58', '#71b89a', '#9a89df', '#5fa8bd'];

export const CUBE_NETS = [
  [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2]],
  [[0, 0], [0, 1], [0, 2], [1, 2], [1, 3], [1, 4]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]],
  [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [1, 3]],
  [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3], [2, 3]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]],
  [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [2, 2]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [3, 2]],
  [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]],
  [[1, 0], [0, 1], [1, 1], [1, 2], [2, 2], [1, 3]],
] as const satisfies readonly (readonly (readonly [number, number])[])[];

export const cubeKey = (cube: Pick<CubeCell, 'x' | 'y' | 'z'>) => `${cube.x},${cube.y},${cube.z}`;

export const CUBE_NEIGHBORS: readonly Vec3[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

export interface CubeMetrics {
  count: number;
  volume: number;
  surfaceArea: number;
  components: number;
  bounds: { min: Vec3; max: Vec3; size: Vec3 } | null;
}

export function cubeMetrics(cubes: CubeCell[]): CubeMetrics {
  if (!cubes.length) return { count: 0, volume: 0, surfaceArea: 0, components: 0, bounds: null };
  const occupied = new Set(cubes.map(cubeKey));
  let surfaceArea = 0;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];

  for (const cube of cubes) {
    min[0] = Math.min(min[0], cube.x); min[1] = Math.min(min[1], cube.y); min[2] = Math.min(min[2], cube.z);
    max[0] = Math.max(max[0], cube.x); max[1] = Math.max(max[1], cube.y); max[2] = Math.max(max[2], cube.z);
    for (const [dx, dy, dz] of CUBE_NEIGHBORS) {
      if (!occupied.has(`${cube.x + dx},${cube.y + dy},${cube.z + dz}`)) surfaceArea += 1;
    }
  }

  const unvisited = new Set(occupied);
  let components = 0;
  while (unvisited.size) {
    components += 1;
    const first = unvisited.values().next().value as string;
    unvisited.delete(first);
    const queue = [first];
    while (queue.length) {
      const [x, y, z] = queue.shift()!.split(',').map(Number);
      for (const [dx, dy, dz] of CUBE_NEIGHBORS) {
        const next = `${x + dx},${y + dy},${z + dz}`;
        if (unvisited.delete(next)) queue.push(next);
      }
    }
  }

  return {
    count: cubes.length,
    volume: cubes.length,
    surfaceArea,
    components,
    bounds: { min, max, size: [max[0] - min[0] + 1, max[1] - min[1] + 1, max[2] - min[2] + 1] },
  };
}

export function rotateCubes(cubes: CubeCell[], axis: 'x' | 'y' | 'z'): CubeCell[] | null {
  const rotated = cubes.map((cube) => {
    let next: Vec3;
    if (axis === 'x') next = [cube.x, -cube.z, cube.y];
    else if (axis === 'y') next = [cube.z, cube.y, -cube.x];
    else next = [-cube.y, cube.x, cube.z];
    return { ...cube, x: next[0], y: next[1], z: next[2] };
  });
  if (rotated.some((cube) => Math.abs(cube.x) > 50 || Math.abs(cube.y) > 50 || Math.abs(cube.z) > 50)) return null;
  return rotated;
}

export const clampInt = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;

export interface SolidMetrics {
  label: string;
  vertices: number;
  edges: number;
  faces: number;
  baseArea: number;
  lateralArea: number;
  surfaceArea: number;
  volume: number;
  exactVolume?: string;
  exactSurface?: string;
}

export function regularPolygonArea(n: number, side: number) {
  return (n * side * side) / (4 * Math.tan(Math.PI / n));
}

export function solidMetrics(kind: SolidKind, sides: number, base: number, height: number, dimensions: NetDimensions = {}): SolidMetrics {
  if (kind === 'cuboid') {
    const width = dimensions.width ?? base, baseArea = base * width, lateralArea = 2 * (base + width) * height;
    return {label:'长方体',vertices:8,edges:12,faces:6,baseArea,lateralArea,surfaceArea:2*baseArea+lateralArea,volume:baseArea*height};
  }
  if (isTruncatedSolid(kind)) {
    const top = dimensions.topBase ?? base / 2;
    const circular = kind === 'frustum';
    const baseArea = circular ? Math.PI * base * base : regularPolygonArea(sides,base);
    const topArea = circular ? Math.PI * top * top : regularPolygonArea(sides,top);
    const slant = Math.hypot(height,circular ? base-top : (base-top)/(2*Math.tan(Math.PI/sides)));
    const lateralArea = circular ? Math.PI*(base+top)*slant : sides*(base+top)*slant/2;
    return {label:circular?'圆台':`${chineseNumber(sides)}棱台`,vertices:circular?0:2*sides,edges:circular?2:3*sides,faces:circular?3:sides+2,baseArea,lateralArea,surfaceArea:baseArea+topArea+lateralArea,volume:height*(baseArea+topArea+Math.sqrt(baseArea*topArea))/3};
  }
  if (kind === 'cylinder') {
    const baseArea = Math.PI * base * base;
    const lateralArea = 2 * Math.PI * base * height;
    return {
      label: '圆柱', vertices: 0, edges: 2, faces: 3, baseArea, lateralArea,
      surfaceArea: 2 * baseArea + lateralArea, volume: baseArea * height,
      exactVolume: `${base * base * height}π`, exactSurface: `${2 * base * (base + height)}π`,
    };
  }
  if (kind === 'cone') {
    const slant = Math.hypot(base, height);
    const baseArea = Math.PI * base * base;
    const lateralArea = Math.PI * base * slant;
    return {
      label: '圆锥', vertices: 1, edges: 1, faces: 2, baseArea, lateralArea,
      surfaceArea: baseArea + lateralArea, volume: baseArea * height / 3,
      exactVolume: `${base * base * height}π/3`, exactSurface: `${base}(${base}+√${base * base + height * height})π`,
    };
  }

  const baseArea = regularPolygonArea(sides, base);
  if (kind === 'prism') {
    const lateralArea = sides * base * height;
    return {
      label: `${chineseNumber(sides)}棱柱`, vertices: 2 * sides, edges: 3 * sides, faces: sides + 2,
      baseArea, lateralArea, surfaceArea: 2 * baseArea + lateralArea, volume: baseArea * height,
    };
  }
  const apothem = base / (2 * Math.tan(Math.PI / sides));
  const slant = Math.hypot(height, apothem);
  const lateralArea = sides * base * slant / 2;
  return {
    label: `${chineseNumber(sides)}棱锥`, vertices: sides + 1, edges: 2 * sides, faces: sides + 1,
    baseArea, lateralArea, surfaceArea: baseArea + lateralArea, volume: baseArea * height / 3,
  };
}

export function chineseNumber(value: number) {
  const names: Record<number, string> = { 3: '三', 4: '四', 5: '五', 6: '六', 7: '七', 8: '八', 9: '九', 10: '十', 11: '十一', 12: '十二' };
  return names[value] ?? String(value);
}

export function solidLabel(kind: SolidKind, sides: number) {
  return solidMetrics(kind, sides, 1, 1).label;
}

export function solidFaceSignature(piece: Pick<PieceInstance, 'kind' | 'sides' | 'base' | 'height' | 'topBase' | 'width'>, faceId: string) {
  // Signatures describe the actual plane face, not the model it came from.
  // Thus a square base fits a square side, and a 2×3 rectangle fits a 3×2 one.
  const length = (value: number) => Number(value.toFixed(6)).toString();
  const rectangle = (a: number, b: number) => `rect:${[a, b].sort((x, y) => x - y).map(length).join(':')}`;
  const triangle = (a: number, b: number, c: number) => `tri:${[a, b, c].sort((x, y) => x - y).map(length).join(':')}`;
  if (faceId === 'bottom' || faceId === 'top') {
    if (faceId === 'top' && (piece.kind === 'pyramid' || piece.kind === 'cone')) return null;
    const size = faceId === 'top' && isTruncatedSolid(piece.kind) ? (piece.topBase ?? piece.base/2) : piece.base;
    if (isRoundSolid(piece.kind)) return `circle:${length(size)}`;
    if (piece.kind === 'cuboid') return rectangle(piece.base,piece.width ?? piece.base);
    if (piece.sides === 3) return triangle(size,size,size);
    if (piece.sides === 4) return rectangle(size,size);
    return `poly:${piece.sides}:${length(size)}`;
  }
  const side = /^side-(0|[1-9]\d*)$/.exec(faceId);
  if (!side || Number(side[1]) >= (piece.kind==='cuboid'?4:piece.sides) || isRoundSolid(piece.kind)) return null;
  if (piece.kind === 'cuboid') return rectangle(Number(side[1])%2===0 ? piece.base : (piece.width??piece.base),piece.height);
  if (piece.kind === 'prism') return rectangle(piece.base, piece.height);
  if (piece.kind === 'pyramidFrustum') {
    const top = piece.topBase ?? piece.base/2;
    const slant = Math.hypot(piece.height,(piece.base-top)/(2*Math.tan(Math.PI/piece.sides)));
    return `trapezoid:${length(piece.base)}:${length(top)}:${length(slant)}`;
  }
  const radius = piece.base / (2 * Math.sin(Math.PI / piece.sides));
  const slantEdge = Math.hypot(piece.height, radius);
  return triangle(piece.base, slantEdge, slantEdge);
}

export function compatibleSolidFaces(a: Pick<PieceInstance, 'kind' | 'sides' | 'base' | 'height' | 'topBase' | 'width'>, aFace: string, b: Pick<PieceInstance, 'kind' | 'sides' | 'base' | 'height' | 'topBase' | 'width'>, bFace: string) {
  const aSignature = solidFaceSignature(a, aFace); const bSignature = solidFaceSignature(b, bFace);
  return Boolean(aSignature && bSignature && aSignature === bSignature);
}

export function solidBoundingRadius(piece: Pick<PieceInstance, 'kind' | 'sides' | 'base' | 'height' | 'topBase' | 'width'>) {
  const radial = piece.kind === 'cuboid' ? Math.hypot(piece.base,piece.width??piece.base)/2 : isRoundSolid(piece.kind) ? piece.base : piece.base / (2 * Math.sin(Math.PI / piece.sides));
  return Math.hypot(radial, piece.height / 2);
}

export function curvedFoldStage(progress:number) {
  const t=Math.max(0,Math.min(1,progress));
  const ease=(x:number)=>x*x*(3-2*x);
  return {roll:ease(Math.min(1,t/.7)),cap:ease(Math.max(0,(t-.7)/.3))};
}

/** Developable surfaces: intrinsic lengths stay constant throughout rolling. */
export function curvedNetPoint(kind: CurvedNetTarget, radius: number, height: number, u: number, v: number, progress: number, topRadius=1): Vec3 {
  const {roll}=curvedFoldStage(progress);
  if (kind === 'cylinder') {
    const s=(u-.5)*2*Math.PI*radius,k=roll/radius;
    if(k<1e-8) return [s,(.5-v)*height,0];
    return [Math.sin(k*s)/k,(.5-v)*height,2*Math.sin(k*s/2)**2/k];
  }
  const small=kind==='frustum'?topRadius:0,delta=radius-small;
  const slant=Math.hypot(delta,height),inner=slant*small/delta;
  const b=1-(1-delta/slant)*roll,c=Math.sqrt(Math.max(0,1-b*b));
  const theta=(u-.5)*2*Math.PI*delta/(slant*b),length=inner+v*slant;
  const offset=kind==='frustum'?inner+slant/2:0;
  return [length*b*Math.sin(theta),offset-length*(b*b*Math.cos(theta)+c*c),length*b*c*(Math.cos(theta)-1)+0];
}

/** Continuous choices of the cut/attachment positions, not a finite classification. */
export function curvedAttachment(kind: CurvedNetTarget, variant=0, top=false) {
  if(variant===0) return .5;
  if(kind==='cylinder') return variant===1 ? (top?.2:.8) : (top?.8:.2);
  return variant===1 ? (top?.75:.25) : (top?.25:.75);
}

export function regularPolygonPoints(sides: number, side: number, x: number, y: number, rotation = -Math.PI / 2): Vec2[] {
  const radius = side / (2 * Math.sin(Math.PI / sides));
  return Array.from({ length: sides }, (_, index) => {
    const angle = rotation + index * Math.PI * 2 / sides;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

export function tilePoints(tile: Pick<PolygonTile, 'sides' | 'side' | 'x' | 'y' | 'rotation' | 'localPoints'>): Vec2[] {
  if (tile.localPoints?.length) {
    const cosine = Math.cos(tile.rotation); const sine = Math.sin(tile.rotation);
    const points:Vec2[]=tile.localPoints.map(([x, y]) => [tile.x + x * cosine - y * sine, tile.y + x * sine + y * cosine]);
    const area=points.reduce((sum,[x,y],i)=>{const next=points[(i+1)%points.length];return sum+x*next[1]-y*next[0];},0);
    // Older pyramid kits stored triangles with opposite winding. Preserve the
    // shape and the first edge's length while fixing snapping orientation.
    return area<0 ? [points[1],points[0],...points.slice(2).reverse()] : points;
  }
  return regularPolygonPoints(tile.sides, tile.side, tile.x, tile.y, tile.rotation);
}

export function pointsString(points: Vec2[]) {
  return points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

export interface SvgFace {
  id: string;
  points?: Vec2[];
  circle?: { cx: number; cy: number; r: number };
  path?: string;
  color: string;
  label?: string;
}

export interface NetLayout {
  faces: SvgFace[];
  viewBox: [number, number, number, number];
}

function boundsForFaces(faces: SvgFace[], margin?: number): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  faces.forEach((face) => {
    face.points?.forEach(([x, y]) => { xs.push(x); ys.push(y); });
    if (face.circle) {
      xs.push(face.circle.cx - face.circle.r, face.circle.cx + face.circle.r);
      ys.push(face.circle.cy - face.circle.r, face.circle.cy + face.circle.r);
    }
  });
  margin ??= Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))*.06;
  const minX = Math.min(...xs) - margin; const minY = Math.min(...ys) - margin;
  const maxX = Math.max(...xs) + margin; const maxY = Math.max(...ys) + margin;
  return [minX, minY, maxX - minX, maxY - minY];
}

export function cubeNetLayout(index: number, size = 72): NetLayout {
  const cells = CUBE_NETS[index % CUBE_NETS.length];
  const faces = cells.map(([x, y], faceIndex): SvgFace => ({
    id: `cube-${faceIndex}`,
    points: [[x * size, y * size], [(x + 1) * size, y * size], [(x + 1) * size, (y + 1) * size], [x * size, (y + 1) * size]],
    color: NET_FACE_COLORS[faceIndex],
  }));
  return { faces, viewBox: boundsForFaces(faces) };
}

function regularPolygonFromEdge(a: Vec2, b: Vec2, sides: number): Vec2[] {
  const edgeX = b[0] - a[0]; const edgeY = b[1] - a[1];
  const side = Math.hypot(edgeX, edgeY);
  const apothem = side / (2 * Math.tan(Math.PI / sides));
  const leftX = -edgeY / side; const leftY = edgeX / side;
  const centerX = (a[0] + b[0]) / 2 + leftX * apothem;
  const centerY = (a[1] + b[1]) / 2 + leftY * apothem;
  const startX = a[0] - centerX; const startY = a[1] - centerY;
  const points = Array.from({ length: sides }, (_, index): Vec2 => {
    const angle = index * Math.PI * 2 / sides;
    const cosine = Math.cos(angle); const sine = Math.sin(angle);
    return [centerX + startX * cosine - startY * sine, centerY + startX * sine + startY * cosine];
  });
  points[0] = [...a]; points[1] = [...b];
  return points;
}

export function prismNetLayout(sides: number, sideUnit: number, heightUnit: number, variant=0): NetLayout {
  const side = 54;
  const height = heightUnit / sideUnit * side;
  const xStart = 0;
  const faces: SvgFace[] = [];
  for (let index = 0; index < sides; index += 1) {
    const x = xStart + index * side;
    faces.push({ id: `side-${index}`, points: [[x, 0], [x + side, 0], [x + side, height], [x, height]], color: NET_FACE_COLORS[index] });
  }
  const bottomIndex = variant===1 ? 0 : variant===2 ? sides-1 : Math.floor(sides / 2);
  faces.push({ id: 'base-top', points: regularPolygonFromEdge([side, 0], [0, 0], sides), color: NET_FACE_COLORS[sides], label: '底' });
  faces.push({ id: 'base-bottom', points: regularPolygonFromEdge([bottomIndex * side, height], [(bottomIndex + 1) * side, height], sides), color: NET_FACE_COLORS[sides+1], label: '底' });
  return { faces, viewBox: boundsForFaces(faces) };
}

export function pyramidNetLayout(sides: number, sideUnit: number, heightUnit: number): NetLayout {
  const side = 64;
  const radius = side / (2 * Math.sin(Math.PI / sides));
  const center: Vec2 = [0, 0];
  const basePoints = regularPolygonPoints(sides, side, center[0], center[1], -Math.PI / 2);
  const apothemUnit = sideUnit / (2 * Math.tan(Math.PI / sides));
  const slantPx = Math.hypot(heightUnit, apothemUnit) / sideUnit * side;
  const faces: SvgFace[] = [{ id: 'base', points: basePoints, color: NET_FACE_COLORS[0], label: '底' }];
  for (let index = 0; index < sides; index += 1) {
    const a = basePoints[index]; const b = basePoints[(index + 1) % sides];
    const mx = (a[0] + b[0]) / 2; const my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const length = Math.hypot(dx, dy);
    let nx = dy / length; let ny = -dx / length;
    if ((mx * nx + my * ny) < 0) { nx *= -1; ny *= -1; }
    faces.push({ id: `side-${index}`, points: [b, a, [mx + nx * slantPx, my + ny * slantPx]], color: NET_FACE_COLORS[index+1] });
  }
  return { faces, viewBox: boundsForFaces(faces, Math.max(24, radius * .22)) };
}

/** A cuboid net uses cube topology with edge lengths transported by face orientation. */
export function cuboidNetLayout(index:number,length:number,width:number,height:number):NetLayout {
  const cells=CUBE_NETS[index%CUBE_NETS.length],dims=[length,width,height],scale=36;
  type Frame={u:Vec3;v:Vec3;n:Vec3;x:number;y:number};
  const frames:Frame[]=[];frames[0]={u:[1,0,0],v:[0,1,0],n:[0,0,1],x:0,y:0};
  const neg=(a:Vec3):Vec3=>a.map(x=>-x) as Vec3;
  const span=(a:Vec3)=>a.reduce((sum,x,i)=>sum+Math.abs(x)*dims[i],0);
  const queue=[0];
  for(let k=0;k<queue.length;k++) {
    const i=queue[k],f=frames[i];
    cells.forEach(([x,y],j)=>{
      const dx=x-cells[i][0],dy=y-cells[i][1];
      if(frames[j]||Math.abs(dx)+Math.abs(dy)!==1)return;
      const u=dx===1?neg(f.n):dx===-1?f.n:f.u;
      const v=dy===1?neg(f.n):dy===-1?f.n:f.v;
      const n=dx===1?f.u:dx===-1?neg(f.u):dy===1?f.v:neg(f.v);
      frames[j]={u,v,n,x:f.x+dx*(span(f.u)+span(u))/2,y:f.y+dy*(span(f.v)+span(v))/2};queue.push(j);
    });
  }
  const faces=frames.map((f,i):SvgFace=>{
    const w=span(f.u)*scale,h=span(f.v)*scale,x=f.x*scale-w/2,y=f.y*scale-h/2;
    return {id:`box-${i}`,points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],color:NET_FACE_COLORS[i]};
  });
  return {faces,viewBox:boundsForFaces(faces)};
}

export function pyramidFanLayout(sides:number,base:number,height:number,variant=1,topBase=0):NetLayout {
  const scale=40,delta=base-topBase;
  const outerRadius=base/(2*Math.sin(Math.PI/sides)),innerRadius=topBase/(2*Math.sin(Math.PI/sides));
  const edge=Math.hypot(height,outerRadius-innerRadius)*base/delta*scale;
  const inner=edge*topBase/base,angle=2*Math.asin(base*scale/(2*edge));
  const ray=(i:number,r:number):Vec2=>[Math.sin((i-sides/2)*angle)*r,Math.cos((i-sides/2)*angle)*r];
  const attach=variant===1?0:Math.floor(sides/2);
  const faces:SvgFace[]=[{id:topBase?'base-bottom':'base',points:regularPolygonFromEdge(ray(attach,edge),ray(attach+1,edge),sides),color:NET_FACE_COLORS[0],label:'下底面'}];
  for(let i=0;i<sides;i++) faces.push({id:`side-${i}`,points:topBase?[ray(i+1,edge),ray(i,edge),ray(i,inner),ray(i+1,inner)]:[ray(i+1,edge),ray(i,edge),[0,0]],color:NET_FACE_COLORS[i+1]});
  if(topBase)faces.push({id:'base-top',points:regularPolygonFromEdge(ray(attach+1,inner),ray(attach,inner),sides),color:NET_FACE_COLORS[sides+1],label:'上底面'});
  return {faces,viewBox:boundsForFaces(faces)};
}

export function pyramidFrustumNetLayout(sides:number,base:number,height:number,topBase:number,variant=0):NetLayout {
  if(variant) return pyramidFanLayout(sides,base,height,variant,topBase);
  const scale=40,side=base*scale,small=topBase*scale;
  const basePoints=regularPolygonPoints(sides,side,0,0,-Math.PI/2);
  const slant=Math.hypot(height,(base-topBase)/(2*Math.tan(Math.PI/sides)))*scale;
  const faces:SvgFace[]=[{id:'base-bottom',points:basePoints,color:NET_FACE_COLORS[0],label:'下底面'}];
  for(let i=0;i<sides;i++) {
    const a=basePoints[i],b=basePoints[(i+1)%sides],dx=(b[0]-a[0])/side,dy=(b[1]-a[1])/side;
    const cx=(a[0]+b[0])/2+dy*slant,cy=(a[1]+b[1])/2-dx*slant;
    const ta:Vec2=[cx-dx*small/2,cy-dy*small/2],tb:Vec2=[cx+dx*small/2,cy+dy*small/2];
    faces.push({id:`side-${i}`,points:[b,a,ta,tb],color:NET_FACE_COLORS[i+1]});
    if(i===0)faces.push({id:'base-top',points:regularPolygonFromEdge(tb,ta,sides),color:NET_FACE_COLORS[sides+1],label:'上底面'});
  }
  return {faces,viewBox:boundsForFaces(faces)};
}

export function cylinderNetLayout(radiusUnit: number, heightUnit: number,variant=0): NetLayout {
  const scale = 24,radius=radiusUnit*scale,width=2*Math.PI*radius,height=heightUnit*scale;
  const faces:SvgFace[]=[
    {id:'side',points:[[0,0],[width,0],[width,height],[0,height]],color:NET_FACE_COLORS[0],label:'长方形侧面'},
    {id:'top',circle:{cx:width*curvedAttachment('cylinder',variant,true),cy:-radius,r:radius},color:NET_FACE_COLORS[1],label:'上底面'},
    {id:'bottom',circle:{cx:width*curvedAttachment('cylinder',variant),cy:height+radius,r:radius},color:NET_FACE_COLORS[2],label:'下底面'},
  ];
  return {faces,viewBox:boundsForFaces(faces)};
}

export function coneNetLayout(radiusUnit:number,heightUnit:number,variant=0):NetLayout {
  return roundNetLayout('cone',radiusUnit,heightUnit,0,variant);
}

export function roundNetLayout(kind:'cone'|'frustum',radius:number,height:number,topRadius:number,variant=0):NetLayout {
  const scale=25,small=kind==='cone'?0:topRadius,slant=Math.hypot(radius-small,height);
  const outer=slant*radius/(radius-small)*scale,inner=slant*small/(radius-small)*scale;
  const angle=2*Math.PI*(radius-small)/slant;
  const point=(t:number,r:number):Vec2=>[Math.sin(t)*r,Math.cos(t)*r];
  const outerPoints=Array.from({length:41},(_,i)=>point(-angle/2+angle*i/40,outer));
  const innerPoints=Array.from({length:41},(_,i)=>point(angle/2-angle*i/40,inner));
  const [a,b]=[point(-angle/2,outer),point(angle/2,outer)];
  const [c,d]=[point(angle/2,inner),point(-angle/2,inner)],large=angle>Math.PI?1:0;
  const path=small ? `M ${a} A ${outer} ${outer} 0 ${large} 0 ${b} L ${c} A ${inner} ${inner} 0 ${large} 1 ${d} Z`
    : `M 0 0 L ${a} A ${outer} ${outer} 0 ${large} 0 ${b} Z`;
  const faces:SvgFace[]=[{id:'side',points:small?[...outerPoints,...innerPoints]:[[0,0],...outerPoints],path,color:NET_FACE_COLORS[0],label:small?'扇环侧面':'扇形侧面'}];
  for(const top of small?[true,false]:[false]) {
    const r=(top?small:radius)*scale,t=(curvedAttachment(kind,variant,top)-.5)*angle;
    const center=point(t,top?inner-r:outer+r);
    faces.push({id:kind==='cone'?'base':top?'top':'bottom',circle:{cx:center[0],cy:center[1],r},color:NET_FACE_COLORS[top||kind==='cone'?1:2],label:top?'上底面':'下底面'});
  }
  return {faces,viewBox:boundsForFaces(faces)};
}

export function layoutForTarget(target:NetTarget,sides:number,base:number,height:number,cubeIndex=0,quarterTurns=0,dimensions:NetDimensions={}):NetLayout {
  const variant=dimensions.layoutVariant??0;
  let layout:NetLayout;
  if(target==='cube')layout=cubeNetLayout(cubeIndex,base*36);
  else if(target==='cuboid')layout=cuboidNetLayout(cubeIndex,base,dimensions.width??3,height);
  else if(target==='prism')layout=prismNetLayout(sides,base,height,variant);
  else if(target==='pyramid')layout=variant?pyramidFanLayout(sides,base,height,variant):pyramidNetLayout(sides,base,height);
  else if(target==='pyramidFrustum')layout=pyramidFrustumNetLayout(sides,base,height,dimensions.topBase??1,variant);
  else if(target==='cylinder')return cylinderNetLayout(base,height,variant);
  else return roundNetLayout(target,base,height,dimensions.topBase??1,variant);
  const angle=quarterTurns*Math.PI/2;
  const faces=layout.faces.map(face=>({...face,points:face.points?.map(([x,y]):Vec2=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)])}));
  return {...layout,faces,viewBox:boundsForFaces(faces)};
}

export function netFaceKit(target: NetTarget, sides: number, base: number, height: number): NetTile[] {
  if (isCurvedNet(target) || target==='cuboid' || target==='pyramidFrustum') return [];
  const source = layoutForTarget(target, sides, base, height).faces.filter((face) => face.points?.length);
  const largestSpan = Math.max(...source.map((face) => {
    const points = face.points!;
    return Math.max(
      Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x)),
      Math.max(...points.map(([, y]) => y)) - Math.min(...points.map(([, y]) => y)),
    );
  }));
  const scale = Math.min(1, 104 / Math.max(1, largestSpan));
  return source.map((face, index) => {
    const points = face.points!;
    const centerX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    const centerY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    const localPoints = points.map(([x, y]): Vec2 => [(x - centerX) * scale, (y - centerY) * scale]);
    const side = Math.hypot(localPoints[1][0] - localPoints[0][0], localPoints[1][1] - localPoints[0][1]);
    return {
      id: `kit-${target}-${index}`,
      sides: localPoints.length,
      side,
      x: 110 + (index % 4) * 190,
      y: 105 + Math.floor(index / 4) * 155,
      rotation: 0,
      color: face.color,
      localPoints,
      role: face.id.startsWith('base') ? 'base' : 'side',
    };
  });
}

function project(points: Vec2[], axis: Vec2): [number, number] {
  let min = Infinity; let max = -Infinity;
  points.forEach(([x, y]) => { const value = x * axis[0] + y * axis[1]; min = Math.min(min, value); max = Math.max(max, value); });
  return [min, max];
}

export function polygonsOverlap(a: Vec2[], b: Vec2[], epsilon = 0.5) {
  for (const polygon of [a, b]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const p = polygon[index]; const q = polygon[(index + 1) % polygon.length];
      const edge: Vec2 = [q[0] - p[0], q[1] - p[1]];
      const length = Math.hypot(edge[0], edge[1]);
      const axis: Vec2 = [-edge[1] / length, edge[0] / length];
      const [minA, maxA] = project(a, axis); const [minB, maxB] = project(b, axis);
      if (maxA <= minB + epsilon || maxB <= minA + epsilon) return false;
    }
  }
  return true;
}

export function overlapTileIds<T extends PolygonTile>(tiles: T[]) {
  const overlaps = new Set<string>();
  const polygons = tiles.map(tilePoints);
  const bounds = polygons.map((points) => ({
    minX: Math.min(...points.map(([x]) => x)), maxX: Math.max(...points.map(([x]) => x)),
    minY: Math.min(...points.map(([, y]) => y)), maxY: Math.max(...points.map(([, y]) => y)),
  }));
  for (let a = 0; a < tiles.length; a += 1) {
    for (let b = a + 1; b < tiles.length; b += 1) {
      const first = bounds[a]; const second = bounds[b];
      if (first.maxX <= second.minX || second.maxX <= first.minX || first.maxY <= second.minY || second.maxY <= first.minY) continue;
      if (polygonsOverlap(polygons[a], polygons[b])) { overlaps.add(tiles[a].id); overlaps.add(tiles[b].id); }
    }
  }
  return overlaps;
}

function edges(points: Vec2[]) {
  return points.map((point, index) => ({ a: point, b: points[(index + 1) % points.length] }));
}

function edgeLength(edge: { a: Vec2; b: Vec2 }) {
  return Math.hypot(edge.b[0] - edge.a[0], edge.b[1] - edge.a[1]);
}

export function snapTile<T extends PolygonTile>(moving: T, others: T[], tolerance = 28): T {
  const movingPoints = tilePoints(moving);
  const signedArea = (points: Vec2[]) => points.reduce((sum, p, index) => {
    const q = points[(index + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const movingWinding = Math.sign(signedArea(movingPoints));
  const otherPolygons = others.map(tilePoints);
  let best: { cost: number; tile: T } | null = null;
  for (const [edgeIndex, edge] of edges(movingPoints).entries()) {
    const movingMid: Vec2 = [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
    const movingLength = edgeLength(edge);
    for (const polygon of otherPolygons) {
      for (const target of edges(polygon)) {
        // Absorption must preserve the full common edge, not just its midpoint.
        if (Math.abs(edgeLength(target) - movingLength) > 1e-5) continue;
        const targetMid: Vec2 = [(target.a[0] + target.b[0]) / 2, (target.a[1] + target.b[1]) / 2];
        const distance = Math.hypot(targetMid[0] - movingMid[0], targetMid[1] - movingMid[1]);
        if (distance > tolerance) continue;
        const reverse = movingWinding === Math.sign(signedArea(polygon));
        const targetA = reverse ? target.b : target.a;
        const targetB = reverse ? target.a : target.b;
        const currentAngle = Math.atan2(edge.b[1] - edge.a[1], edge.b[0] - edge.a[0]);
        const targetAngle = Math.atan2(targetB[1] - targetA[1], targetB[0] - targetA[0]);
        const turn = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle));
        const rotated = { ...moving, rotation: moving.rotation + turn };
        const nextEdge = edges(tilePoints(rotated))[edgeIndex];
        const nextMid: Vec2 = [(nextEdge.a[0] + nextEdge.b[0]) / 2, (nextEdge.a[1] + nextEdge.b[1]) / 2];
        const tile = { ...rotated, x: rotated.x + targetMid[0] - nextMid[0], y: rotated.y + targetMid[1] - nextMid[1] };
        const candidatePoints = tilePoints(tile);
        // An occupied edge is never a valid magnetic destination. Keep looking
        // for another nearby free edge instead of creating an overlap.
        if (otherPolygons.some(other => polygonsOverlap(candidatePoints, other, 1e-5))) continue;
        const cost = Math.hypot(tile.x - moving.x, tile.y - moving.y) + Math.abs(turn) * movingLength / 2;
        if (!best || cost < best.cost) best = { cost, tile };
      }
    }
  }
  return best?.tile ?? moving;
}

export function connectedTilePairs<T extends PolygonTile>(tiles: T[], tolerance = 1e-4) {
  const pairs: [string, string][] = [];
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      let connected = false;
      for (const a of edges(tilePoints(tiles[i]))) for (const b of edges(tilePoints(tiles[j]))) {
        const first = Math.hypot(a.a[0] - b.b[0], a.a[1] - b.b[1]);
        const second = Math.hypot(a.b[0] - b.a[0], a.b[1] - b.a[1]);
        if (first <= tolerance && second <= tolerance && Math.abs(edgeLength(a) - edgeLength(b)) <= tolerance) connected = true;
      }
      if (connected) pairs.push([tiles[i].id, tiles[j].id]);
    }
  }
  return pairs;
}

export function tileComponents<T extends PolygonTile>(tiles: T[]) {
  if (!tiles.length) return 0;
  const pairs = connectedTilePairs(tiles);
  const graph = new Map<string, string[]>();
  tiles.forEach((tile) => graph.set(tile.id, []));
  pairs.forEach(([a, b]) => { graph.get(a)!.push(b); graph.get(b)!.push(a); });
  const unvisited = new Set(tiles.map((tile) => tile.id));
  let count = 0;
  while (unvisited.size) {
    count += 1;
    const start = unvisited.values().next().value as string; unvisited.delete(start);
    const queue = [start];
    while (queue.length) graph.get(queue.shift()!)?.forEach((next) => { if (unvisited.delete(next)) queue.push(next); });
  }
  return count;
}

export function netTargetFaceSides(target: NetTarget, sides: number): number[] {
  if (target === 'cube' || target==='cuboid') return [4, 4, 4, 4, 4, 4];
  if (target === 'pyramidFrustum') return [sides,sides,...Array.from({length:sides},()=>4)];
  if (target === 'prism') return [sides, sides, ...Array.from({ length: sides }, () => 4)];
  if (target === 'pyramid') return [sides, ...Array.from({ length: sides }, () => 3)];
  return [];
}

function polygonCenter(points: Vec2[]): Vec2 {
  return [points.reduce((sum, [x]) => sum + x, 0) / points.length, points.reduce((sum, [, y]) => sum + y, 0) / points.length];
}

function canonicalPolyominoKey(cells: Vec2[]) {
  const transforms = [
    ([x, y]: Vec2): Vec2 => [x, y], ([x, y]: Vec2): Vec2 => [x, -y],
    ([x, y]: Vec2): Vec2 => [-x, y], ([x, y]: Vec2): Vec2 => [-x, -y],
    ([x, y]: Vec2): Vec2 => [y, x], ([x, y]: Vec2): Vec2 => [y, -x],
    ([x, y]: Vec2): Vec2 => [-y, x], ([x, y]: Vec2): Vec2 => [-y, -x],
  ];
  return transforms.map((transform) => {
    const transformed = cells.map(transform);
    const minX = Math.min(...transformed.map(([x]) => x)); const minY = Math.min(...transformed.map(([, y]) => y));
    return transformed.map(([x, y]) => `${x - minX},${y - minY}`).sort().join('|');
  }).sort()[0];
}

const VALID_CUBE_NET_KEYS = new Set(CUBE_NETS.map((net) => canonicalPolyominoKey(net.map(([x, y]) => [x, y]))));

function cubeNetFoldable(tiles: NetTile[]) {
  const rootPoints = tilePoints(tiles[0]); const rootCenter = polygonCenter(rootPoints);
  const firstEdge = { a: rootPoints[0], b: rootPoints[1] };
  const unit = edgeLength(firstEdge);
  if (unit < 1) return false;
  const axisX: Vec2 = [(firstEdge.b[0] - firstEdge.a[0]) / unit, (firstEdge.b[1] - firstEdge.a[1]) / unit];
  const axisY: Vec2 = [-axisX[1], axisX[0]];
  const cells: Vec2[] = [];
  for (const tile of tiles) {
    const points = tilePoints(tile);
    if (points.length !== 4 || edges(points).some((edge) => Math.abs(edgeLength(edge) - unit) > 1)) return false;
    const center = polygonCenter(points); const dx = center[0] - rootCenter[0]; const dy = center[1] - rootCenter[1];
    const rawX = (dx * axisX[0] + dy * axisX[1]) / unit;
    const rawY = (dx * axisY[0] + dy * axisY[1]) / unit;
    const x = Math.round(rawX); const y = Math.round(rawY);
    if (Math.abs(rawX - x) > .04 || Math.abs(rawY - y) > .04) return false;
    cells.push([x, y]);
  }
  if (new Set(cells.map(([x, y]) => `${x},${y}`)).size !== 6) return false;
  return VALID_CUBE_NET_KEYS.has(canonicalPolyominoKey(cells));
}

export function validateNet(tiles: NetTile[], target: NetTarget, sides: number, base=2, height=3) {
  if (isCurvedNet(target) || target==='cuboid' || target==='pyramidFrustum') return {valid:false,message:'请使用尺寸匹配的标准展开图。'};
  const expected = netTargetFaceSides(target, sides).sort((a, b) => a - b);
  const actual = tiles.map((tile) => tile.sides).sort((a, b) => a - b);
  if (actual.length !== expected.length) return { valid: false, message: actual.length<expected.length ? `还需要 ${expected.length-actual.length} 个面片。` : `多了 ${actual.length-expected.length} 个面片。` };
  if (actual.some((value, index) => value !== expected[index])) return { valid: false, message: '面片种类与目标立体不匹配。' };
  if (overlapTileIds(tiles).size) return { valid: false, message: '有面片重叠，请拉开后重试。' };
  if (tileComponents(tiles) !== 1) return { valid: false, message: '所有面片需要通过等长边连在一起。' };
  const connections = connectedTilePairs(tiles);
  if (connections.length !== tiles.length - 1) return { valid: false, message: '连接关系需要是一棵没有回路的树。' };
  if (target === 'cube' && !cubeNetFoldable(tiles)) return { valid: false, message: '这个六连方不能折成正方体，请调整面片位置。' };
  if (target !== 'cube') {
    const bases = tiles.filter((tile) => tile.role === 'base');
    const sideFaces = tiles.filter((tile) => tile.role === 'side');
    const expectedBases = target === 'prism' ? 2 : 1;
    if (bases.length !== expectedBases || sideFaces.length !== sides) return { valid: false, message: '请先载入目标面片组，确保底面和侧面尺寸正确。' };
    const expectedFaces=layoutForTarget(target,sides,base,height).faces;
    const reference=bases[0],points=tilePoints(reference);
    const unit=Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1]);
    const expectedBase=expectedFaces.find(face=>face.id.startsWith('base'))!.points!;
    const expectedUnit=Math.hypot(expectedBase[1][0]-expectedBase[0][0],expectedBase[1][1]-expectedBase[0][1]);
    const signature=(p:Vec2[],scale:number)=>p.flatMap((a,i)=>p.slice(i+1).map(b=>Math.hypot(a[0]-b[0],a[1]-b[1])/scale)).sort((a,b)=>a-b);
    for(const tile of tiles) {
      const candidate=signature(tilePoints(tile),unit);
      const matching=expectedFaces.some(face=>{
        if((face.id.startsWith('base')?'base':'side')!==tile.role || face.points!.length!==tile.sides) return false;
        const correct=signature(face.points!,expectedUnit);
        return candidate.every((value,i)=>Math.abs(value-correct[i])<.002);
      });
      if(!matching) return {valid:false,message:'面片尺寸与当前目标不匹配。可继续试折，或重新载入目标面片组。'};
    }
  }
  return { valid: true, message: target === 'cube' ? '这是可闭合的正方体展开图。' : '面片尺寸与连接关系通过检查，还需验证折叠后能否闭合。' };
}

export function interiorAngle(sides: number) {
  return (sides - 2) * 180 / sides;
}

export function canRegularTile(sides: number) {
  return sides >= 3 && (2 * sides) % (sides - 2) === 0 && (2 * sides) / (sides - 2) >= 3;
}

export interface VertexCluster {
  x: number;
  y: number;
  angle: number;
  count: number;
  status: 'closed' | 'gap' | 'conflict';
}

export function vertexClusters(tiles: PolygonTile[], tolerance = 7, overlapping = overlapTileIds(tiles)): VertexCluster[] {
  const vertices = tiles.flatMap((tile) => {
    const points = tilePoints(tile);
    return points.map(([x, y], index) => {
      const previous = points[(index + points.length - 1) % points.length];
      const next = points[(index + 1) % points.length];
      const a: Vec2 = [previous[0] - x, previous[1] - y];
      const b: Vec2 = [next[0] - x, next[1] - y];
      const cosine = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
      const angle = Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
      return { x, y, angle, tileId: tile.id };
    });
  });
  const parent = vertices.map((_, index) => index);
  const find = (index: number): number => parent[index] === index ? index : (parent[index] = find(parent[index]));
  const unite = (a: number, b: number) => { const rootA = find(a); const rootB = find(b); if (rootA !== rootB) parent[rootB] = rootA; };
  const buckets = new Map<string, number[]>();
  const bucketSize = Math.max(tolerance, 0.001);
  vertices.forEach((vertex, a) => {
    const bx = Math.floor(vertex.x / bucketSize); const by = Math.floor(vertex.y / bucketSize);
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      for (const b of buckets.get(`${bx + dx},${by + dy}`) ?? []) {
        if (Math.hypot(vertex.x - vertices[b].x, vertex.y - vertices[b].y) <= tolerance) unite(a, b);
      }
    }
    const key = `${bx},${by}`;
    const bucket = buckets.get(key) ?? []; bucket.push(a); buckets.set(key, bucket);
  });
  const groups = new Map<number, typeof vertices>();
  vertices.forEach((vertex, index) => { const root = find(index); groups.set(root, [...(groups.get(root) ?? []), vertex]); });
  return [...groups.values()].map((group) => {
    const x = group.reduce((sum, vertex) => sum + vertex.x, 0) / group.length;
    const y = group.reduce((sum, vertex) => sum + vertex.y, 0) / group.length;
    const angle = group.reduce((sum, vertex) => sum + vertex.angle, 0);
    const hasOverlap = group.some((vertex) => overlapping.has(vertex.tileId));
    // Nearby vertices are grouped for readable feedback, but a visible gap
    // cannot become a green 360° success merely because angles sum correctly.
    const coincident = group.every(vertex => Math.hypot(vertex.x - x, vertex.y - y) < 1e-4);
    return { x, y, angle, count: group.length, status: hasOverlap || angle > 360 + 1e-4 ? 'conflict' : coincident && Math.abs(angle - 360) < 1e-4 ? 'closed' : 'gap' };
  });
}

export function createTilingTemplate(kind: 3 | 4 | 6, side = 72): PolygonTile[] {
  const color = kind === 3 ? '#7296e8' : kind === 4 ? '#71b89a' : '#f0bd58';
  if (kind === 3) {
    const radius = side / (2 * Math.sin(Math.PI / 3));
    return Array.from({ length: 6 }, (_, index) => {
      const angle = index * Math.PI / 3;
      return { id: `template-3-${index}`, sides: 3, side, x: 400 + Math.cos(angle) * radius, y: 300 + Math.sin(angle) * radius, rotation: angle + Math.PI, color };
    });
  }
  if (kind === 4) {
    return [-1, 1].flatMap((dx) => [-1, 1].map((dy) => ({ id: `template-4-${dx}-${dy}`, sides: 4, side, x: 400 + dx * side / 2, y: 300 + dy * side / 2, rotation: Math.PI / 4, color })));
  }
  const radius = side;
  return [{ id: 'template-6-center', sides: 6, side, x: 400, y: 300, rotation: 0, color }, ...Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 6 + index * Math.PI / 3;
    return { id: `template-6-${index}`, sides: 6, side, x: 400 + Math.cos(angle) * Math.sqrt(3) * radius, y: 300 + Math.sin(angle) * Math.sqrt(3) * radius, rotation: 0, color };
  })];
}

export function initialDocument(): WorkspaceDocument {
  return {
    schemaVersion: 1,
    activeTool: 'cubes',
    netSource:null, selectedPiece:null,
    cubes: [
      { x: 0, y: 0, z: 0, color: DEFAULT_CUBE_COLOR },
      { x: 1, y: 0, z: 0, color: DEFAULT_CUBE_COLOR },
      { x: 0, y: 0, z: 1, color: DEFAULT_CUBE_COLOR },
      { x: 0, y: 1, z: 0, color: DEFAULT_CUBE_COLOR },
    ],
    pieces: [], connections: [],
    soma: createInitialSomaState(),
    net: { target: 'cube', sides: 4, base: 2, height: 3, width:3,topBase:1,layoutVariant:0, cubeNetIndex: 0, cubeNetRotation:0, foldProgress: 0, freeBuild: false, tiles: [] },
    tiling: { selectedSides: 4, selectedSide: 6, tiles: createTilingTemplate(4) },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireNumber(value: unknown, label: string, min: number, max: number, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error(`${label}无效。`);
  return value;
}

function requireString(value: unknown, label: string, maximum = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) throw new Error(`${label}无效。`);
  return value;
}

function requireColor(value: unknown) {
  const color = requireString(value, '颜色', 32);
  if (!/^#[\da-f]{6}$/i.test(color)) throw new Error('颜色无效。');
  return color;
}

function parseTile(value: unknown, label: string): NetTile {
  if (!isRecord(value)) throw new Error(`${label}无效。`);
  const localPoints = value.localPoints === undefined ? undefined : (() => {
    if (!Array.isArray(value.localPoints) || value.localPoints.length < 3 || value.localPoints.length > 24) throw new Error(`${label}顶点无效。`);
    return value.localPoints.map((point) => {
      if (!Array.isArray(point) || point.length !== 2) throw new Error(`${label}顶点无效。`);
      return [requireNumber(point[0], `${label}顶点`, -5000, 5000), requireNumber(point[1], `${label}顶点`, -5000, 5000)] as Vec2;
    });
  })();
  if (localPoints) {
    if (localPoints.length !== value.sides) throw new Error(`${label}边数与顶点数不一致。`);
    // All editing/folding collision routines operate on convex, non-degenerate
    // faces. Reject bow ties, duplicate vertices and concave imported outlines
    // instead of displaying a misleading triangulation or collision result.
    const span = Math.max(1, ...localPoints.flat().map(Math.abs));
    const epsilon = span * span * 1e-10;
    let winding = 0;
    for (let i = 0; i < localPoints.length; i++) {
      const a = localPoints[i], b = localPoints[(i + 1) % localPoints.length];
      for (let j = 0; j < localPoints.length; j++) {
        if (j === i || j === (i + 1) % localPoints.length) continue;
        const c = localPoints[j];
        const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(turn) <= epsilon || (winding && Math.sign(turn) !== winding)) throw new Error(`${label}必须是没有重叠、凹角或退化边的凸多边形。`);
        winding = Math.sign(turn);
      }
    }
  }
  const role = value.role === undefined ? undefined : typeof value.role === 'string' && ['base', 'side', 'free'].includes(value.role) ? value.role as NetTile['role'] : (() => { throw new Error(`${label}角色无效。`); })();
  return {
    id: requireString(value.id, `${label}编号`),
    sides: requireNumber(value.sides, `${label}边数`, 3, 24, true),
    side: requireNumber(value.side, `${label}边长`, .01, 5000),
    x: requireNumber(value.x, `${label}横坐标`, -10000, 10000),
    y: requireNumber(value.y, `${label}纵坐标`, -10000, 10000),
    rotation: requireNumber(value.rotation, `${label}旋转角`, -Math.PI * 100, Math.PI * 100),
    color: requireColor(value.color),
    ...(localPoints ? { localPoints } : {}),
    ...(role ? { role } : {}),
  };
}

export function validateImportedDocument(input: unknown): WorkspaceDocument {
  if (!isRecord(input)) throw new Error('文件内容不是有效项目。');
  if (input.schemaVersion !== 1) throw new Error('项目版本不受支持。');
  if (!['cubes', 'solids', 'soma', 'nets', 'tiling', 'matchsticks'].includes(String(input.activeTool))) throw new Error('工作台类型无效。');
  if (!Array.isArray(input.cubes) || input.cubes.length > 1000) throw new Error('方块数量无效。');
  const keys = new Set<string>();
  const cubes = input.cubes.map((value) => {
    if (!isRecord(value)) throw new Error('方块数据无效。');
    const cube: CubeCell = {
      x: requireNumber(value.x, '方块 X 坐标', -50, 50, true),
      y: requireNumber(value.y, '方块 Y 坐标', -50, 50, true),
      z: requireNumber(value.z, '方块 Z 坐标', -50, 50, true),
      color: requireColor(value.color),
    };
    const key = cubeKey(cube); if (keys.has(key)) throw new Error('项目中有重复方块坐标。'); keys.add(key); return cube;
  });
  if (!Array.isArray(input.pieces) || input.pieces.length > 100) throw new Error('立体模型数量无效。');
  const pieceIds = new Set<string>();
  const pieces = input.pieces.map((value): PieceInstance => {
    if (!isRecord(value) || !['prism', 'pyramid', 'cylinder', 'cone', 'frustum', 'pyramidFrustum', 'cuboid'].includes(String(value.kind))) throw new Error('立体模型数据无效。');
    const id = requireString(value.id, '模型编号'); if (pieceIds.has(id)) throw new Error('模型编号重复。'); pieceIds.add(id);
    if (!Array.isArray(value.position) || value.position.length !== 3 || !Array.isArray(value.quaternion) || value.quaternion.length !== 4) throw new Error('模型变换无效。');
    const quaternionValues = value.quaternion.map((item) => requireNumber(item, '模型旋转', -1, 1)) as QuaternionTuple;
    const quaternionLength = Math.hypot(...quaternionValues);
    if (quaternionLength < .9 || quaternionLength > 1.1) throw new Error('模型旋转四元数无效。');
    return {
      id, kind: value.kind as SolidKind,
      sides: requireNumber(value.sides, '模型边数', 3, 64, true),
      base: requireNumber(value.base, '模型底边或半径', .1, 30),
      height: requireNumber(value.height, '模型高度', .1, 30),
      ...(isTruncatedSolid(value.kind as SolidKind) ? {topBase: requireNumber(value.topBase ?? Number(value.base)/2, '模型上底', .1, Number(value.base)-.1)} : {}),
      ...(value.kind==='cuboid' ? {width:requireNumber(value.width ?? value.base,'模型宽度',.1,30)} : {}),
      position: value.position.map((item) => requireNumber(item, '模型位置', -1000, 1000)) as Vec3,
      quaternion: quaternionValues.map((item) => item / quaternionLength) as QuaternionTuple,
      color: requireColor(value.color),
    };
  });
  if (!Array.isArray(input.connections) || input.connections.length > 300) throw new Error('磁吸关系无效。');
  const connectionIds = new Set<string>();
  const occupiedFaces = new Set<string>();
  const connections = input.connections.map((value): FaceConnection => {
    if (!isRecord(value)) throw new Error('磁吸关系无效。');
    const id = requireString(value.id, '磁吸编号'); if (connectionIds.has(id)) throw new Error('磁吸编号重复。'); connectionIds.add(id);
    const aId = requireString(value.aId, '磁吸模型编号'); const bId = requireString(value.bId, '磁吸模型编号');
    if (aId === bId || !pieceIds.has(aId) || !pieceIds.has(bId)) throw new Error('磁吸关系引用了不存在的模型。');
    const aFace = requireString(value.aFace, '磁吸面'); const bFace = requireString(value.bFace, '磁吸面');
    if (!compatibleSolidFaces(pieces.find(piece => piece.id === aId)!, aFace, pieces.find(piece => piece.id === bId)!, bFace)) throw new Error('磁吸关系中的面不存在或尺寸不相容。');
    const endpoints = [`${aId}:${aFace}`, `${bId}:${bFace}`];
    if (endpoints.some((endpoint) => occupiedFaces.has(endpoint))) throw new Error('同一个磁吸面被重复占用。');
    endpoints.forEach((endpoint) => occupiedFaces.add(endpoint));
    return { id, aId, bId, aFace, bFace };
  });
  if (!isRecord(input.net) || !Array.isArray(input.net.tiles) || input.net.tiles.length > 300) throw new Error('展开图数据无效。');
  if (!['cube', 'cuboid', 'frustum', 'pyramidFrustum', 'prism', 'pyramid', 'cylinder', 'cone'].includes(String(input.net.target))) throw new Error('展开图目标无效。');
  const netTileIds = new Set<string>();
  const netTiles = input.net.tiles.map((value, index) => { const tile = parseTile(value, `展开图面片 ${index + 1}`); if (netTileIds.has(tile.id)) throw new Error('展开图面片编号重复。'); netTileIds.add(tile.id); return tile; });
  const net: NetState = {
    target: input.net.target as NetTarget,
    sides: requireNumber(input.net.sides, '展开图边数', 3, 12, true),
    base: requireNumber(input.net.base, '展开图底边或半径', .1, 30),
    height: requireNumber(input.net.height, '展开图高度', .1, 30),
    width: input.net.width===undefined?3:requireNumber(input.net.width,'展开图宽',.1,30),
    topBase: input.net.topBase===undefined?Math.min(1,Number(input.net.base)/2):requireNumber(input.net.topBase,'展开图上底',.1,30),
    layoutVariant: input.net.layoutVariant===undefined?0:requireNumber(input.net.layoutVariant,'展开方式',0,2,true),
    cubeNetIndex: requireNumber(input.net.cubeNetIndex, '正方体展开图编号', 0, 10, true),
    cubeNetRotation: input.net.cubeNetRotation === undefined ? 0 : requireNumber(input.net.cubeNetRotation, '展开图方向', 0, 3, true),
    foldProgress: requireNumber(input.net.foldProgress, '折叠进度', 0, 1),
    freeBuild: typeof input.net.freeBuild === 'boolean' ? input.net.freeBuild : (() => { throw new Error('展开图模式无效。'); })(),
    tiles: clearNetFaceColors(netTiles),
  };
  if(input.net.photo!==undefined){
    const photo=input.net.photo;
    if(!isRecord(photo)||!['exact','representative'].includes(String(photo.mode))||!Array.isArray(photo.notes)||photo.notes.length>20||!isRecord(photo.labels)||Object.keys(photo.labels).length>24)throw new Error('题图来源信息无效。');
    const short=(v:unknown,max:number)=>{if(typeof v!=='string'||v.length>max)throw new Error('题图标记过长。');return v;};
    const labels:Record<string,string>={};
    for(const [key,value] of Object.entries(photo.labels)){if(!/^[a-zA-Z0-9_-]+$/.test(key)||['__proto__','constructor','prototype'].includes(key))throw new Error('题图面标记无效。');labels[key]=short(value,24);}
    net.photo={title:short(photo.title,80),mode:photo.mode as 'exact'|'representative',notes:photo.notes.map(n=>short(n,240)),labels,...(photo.annotations!==undefined?{annotations:parseFaceAnnotations(photo.annotations)}:{}),...(photo.options!==undefined?{options:parseDiceOptions(photo.options)}:{})};
    if(photo.origin!==undefined){if(photo.origin!=='question'&&photo.origin!=='custom')throw new Error('图形来源无效。');net.photo.origin=photo.origin;}
    if(photo.paperUnit!==undefined)net.photo.paperUnit=requireNumber(photo.paperUnit,'题图长度比例',.000001,100);
  }
  if(input.net.polyhedron!==undefined)net.polyhedron=parsePolyhedronData(input.net.polyhedron);
  if ((net.target==='frustum'||net.target==='pyramidFrustum') && net.topBase!>=net.base) throw new Error('下底尺寸必须大于上底。');
  if (!isRecord(input.tiling) || !Array.isArray(input.tiling.tiles) || input.tiling.tiles.length > 300) throw new Error('密铺数据无效。');
  const tilingTileIds = new Set<string>();
  const tilingTiles = input.tiling.tiles.map((value, index): PolygonTile => {
    const tile = parseTile(value, `密铺面片 ${index + 1}`); if (tilingTileIds.has(tile.id)) throw new Error('密铺面片编号重复。'); tilingTileIds.add(tile.id);
    if (tile.localPoints) {
      const points = tilePoints(tile), expectedCos = Math.cos(interiorAngle(tile.sides) * Math.PI / 180);
      for (let i = 0; i < points.length; i++) {
        const p = points[i], a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
        const cosine = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (la * lb);
        if (Math.abs(lb - tile.side) > Math.max(1, tile.side) * 1e-6 || Math.abs(cosine - expectedCos) > 1e-6) throw new Error('密铺工作台只支持与边长一致的正多边形。');
      }
    }
    return { id: tile.id, sides: tile.sides, side: tile.side, x: tile.x, y: tile.y, rotation: tile.rotation, color: tile.color, ...(tile.localPoints ? { localPoints: tile.localPoints } : {}) };
  });
  const tiling: TilingState = {
    selectedSides: requireNumber(input.tiling.selectedSides, '密铺边数', 3, 12, true),
    selectedSide: requireNumber(input.tiling.selectedSide, '密铺边长', 1, 10, true),
    tiles: tilingTiles,
  };
  const soma = validateSomaState(input.soma);
  return {
    schemaVersion: 1,
    activeTool: input.activeTool as Tool,
    netSource: ['cubes','solids','example'].includes(String(input.netSource))?input.netSource as 'cubes'|'solids'|'example':null,
    selectedPiece:typeof input.selectedPiece==='string'&&pieceIds.has(input.selectedPiece)?input.selectedPiece:null,
    cubes,
    pieces,
    connections,
    soma,
    net,
    tiling,
  };
}

export function documentToSvg(title: string, faces: SvgFace[], viewBox: [number, number, number, number], annotations='') {
  const content = faces.map((face) => face.circle
    ? `<circle cx="${face.circle.cx}" cy="${face.circle.cy}" r="${face.circle.r}" fill="${face.color}" stroke="#243247" stroke-width="2" vector-effect="non-scaling-stroke"/>`
    : face.path ? `<path d="${face.path}" fill="${face.color}" stroke="#243247" stroke-width="2" vector-effect="non-scaling-stroke"/>` : `<polygon points="${pointsString(face.points ?? [])}" fill="${face.color}" stroke="#243247" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" role="img" aria-label="${title.replace(/[<>"&]/g, '')}"><title>${title.replace(/[<>"&]/g, '')}</title>${content}${annotations}</svg>`;
}
