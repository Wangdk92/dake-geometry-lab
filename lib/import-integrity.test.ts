import { describe, expect, it } from 'vitest';
import { initialDocument, netFaceKit, validateImportedDocument, type NetTile } from './geometry';

const face = (localPoints: [number, number][]): NetTile => ({ id: 'face', sides: localPoints.length, side: 40, x: 100, y: 100, rotation: 0, color: '#123456', localPoints });

describe('imported geometric assumptions', () => {
  it('rejects self-crossing, concave and degenerate faces before folding', () => {
    for (const points of [ [[0,0],[40,40],[0,40],[40,0]], [[0,0],[40,0],[10,10],[0,40]], [[0,0],[40,0],[40,0],[0,40]] ] as [number,number][][]) {
      const doc = initialDocument(); doc.net.tiles = [face(points)];
      expect(() => validateImportedDocument(doc)).toThrow(/凸多边形/);
    }
  });
  it('accepts generated dimension-aware kits, including legacy reversed winding', () => {
    for (const target of ['prism','pyramid'] as const) for (let n=3;n<=12;n++) {
      const doc = initialDocument(); doc.net.tiles=netFaceKit(target,n,2,7);
      expect(() => validateImportedDocument(doc)).not.toThrow();
      doc.net.tiles=doc.net.tiles.map(tile=>({...tile,localPoints:tile.localPoints?.slice().reverse()}));
      expect(() => validateImportedDocument(doc)).not.toThrow();
    }
  });
  it('does not treat an imported rectangle as a regular square', () => {
    const doc=initialDocument(); doc.tiling.tiles=[face([[0,0],[40,0],[40,20],[0,20]])];
    expect(() => validateImportedDocument(doc)).toThrow(/正多边形/);
    doc.tiling.tiles=[face([[0,0],[40,0],[40,40],[0,40]])];
    expect(() => validateImportedDocument(doc)).not.toThrow();
  });
  it('rejects magnetic links referencing imaginary or incompatible faces', () => {
    const doc=initialDocument();
    doc.pieces=['a','b'].map(id=>({id,kind:'prism',sides:3,base:2,height:3,position:[0,0,0],quaternion:[0,0,0,1],color:'#123456'}));
    doc.connections=[{id:'link',aId:'a',bId:'b',aFace:'side-999',bFace:'bottom'}];
    expect(() => validateImportedDocument(doc)).toThrow(/面不存在|不相容/);
  });
});
