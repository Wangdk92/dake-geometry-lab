import { describe, expect, it } from 'vitest';
import {
  CUBE_NETS,
  canRegularTile,
  compatibleSolidFaces,
  connectedTilePairs,
  createTilingTemplate,
  curvedNetPoint,
  cubeMetrics,
  cubeNetLayout,
  initialDocument,
  interiorAngle,
  netFaceKit,
  polygonsOverlap,
  regularPolygonArea,
  rotateCubes,
  snapTile,
  solidMetrics,
  tileComponents,
  validateImportedDocument,
  validateNet,
  vertexClusters,
  type CubeCell,
  type NetTile,
  type PolygonTile,
} from './geometry';

const cube = (x: number, y: number, z: number): CubeCell => ({ x, y, z, color: '#000000' });

describe('unit cubes', () => {
  it('calculates count, bounds, components and exposed surface area', () => {
    expect(cubeMetrics([])).toMatchObject({ count: 0, volume: 0, surfaceArea: 0, components: 0 });
    expect(cubeMetrics([cube(0, 0, 0)])).toMatchObject({ count: 1, volume: 1, surfaceArea: 6, components: 1 });
    expect(cubeMetrics([cube(0, 0, 0), cube(1, 0, 0)])).toMatchObject({ surfaceArea: 10, components: 1 });
    expect(cubeMetrics([cube(0, 0, 0), cube(2, 0, 0)])).toMatchObject({ components: 2, bounds: { size: [3, 1, 1] } });
  });

  it('counts a hollow centre correctly', () => {
    const cells: CubeCell[] = [];
    for (let x = 0; x < 3; x += 1) for (let y = 0; y < 3; y += 1) for (let z = 0; z < 3; z += 1) {
      if (!(x === 1 && y === 1 && z === 1)) cells.push(cube(x, y, z));
    }
    expect(cubeMetrics(cells)).toMatchObject({ count: 26, surfaceArea: 60, components: 1 });
  });

  it('handles the 1000-cube performance acceptance dataset deterministically', () => {
    const cells = Array.from({ length: 1000 }, (_, index) => cube(index % 10, Math.floor(index / 10) % 10, Math.floor(index / 100)));
    expect(cubeMetrics(cells)).toMatchObject({ count: 1000, volume: 1000, surfaceArea: 600, components: 1, bounds: { size: [10, 10, 10] } });
  });

  it('rotates by exact integer quarter turns and returns after four turns', () => {
    const original = [cube(2, -1, 3), cube(-4, 0, 1)];
    for (const axis of ['x', 'y', 'z'] as const) {
      let current = original;
      for (let turn = 0; turn < 4; turn += 1) current = rotateCubes(current, axis)!;
      expect(current).toEqual(original);
    }
    expect(rotateCubes([cube(51, 0, 0)], 'y')).toBeNull();
  });
});

describe('solid definitions', () => {
  it.each([3, 4, 6, 12])('generates prism topology for n=%i', (n) => {
    const metrics = solidMetrics('prism', n, 3, 5);
    expect(metrics).toMatchObject({ vertices: 2 * n, edges: 3 * n, faces: n + 2 });
    expect(metrics.volume).toBeCloseTo(regularPolygonArea(n, 3) * 5, 8);
  });

  it.each([3, 4, 6, 12])('generates pyramid topology for n=%i', (n) => {
    const metrics = solidMetrics('pyramid', n, 3, 5);
    expect(metrics).toMatchObject({ vertices: n + 1, edges: 2 * n, faces: n + 1 });
    expect(metrics.volume).toBeCloseTo(regularPolygonArea(n, 3) * 5 / 3, 8);
  });

  it('preserves exact pi expressions for curved solids', () => {
    expect(solidMetrics('cylinder', 0, 2, 3)).toMatchObject({ exactVolume: '12π', exactSurface: '20π' });
    expect(solidMetrics('cone', 0, 3, 4).exactVolume).toBe('36π/3');
  });

  it('matches only compatible, usable planar connector faces', () => {
    const cylinder = { kind: 'cylinder' as const, sides: 32, base: 2, height: 4 };
    const cone = { kind: 'cone' as const, sides: 32, base: 2, height: 7 };
    const prism = { kind: 'prism' as const, sides: 4, base: 2, height: 4 };
    expect(compatibleSolidFaces(cylinder, 'bottom', cone, 'bottom')).toBe(true);
    expect(compatibleSolidFaces(cylinder, 'bottom', prism, 'bottom')).toBe(false);
    expect(compatibleSolidFaces(cylinder, 'side-0', cone, 'side-0')).toBe(false);
    expect(compatibleSolidFaces(prism, 'side-0', { ...prism, height: 5 }, 'side-1')).toBe(false);
  });

  it.each(['cylinder', 'cone'] as const)('keeps curved net endpoints exact for %s', (kind) => {
    const flat = curvedNetPoint(kind, 2, 3, .23, .75, 0);
    expect(flat[2]).toBe(0);
    const start=curvedNetPoint(kind,2,3,0,1,1),end=curvedNetPoint(kind,2,3,1,1,1);
    start.forEach((value,i)=>expect(value).toBeCloseTo(end[i],8));
    if (kind === 'cone') expect(curvedNetPoint(kind, 2, 3, .8, 0, 1)).toEqual([0, 0, 0]);
  });
});

describe('nets and deterministic snapping', () => {
  it('contains 11 unique six-face cube nets', () => {
    const normalized = CUBE_NETS.map((net) => [...net].map(([x, y]) => `${x},${y}`).sort().join('|'));
    expect(CUBE_NETS).toHaveLength(11);
    expect(new Set(normalized)).toHaveLength(11);
    CUBE_NETS.forEach((_, index) => expect(cubeNetLayout(index).faces).toHaveLength(6));
  });

  it('accepts a connected non-overlapping cube face inventory and explains failures', () => {
    const net = cubeNetLayout(0, 40);
    const tiles: NetTile[] = net.faces.map((face, index) => {
      const points = face.points!;
      return { id: `f${index}`, sides: 4, side: 40, x: (points[0][0] + points[2][0]) / 2, y: (points[0][1] + points[2][1]) / 2, rotation: Math.PI / 4, color: '#000' };
    });
    expect(validateNet(tiles, 'cube', 4).valid).toBe(true);
    expect(validateNet(tiles.slice(0, 5), 'cube', 4).message).toContain('还需要');
  });

  it('rejects the connected 2×3 rectangle that cannot fold into a cube', () => {
    const tiles: NetTile[] = Array.from({ length: 6 }, (_, index) => ({ id: `r${index}`, sides: 4, side: 40, x: (index % 3) * 40, y: Math.floor(index / 3) * 40, rotation: Math.PI / 4, color: '#000000' }));
    expect(validateNet(tiles, 'cube', 4)).toMatchObject({ valid: false });
    expect(validateNet(tiles, 'cube', 4).message).toMatch(/回路|不能折成/);
  });

  it('creates dimension-aware prism and pyramid face kits', () => {
    const prism = netFaceKit('prism', 6, 3, 7); const pyramid = netFaceKit('pyramid', 5, 4, 6);
    expect(prism.filter((face) => face.role === 'base')).toHaveLength(2);
    expect(prism.filter((face) => face.role === 'side')).toHaveLength(6);
    expect(pyramid.filter((face) => face.role === 'base')).toHaveLength(1);
    expect(pyramid.filter((face) => face.role === 'side')).toHaveLength(5);
    expect(new Set(prism.filter((face) => face.role === 'side').map((face) => face.localPoints?.map((point) => point.join(',')).join('|'))).size).toBe(1);
  });

  it('snaps equal edges and keeps the result connected without overlap', () => {
    const fixed: PolygonTile = { id: 'a', sides: 4, side: 60, x: 200, y: 200, rotation: Math.PI / 4, color: '#000' };
    const moving: PolygonTile = { ...fixed, id: 'b', x: 280 };
    const snapped = snapTile(moving, [fixed], 40);
    expect(connectedTilePairs([fixed, snapped])).toEqual([['a', 'b']]);
    expect(tileComponents([fixed, snapped])).toBe(1);
    expect(polygonsOverlap(
      [[0, 0], [10, 0], [10, 10], [0, 10]],
      [[5, 5], [15, 5], [15, 15], [5, 15]],
    )).toBe(true);
  });
});

describe('regular polygon tessellation', () => {
  it('strictly allows only the three regular monohedral tilings', () => {
    expect(canRegularTile(3)).toBe(true);
    expect(canRegularTile(4)).toBe(true);
    expect(canRegularTile(6)).toBe(true);
    expect(canRegularTile(5)).toBe(false);
    expect(canRegularTile(12)).toBe(false);
    expect(interiorAngle(5)).toBe(108);
  });

  it.each([3, 4, 6])('builds a deterministic connected starter for n=%i', (n) => {
    const first = createTilingTemplate(n as 3 | 4 | 6);
    const second = createTilingTemplate(n as 3 | 4 | 6);
    expect(first).toEqual(second);
    expect(tileComponents(first)).toBe(1);
    expect(vertexClusters(first).some((cluster) => cluster.status === 'closed')).toBe(true);
  });

  it('marks boundary vertices as gaps and overlapping closed sums as conflicts', () => {
    const square = createTilingTemplate(4)[0];
    expect(vertexClusters([square]).every((cluster) => cluster.status === 'gap')).toBe(true);
    const overlaps = Array.from({ length: 4 }, (_, index) => ({ ...square, id: `overlap-${index}` }));
    expect(vertexClusters(overlaps).every((cluster) => cluster.status === 'conflict')).toBe(true);
  });
});

describe('project import', () => {
  it('round-trips a valid document and rejects unsafe replacements', () => {
    const document = initialDocument();
    expect(validateImportedDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);
    expect(() => validateImportedDocument({ ...document, schemaVersion: 2 })).toThrow('版本');
    expect(() => validateImportedDocument({ ...document, cubes: [cube(0, 0, 0), cube(0, 0, 0)] })).toThrow('重复');
    expect(() => validateImportedDocument({ ...document, cubes: [cube(51, 0, 0)] })).toThrow('方块 X 坐标');
    const imported = validateImportedDocument({ ...document, setTool: null, addCube: null });
    expect('setTool' in imported).toBe(false);
  });

  it('adds a fresh Soma workbench when importing an older version-1 project', () => {
    const { soma: _soma, ...olderDocument } = initialDocument();
    const imported = validateImportedDocument(olderDocument);
    expect(imported.soma.pieces).toHaveLength(7);
    expect(imported.soma.solutionIndex).toBeNull();
  });
});
