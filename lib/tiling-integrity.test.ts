import { describe, expect, it } from 'vitest';
import { connectedTilePairs, createTilingTemplate, overlapTileIds, snapTile, tilePoints, vertexClusters, type PolygonTile } from './geometry';

const square = (id: string, x: number, y: number, side = 60): PolygonTile => ({ id, sides: 4, side, x, y, rotation: Math.PI / 4, color: '#7296e8' });

describe('visible tiling geometry agrees with educational feedback', () => {
  it('does not report a closed 360 degree vertex when four squares have physical gaps', () => {
    const tiles = createTilingTemplate(4).map(tile => ({ ...tile, x: tile.x + Math.sign(tile.x - 400) * 2, y: tile.y + Math.sign(tile.y - 300) * 2 }));
    const center = vertexClusters(tiles).find(cluster => Math.abs(cluster.x - 400) < 1 && Math.abs(cluster.y - 300) < 1)!;
    expect(center.angle).toBeCloseTo(360);
    expect(center.status).toBe('gap');
    expect(connectedTilePairs(tiles)).toHaveLength(0);
  });

  it('only recognizes actually shared edges, rather than one-pixel near misses', () => {
    expect(connectedTilePairs([square('a', 200, 200), square('b', 261, 200)])).toHaveLength(0);
    expect(connectedTilePairs([square('a', 200, 200), square('b', 260, 200)])).toEqual([['a', 'b']]);
  });

  it('does not claim magnetic edge alignment for slightly unequal edge lengths', () => {
    const moving = square('moving', 261, 200, 60.5);
    expect(snapTile(moving, [square('base', 200, 200)])).toBe(moving);
  });

  it('aligns reversed-winding imported polygons on the outside of a common edge', () => {
    const original = square('moving', 266, 205);
    const moving = { ...original, rotation: 0, localPoints: tilePoints({ ...original, x: 0, y: 0 }).reverse() };
    const base = square('base', 200, 200);
    const result = snapTile(moving, [base]);
    expect(connectedTilePairs([base, result])).toHaveLength(1);
    expect(overlapTileIds([base, result]).size).toBe(0);
  });

  it('never chooses an overlapping magnetic destination when another free edge is available', () => {
    const base = square('base', 200, 200);
    const blocker = square('blocker', 260, 200);
    const moving = square('moving', 262, 208);
    const result = snapTile(moving, [base, blocker]);
    expect(result).not.toBe(moving);
    expect(overlapTileIds([base, blocker, result]).size).toBe(0);
  });
});
