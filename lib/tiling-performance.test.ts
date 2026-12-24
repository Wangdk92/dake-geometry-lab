import { describe, expect, it } from 'vitest';
import { createTilingTemplate, overlapTileIds, polygonsOverlap, tilePoints, vertexClusters, type PolygonTile } from './geometry';

describe('tiling broadphase and vertex buckets', () => {
  it('matches exact pairwise collision results for mixed rotated polygons', () => {
    const tiles: PolygonTile[] = Array.from({ length: 40 }, (_, index) => ({ id: `${index}`, sides: 3 + index % 10, side: 32, x: Math.sin(index * 71) * 220, y: Math.cos(index * 19) * 200, rotation: index * .31, color: '#abcdef' }));
    const reference = new Set<string>();
    tiles.forEach((tile, a) => tiles.slice(a + 1).forEach((other) => {
      if (polygonsOverlap(tilePoints(tile), tilePoints(other))) { reference.add(tile.id); reference.add(other.id); }
    }));
    expect([...overlapTileIds(tiles)].sort()).toEqual([...reference].sort());
  });

  it('keeps shared-vertex angle sums and overlap classification correct', () => {
    for (const sides of [3, 4, 6] as const) {
      const tiles = createTilingTemplate(sides);
      const overlaps = overlapTileIds(tiles);
      expect(overlaps.size).toBe(0);
      expect(vertexClusters(tiles, 7, overlaps).some((cluster) => cluster.status === 'closed' && Math.abs(cluster.angle - 360) < 1e-8)).toBe(true);
      const duplicate = { ...tiles[0], id: 'duplicate' };
      expect(vertexClusters([...tiles, duplicate]).some((cluster) => cluster.status === 'conflict')).toBe(true);
    }
  });

  it('handles 300 separated dodecagons with no false contacts', () => {
    const tiles: PolygonTile[] = Array.from({ length: 300 }, (_, index) => ({ id: `${index}`, sides: 12, side: 60, x: index % 20 * 400, y: Math.floor(index / 20) * 400, rotation: 0, color: '#abcdef' }));
    const start = performance.now();
    const overlaps = overlapTileIds(tiles);
    const clusters = vertexClusters(tiles, 7, overlaps);
    console.info(`300-tile collision + vertex analysis: ${(performance.now() - start).toFixed(1)} ms`);
    expect(overlaps.size).toBe(0);
    expect(clusters).toHaveLength(3600);
    expect(clusters.every((cluster) => cluster.status === 'gap')).toBe(true);
  });
});
