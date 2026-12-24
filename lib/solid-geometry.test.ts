import { describe, expect, it } from 'vitest';
import { CylinderGeometry, Quaternion, Vector3 } from 'three';
import { compatibleSolidFaces, solidFaceSignature, type PieceInstance, type Vec3 } from './geometry';
import { connectorsFor, convexFor, faceSnap, findGroupSnap, groupAtRoot, groupTransformBlocked, solidFacesCoincide, solidOverlap, solidTranslationBlocked } from './solid-geometry';

const piece = (id: string, patch: Partial<PieceInstance> = {}): PieceInstance => ({ id, kind: 'prism', sides: 4, base: 2, height: 3, color: '#3399ff', position: [0, 0, 0], quaternion: [0, 0, 0, 1], ...patch });
const placed = (moving: PieceInstance, target: PieceInstance, from: string, to: string) => {
  const snap = faceSnap(moving, from, target, to);
  expect(snap, `${moving.kind} ${from} → ${target.kind} ${to}`).not.toBeNull();
  return { ...moving, position: snap!.position, quaternion: snap!.quaternion };
};

describe('solid mesh, face matching and collision', () => {
  it('uses vertices matching the actual visible CylinderGeometry for every model', () => {
    for (const kind of ['prism', 'pyramid', 'cylinder', 'cone'] as const) for (const sides of [3, 4, 5, 7, 12]) {
      const solid = piece('a', { kind, sides });
      const radial = kind === 'cylinder' || kind === 'cone' ? 64 : sides;
      const radius = kind === 'cylinder' || kind === 'cone' ? solid.base : solid.base / (2 * Math.sin(Math.PI / sides));
      const mesh = new CylinderGeometry(kind === 'pyramid' || kind === 'cone' ? 0 : radius, radius, solid.height, radial, 1, false, Math.PI / 2);
      const positions = mesh.getAttribute('position');
      const drawn = Array.from({ length: positions.count }, (_, i) => new Vector3().fromBufferAttribute(positions, i));
      for (const vertex of convexFor(solid).vertices) expect(drawn.some(point => point.distanceTo(vertex) < 1e-6)).toBe(true);
      for (const connector of connectorsFor(solid)) for (const vertex of connector.vertices) expect(Math.abs(vertex.clone().sub(connector.center).dot(connector.normal))).toBeLessThan(1e-8);
      mesh.dispose();
    }
  });

  it('matches all prism and pyramid faces with true perimeter coincidence, including odd polygons', () => {
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.83).toArray() as PieceInstance['quaternion'];
    for (const kind of ['prism', 'pyramid'] as const) for (let sides = 3; sides <= 12; sides++) {
      const target = piece('target', { kind, sides, position: [7, 2, -5], quaternion: rotation });
      const moving = piece('moving', { kind, sides, position: [-3, 4, 6] });
      for (const face of connectorsFor(moving)) {
        const next = placed(moving, target, face.id, face.id);
        expect(solidFacesCoincide(next, face.id, target, face.id)).toBe(true);
        expect(solidOverlap(next, target), `${kind} ${sides} ${face.id}`).toBe(false);
      }
    }
  });

  it('does not confuse a reflected isosceles triangle with an aligned face', () => {
    const a = piece('a', { kind: 'pyramid', sides: 5, height: 4 }), b = piece('b', { kind: 'pyramid', sides: 5, height: 4 });
    const next = placed(a, b, 'side-0', 'side-3');
    const first = connectorsFor(next).find(face => face.id === 'side-0')!;
    const second = connectorsFor(b).find(face => face.id === 'side-3')!;
    const q = new Quaternion(...next.quaternion), p = new Vector3(...next.position);
    expect(first.vertices.every(vertex => second.vertices.some(other => vertex.clone().applyQuaternion(q).add(p).distanceTo(other) < 1e-7))).toBe(true);
  });

  it('permits equal rectangles turned 90°, square base to side, and equilateral triangle base to side', () => {
    const a = piece('a', { base: 2, height: 3 }), b = piece('b', { base: 3, height: 2 });
    expect(compatibleSolidFaces(a, 'side-0', b, 'side-0')).toBe(true);
    expect(solidFacesCoincide(placed(a, b, 'side-0', 'side-0'), 'side-0', b, 'side-0')).toBe(true);
    const cube = piece('cube', { height: 2 });
    expect(solidFacesCoincide(placed(cube, cube, 'bottom', 'side-0'), 'bottom', cube, 'side-0')).toBe(true);
    const tetrahedron = piece('tetrahedron', { kind: 'pyramid', sides: 3, base: 2, height: Math.sqrt(8 / 3) });
    const tri = piece('triangle', { sides: 3 });
    expect(solidFacesCoincide(placed(tri, tetrahedron, 'bottom', 'side-0'), 'bottom', tetrahedron, 'side-0')).toBe(true);
  });

  it('joins circular bases without an artificial preferred spin', () => {
    const target = piece('cylinder', { kind: 'cylinder', quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.237).toArray() as PieceInstance['quaternion'] });
    const moving = piece('cone', { kind: 'cone' });
    const next = placed(moving, target, 'bottom', 'top');
    expect(solidFacesCoincide(next, 'bottom', target, 'top')).toBe(true);
    expect(solidOverlap(next, target)).toBe(false);
    expect(new Quaternion(...moving.quaternion).angleTo(new Quaternion(...next.quaternion))).toBeLessThan(1e-7);
  });

  it('rejects imaginary face IDs and almost-but-not-equal triangles', () => {
    const cone = piece('a', { kind: 'cone', sides: 32 });
    expect(solidFaceSignature(cone, 'top')).toBeNull();
    expect(solidFaceSignature(cone, 'side-0')).toBeNull();
    for (const id of ['side-4', 'side--1', 'side-1.5', 'side-1oops', 'side-00']) expect(solidFaceSignature(piece('b'), id)).toBeNull();
    const a = piece('a', { kind: 'pyramid', sides: 4 });
    expect(compatibleSolidFaces(a, 'side-0', { ...a, height: 3.0001 }, 'side-0')).toBe(false);
  });

  it('allows contact but detects sub-centimetre penetration and curved mesh slivers', () => {
    const a = piece('a'), b = piece('b', { position: [0, 3, 0] });
    expect(solidOverlap(a, b)).toBe(false);
    expect(solidOverlap(a, { ...b, position: [0, 2.995, 0] })).toBe(true);
    const angle = Math.PI / 24;
    const radius = 2, distance = 3.98;
    const cylinder = piece('c', { kind: 'cylinder', base: radius });
    const next = piece('d', { kind: 'cylinder', base: radius, position: [distance * Math.cos(angle), 0, distance * Math.sin(angle)] });
    expect(solidOverlap(cylinder, next)).toBe(true);
  });

  it('does not reject nearby solids just because their bounding spheres intersect', () => {
    const a = piece('a', { kind: 'cylinder', base: 1, height: 10 });
    const b = piece('b', { kind: 'cylinder', base: 1, height: 10, position: [2.1, 0, 0] });
    expect(solidOverlap(a, b)).toBe(false);
  });

  it('detects tunnelling along a drag path and allows moving away from contact', () => {
    const obstacle = piece('o');
    const a = piece('a', { position: [-8, 0, 0] }), end = { ...a, position: [8, 0, 0] as Vec3 };
    expect(solidOverlap(end, obstacle)).toBe(false);
    expect(solidTranslationBlocked(a, end, obstacle)).toBe(true);
    const top = piece('top', { position: [0, 3, 0] });
    expect(solidTranslationBlocked(top, { ...top, position: [0, 7, 0] }, obstacle)).toBe(false);
    expect(solidTranslationBlocked(top, { ...top, position: [0, 2, 0] }, obstacle)).toBe(true);
    expect(solidTranslationBlocked(a, { ...end, position: [8, 6, 0] }, piece('high', { position: [0, 10, 0] }))).toBe(false);
  });

  it('blocks a rotation whose start and finish are clear but whose swept body crosses an obstacle', () => {
    const rod = piece('rod', { base: 0.5, height: 8 });
    const turned = { ...rod, quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2).toArray() as PieceInstance['quaternion'] };
    const obstacle = piece('obstacle', { base: 0.3, height: 0.3, position: [-2, 2, 0] });
    expect(solidOverlap(rod, obstacle)).toBe(false);
    expect(solidOverlap(turned, obstacle)).toBe(false);
    expect(groupTransformBlocked([rod], [turned], [obstacle], rod.id)).toBe(true);
    expect(groupTransformBlocked([rod], [turned], [{ ...obstacle, position: [2, 2, 0] }], rod.id)).toBe(false);
  });

  it('checks far members of a rotating group and permits tangential turns with no penetration', () => {
    const anchor = piece('anchor', { base: 0.5, height: 0.5 }), far = piece('far', { base: 0.5, height: 0.5, position: [0, 8, 0] });
    const end = groupAtRoot([anchor, far], anchor, new Vector3(), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2));
    const obstacle = piece('obstacle', { base: 0.1, height: 0.1, position: [-Math.sqrt(32), Math.sqrt(32), 0] });
    expect(groupTransformBlocked([anchor, far], end, [obstacle], anchor.id)).toBe(true);
    const resting = piece('resting', { position: [0, 3, 0] });
    const rotated = { ...anchor, quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2).toArray() as PieceInstance['quaternion'] };
    expect(groupTransformBlocked([anchor], [rotated], [resting], anchor.id)).toBe(false);
  });

  it('tries another matching face when the nearest snapping position is blocked', () => {
    const moving = piece('moving', { height: 2, position: [0, 2, 0] });
    const target = piece('target', { height: 2 });
    const blocker = piece('blocker', { kind: 'cone', base: 0.5, height: 1, position: [0, 2, 0] });
    const nearest = placed(moving, target, 'bottom', 'top');
    expect(solidOverlap(nearest, blocker)).toBe(true);
    const snap = findGroupSnap([moving], [target, blocker], []);
    expect(snap).not.toBeNull();
    expect(snap!.blocked).toBe(false);
    expect(snap!.movingFace === 'bottom' && snap!.targetFace === 'top').toBe(false);
  });

  it('keeps connected group relative transforms during a snap', () => {
    const anchor = piece('anchor', { position: [0, 5, 0] }), mate = piece('mate', { position: [0, 8, 0] });
    const result = groupAtRoot([anchor, mate], anchor, new Vector3(4, 2, 1), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2));
    expect(new Vector3(...result[0].position).distanceTo(new Vector3(...result[1].position))).toBeCloseTo(3);
    const target = piece('target');
    const snapped = findGroupSnap([anchor, mate], [target], []);
    expect(snapped).not.toBeNull();
    expect(snapped!.blocked).toBe(false);
    expect(solidFacesCoincide(snapped!.pieces.find(item => item.id === snapped!.movingId)!, snapped!.movingFace, target, snapped!.targetFace)).toBe(true);
  });
});
