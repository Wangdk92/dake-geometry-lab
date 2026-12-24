import { Quaternion, Vector3 } from 'three';
import { isRoundSolid, isTruncatedSolid, solidFaceSignature, type FaceConnection, type PieceInstance, type QuaternionTuple, type Vec3 } from './geometry';

export interface Connector {
  id: string;
  signature: string;
  center: Vector3;
  normal: Vector3;
  tangent: Vector3;
  vertices: Vector3[];
}

export function connectorsFor(piece: PieceInstance): Connector[] {
  const shape = convexFor({ ...piece, position: [0, 0, 0], quaternion: [0, 0, 0, 1] });
  const pointed = piece.kind === 'pyramid' || piece.kind === 'cone';
  const count = isRoundSolid(piece.kind) ? (pointed ? 1 : 2) : shape.faces.length;
  return shape.faces.slice(0,count).map((indices,index) => {
    const vertices=indices.map(i=>shape.vertices[i].clone());
    const center=vertices.reduce((sum,v)=>sum.add(v),new Vector3()).divideScalar(vertices.length);
    const normal=vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0])).normalize();
    if(normal.dot(center)<0)normal.negate();
    const id=index===0?'bottom':!pointed&&index===1?'top':`side-${index-(pointed?1:2)}`;
    return {id, signature:solidFaceSignature(piece,id)!, center,normal,tangent:vertices[1].clone().sub(vertices[0]).normalize(),vertices};
  });
}

export function worldConnector(piece: PieceInstance, connector: Connector) {
  const q = new Quaternion(...piece.quaternion);
  const position = new Vector3(...piece.position);
  return { ...connector, center: connector.center.clone().applyQuaternion(q).add(position), normal: connector.normal.clone().applyQuaternion(q).normalize(), tangent: connector.tangent.clone().applyQuaternion(q).normalize(), vertices: connector.vertices.map(vertex => vertex.clone().applyQuaternion(q).add(position)) };
}

interface SolidSnap {
  distance: number;
  position: Vec3;
  quaternion: QuaternionTuple;
  targetId: string;
  movingFace: string;
  targetFace: string;
}

const CONTACT_EPSILON = 1e-6;

/** Verify the perimeter, not just a shared centroid and opposite normals. */
export function solidFacesCoincide(a: PieceInstance, aFace: string, b: PieceInstance, bFace: string) {
  const localA = connectorsFor(a).find(face => face.id === aFace);
  const localB = connectorsFor(b).find(face => face.id === bFace);
  if (!localA || !localB || localA.signature !== localB.signature) return false;
  const first = worldConnector(a, localA), second = worldConnector(b, localB);
  if (first.center.distanceTo(second.center) > CONTACT_EPSILON || first.normal.dot(second.normal) > -1 + CONTACT_EPSILON) return false;
  // A circle has no privileged starting vertex (the tessellation is only for drawing).
  if (first.signature.startsWith('circle:')) return true;
  return first.vertices.every(vertex => second.vertices.some(other => vertex.distanceTo(other) < CONTACT_EPSILON));
}

export function faceSnap(moving: PieceInstance, movingFace: string, target: PieceInstance, targetFace: string): SolidSnap | null {
  const localA = connectorsFor(moving).find(face => face.id === movingFace);
  const localB = connectorsFor(target).find(face => face.id === targetFace);
  if (!localA || !localB || localA.signature !== localB.signature || localA.vertices.length !== localB.vertices.length) return null;
  const a = worldConnector(moving, localA), b = worldConnector(target, localB);
  const movingQ = new Quaternion(...moving.quaternion);
  const axis = b.normal.clone().negate();
  const aligned = new Quaternion().setFromUnitVectors(a.normal, axis).multiply(movingQ).normalize();
  if (localA.signature.startsWith('circle:')) {
    // Circular faces are rotationally symmetric; preserve the closest rotation
    // rather than comparing every vertex of a rendering-only polygon.
    return { distance: a.center.distanceTo(b.center), position: b.center.clone().sub(localA.center.clone().applyQuaternion(aligned)).toArray() as Vec3, quaternion: aligned.toArray() as QuaternionTuple, targetId: target.id, movingFace, targetFace };
  }
  const firstRadius = localA.vertices[0].clone().sub(localA.center).applyQuaternion(aligned);
  let best: SolidSnap | null = null, bestAngle = Infinity;
  for (const vertex of b.vertices) {
    const radius = vertex.clone().sub(b.center);
    if (Math.abs(radius.length() - firstRadius.length()) > CONTACT_EPSILON) continue;
    const angle = Math.atan2(firstRadius.clone().cross(radius).dot(axis), firstRadius.dot(radius));
    const quaternion = new Quaternion().setFromAxisAngle(axis, angle).multiply(aligned).normalize();
    const position = b.center.clone().sub(localA.center.clone().applyQuaternion(quaternion));
    const mapped = localA.vertices.map(point => point.clone().applyQuaternion(quaternion).add(position));
    if (!mapped.every(point => b.vertices.some(other => point.distanceTo(other) < CONTACT_EPSILON))) continue;
    const turn = movingQ.angleTo(quaternion);
    if (turn >= bestAngle - 1e-9) continue;
    bestAngle = turn;
    best = { distance: a.center.distanceTo(b.center), position: position.toArray() as Vec3, quaternion: quaternion.toArray() as QuaternionTuple, targetId: target.id, movingFace, targetFace };
  }
  return best;
}

function snapCandidates(moving: PieceInstance, pieces: PieceInstance[], occupied: Set<string>) {
  const candidates: SolidSnap[] = [];
  for (const localA of connectorsFor(moving)) {
    if (occupied.has(`${moving.id}:${localA.id}`)) continue;
    const a = worldConnector(moving, localA);
    for (const target of pieces) for (const localB of connectorsFor(target)) {
      if (occupied.has(`${target.id}:${localB.id}`) || localA.signature !== localB.signature) continue;
      if (a.center.distanceTo(worldConnector(target, localB).center) > 2.6) continue;
      const snap = faceSnap(moving, localA.id, target, localB.id);
      if (snap) candidates.push(snap);
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance);
}

function inverseQuaternion(tuple: QuaternionTuple) {
  return new Quaternion(-tuple[0], -tuple[1], -tuple[2], tuple[3]).normalize();
}

export function componentIds(start: string, connections: FaceConnection[]) {
  const visited = new Set([start]); const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    connections.forEach((connection) => {
      const next = connection.aId === current ? connection.bId : connection.bId === current ? connection.aId : null;
      if (next && !visited.has(next)) { visited.add(next); queue.push(next); }
    });
  }
  return visited;
}

export function localPose(piece: PieceInstance, anchor: PieceInstance) {
  const inverse = inverseQuaternion(anchor.quaternion);
  const position = new Vector3(...piece.position).sub(new Vector3(...anchor.position)).applyQuaternion(inverse);
  const quaternion = inverse.multiply(new Quaternion(...piece.quaternion)).normalize();
  return { position, quaternion };
}

export function groupAtRoot(group: PieceInstance[], anchor: PieceInstance, position: Vector3, quaternion: Quaternion) {
  return group.map((piece): PieceInstance => {
    const local = localPose(piece, anchor);
    return {
      ...piece,
      position: local.position.applyQuaternion(quaternion).add(position).toArray() as Vec3,
      quaternion: quaternion.clone().multiply(local.quaternion).normalize().toArray() as QuaternionTuple,
    };
  });
}

interface ConvexPolyhedron { vertices: Vector3[]; faces: number[][]; edges: [number, number][] }

export function convexFor(piece: PieceInstance): ConvexPolyhedron {
  // Match the visible CylinderGeometry exactly, including the curved 64-gon mesh.
  const sides = isRoundSolid(piece.kind) ? 64 : piece.kind==='cuboid' ? 4 : piece.sides;
  const radius = isRoundSolid(piece.kind) ? piece.base : piece.base / (2 * Math.sin(Math.PI / piece.sides));
  const bottom = piece.kind==='cuboid' ? [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>new Vector3(x*piece.base/2,-piece.height/2,z*(piece.width??piece.base)/2)) : Array.from({ length: sides }, (_, index) => new Vector3(Math.cos(index * Math.PI * 2 / sides) * radius, -piece.height / 2, Math.sin(index * Math.PI * 2 / sides) * radius));
  const faces: number[][] = []; const edgeSet = new Set<string>(); const edgeList: [number, number][] = [];
  const addEdge = (a: number, b: number) => { const key = a < b ? `${a}:${b}` : `${b}:${a}`; if (!edgeSet.has(key)) { edgeSet.add(key); edgeList.push([a, b]); } };
  let vertices: Vector3[];
  if (piece.kind === 'pyramid' || piece.kind === 'cone') {
    vertices = [...bottom, new Vector3(0, piece.height / 2, 0)];
    const apex = sides; faces.push(Array.from({ length: sides }, (_, index) => sides - 1 - index));
    for (let index = 0; index < sides; index += 1) {
      const next = (index + 1) % sides; faces.push([index, next, apex]); addEdge(index, next); addEdge(index, apex);
    }
  } else {
    const ratio=isTruncatedSolid(piece.kind)?(piece.topBase??piece.base/2)/piece.base:1;
    const top = bottom.map((vertex) => new Vector3(vertex.x*ratio, piece.height / 2, vertex.z*ratio)); vertices = [...bottom, ...top];
    faces.push(Array.from({ length: sides }, (_, index) => sides - 1 - index));
    faces.push(Array.from({ length: sides }, (_, index) => sides + index));
    for (let index = 0; index < sides; index += 1) {
      const next = (index + 1) % sides; faces.push([index, next, sides + next, sides + index]);
      addEdge(index, next); addEdge(sides + index, sides + next); addEdge(index, sides + index);
    }
  }
  const quaternion = new Quaternion(...piece.quaternion); const position = new Vector3(...piece.position);
  return { vertices: vertices.map((vertex) => vertex.applyQuaternion(quaternion).add(position)), faces, edges: edgeList };
}

function axesFor(shape: ConvexPolyhedron) {
  const normals: Vector3[] = [], directions: Vector3[] = [];
  const addUnique = (list: Vector3[], axis: Vector3) => {
    if (axis.lengthSq() < 1e-18) return;
    axis.normalize();
    if (!list.some(current => Math.abs(current.dot(axis)) > 1 - 1e-10)) list.push(axis);
  };
  for (const face of shape.faces) {
    const [first, second, third] = face.map(index => shape.vertices[index]);
    addUnique(normals, second.clone().sub(first).cross(third.clone().sub(first)));
  }
  for (const [first, second] of shape.edges) addUnique(directions, shape.vertices[second].clone().sub(shape.vertices[first]));
  return { normals, directions };
}

function interval(vertices: Vector3[], axis: Vector3) {
  let min = Infinity, max = -Infinity;
  for (const vertex of vertices) { const value = vertex.dot(axis); min = Math.min(min, value); max = Math.max(max, value); }
  return { min, max };
}

function visitAxes(a: ConvexPolyhedron, b: ConvexPolyhedron, separates: (axis: Vector3) => boolean) {
  const first = axesFor(a), second = axesFor(b);
  // Early-out before expensive edge cross-products (particularly cones).
  for (const axis of [...first.normals, ...second.normals]) if (separates(axis)) return true;
  for (const edgeA of first.directions) for (const edgeB of second.directions) {
    const axis = edgeA.clone().cross(edgeB);
    if (axis.lengthSq() > 1e-18 && separates(axis.normalize())) return true;
  }
  return false;
}

export function solidOverlap(aPiece: PieceInstance, bPiece: PieceInstance) {
  const a = convexFor(aPiece), b = convexFor(bPiece);
  const separates = (axis: Vector3) => {
    const first = interval(a.vertices, axis), second = interval(b.vertices, axis);
    return first.max <= second.min + CONTACT_EPSILON || second.max <= first.min + CONTACT_EPSILON;
  };
  if ([new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].some(separates)) return false;
  return !visitAxes(a, b, separates);
}

/** Continuous translation test: fast pointer moves cannot tunnel through a model. */
export function solidTranslationBlocked(start: PieceInstance, end: PieceInstance, obstacle: PieceInstance) {
  const delta = new Vector3(...end.position).sub(new Vector3(...start.position));
  if (delta.lengthSq() < 1e-18) return solidOverlap(end, obstacle);
  const a = convexFor(start), b = convexFor(obstacle);
  let enter = 0, exit = 1;
  const separates = (axis: Vector3) => {
    const first = interval(a.vertices, axis), second = interval(b.vertices, axis), velocity = delta.dot(axis);
    const low = second.min - first.max + CONTACT_EPSILON, high = second.max - first.min - CONTACT_EPSILON;
    if (Math.abs(velocity) < 1e-12) return low >= 0 || high <= 0;
    const t1 = low / velocity, t2 = high / velocity;
    enter = Math.max(enter, Math.min(t1, t2)); exit = Math.min(exit, Math.max(t1, t2));
    return enter >= exit;
  };
  if (visitAxes(a, b, separates)) return false;
  return enter < exit && exit > 0 && enter < 1;
}

export function groupTranslationBlocked(start: PieceInstance[], end: PieceInstance[], outside: PieceInstance[]) {
  return start.some(piece => {
    const target = end.find(candidate => candidate.id === piece.id);
    return target ? outside.some(obstacle => solidTranslationBlocked(piece, target, obstacle)) : false;
  });
}

/** Conservatively certify a rigid turn, including connected pieces far from the pivot.
 * Endpoint projections bound each arc after expanding by its exact sagitta.
 * Intervals that cannot be certified are subdivided; uncertainty blocks the turn.
 * This cannot miss a thin obstacle between animation samples.
 */
export function groupTransformBlocked(start: PieceInstance[], end: PieceInstance[], outside: PieceInstance[], anchorId: string) {
  if (!outside.length) return false;
  const firstAnchor = start.find(piece => piece.id === anchorId), lastAnchor = end.find(piece => piece.id === anchorId);
  if (!firstAnchor || !lastAnchor) return true;
  const rotation = new Quaternion(...lastAnchor.quaternion).multiply(inverseQuaternion(firstAnchor.quaternion)).normalize();
  if (rotation.w < 0) rotation.set(-rotation.x, -rotation.y, -rotation.z, -rotation.w);
  const angle = 2 * Math.acos(Math.max(-1, Math.min(1, rotation.w)));
  if (angle < 1e-9) return groupTranslationBlocked(start, end, outside);
  const rotationAxis = new Vector3(rotation.x, rotation.y, rotation.z).normalize();
  const pivot = new Vector3(...firstAnchor.position), lastPivot = new Vector3(...lastAnchor.position);
  const poseAt = (piece: PieceInstance, progress: number): PieceInstance => {
    const turn = new Quaternion().setFromAxisAngle(rotationAxis, angle * progress);
    return { ...piece, position: new Vector3(...piece.position).sub(pivot).applyQuaternion(turn).add(pivot.clone().lerp(lastPivot, progress)).toArray() as Vec3, quaternion: turn.multiply(new Quaternion(...piece.quaternion)).normalize().toArray() as QuaternionTuple };
  };
  return start.some(piece => {
    const vertices = convexFor(piece).vertices;
    const radius = Math.max(...vertices.map(vertex => vertex.clone().sub(pivot).cross(rotationAxis).length()));
    return outside.some(obstacle => {
      const fixed = convexFor(obstacle);
      const blockedInterval = (low: number, high: number, depth: number): boolean => {
        const first = convexFor(poseAt(piece, low)), last = convexFor(poseAt(piece, high));
        const sagitta = radius * (1 - Math.cos(angle * (high - low) / 2));
        const separates = (axis: Vector3) => {
          const a = interval(first.vertices, axis), b = interval(last.vertices, axis), target = interval(fixed.vertices, axis);
          const margin = sagitta * Math.sqrt(Math.max(0, 1 - axis.dot(rotationAxis) ** 2));
          return Math.max(a.max, b.max) + margin <= target.min + CONTACT_EPSILON || target.max <= Math.min(a.min, b.min) - margin + CONTACT_EPSILON;
        };
        if ([new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].some(separates) || visitAxes(first, fixed, separates) || visitAxes(last, fixed, separates)) return false;
        const middle = (low + high) / 2;
        if (solidOverlap(poseAt(piece, middle), obstacle)) return true;
        if (depth >= 14) return true;
        return blockedInterval(low, middle, depth + 1) || blockedInterval(middle, high, depth + 1);
      };
      return blockedInterval(0, 1, 0);
    });
  });
}

export function groupCollision(group: PieceInstance[], outside: PieceInstance[]) {
  return group.some((piece) => outside.some((target) => solidOverlap(piece, target)));
}

export interface GroupSnap {
  distance: number;
  pieces: PieceInstance[];
  movingId: string;
  targetId: string;
  movingFace: string;
  targetFace: string;
  blocked: boolean;
}

export function findGroupSnap(group: PieceInstance[], outside: PieceInstance[], connections: FaceConnection[]): GroupSnap | null {
  let bestBlocked: GroupSnap | null = null;
  const occupied = new Set(connections.flatMap(connection => [`${connection.aId}:${connection.aFace}`, `${connection.bId}:${connection.bFace}`]));
  const candidates = group.flatMap(moving => snapCandidates(moving, outside, occupied).map(snap => ({ moving, snap }))).sort((a, b) => a.snap.distance - b.snap.distance);
  for (const { moving, snap } of candidates) {
    const correction = new Quaternion(...snap.quaternion).multiply(inverseQuaternion(moving.quaternion)).normalize();
    const targetPosition = new Vector3(...snap.position), movingPosition = new Vector3(...moving.position);
    const pieces = group.map((piece): PieceInstance => ({
      ...piece,
      position: new Vector3(...piece.position).sub(movingPosition).applyQuaternion(correction).add(targetPosition).toArray() as Vec3,
      quaternion: correction.clone().multiply(new Quaternion(...piece.quaternion)).normalize().toArray() as QuaternionTuple,
    }));
    const candidate: GroupSnap = { distance: snap.distance, pieces, movingId: moving.id, targetId: snap.targetId, movingFace: snap.movingFace, targetFace: snap.targetFace, blocked: pieces.some(piece => piece.position.some(value => !Number.isFinite(value) || Math.abs(value) > 1000)) || groupCollision(pieces, outside) };
    // A blocked nearest face must not hide a slightly farther valid placement.
    if (!candidate.blocked) return candidate;
    bestBlocked ??= candidate;
  }
  return bestBlocked;
}
