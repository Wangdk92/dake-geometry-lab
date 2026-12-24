import { SOMA_PIECE_DEFINITIONS, type SomaPieceId } from '@/lib/soma';

// Exact isometric projection of the same unit cells used by the 3D piece.
export function SomaThumbnail({ id }: { id: SomaPieceId }) {
  const definition = SOMA_PIECE_DEFINITIONS[id];
  const project = ([x,y,z]: number[]) => [(x-z)*.866, (x+z)*.5-y];
  const cells = [...definition.cells].sort((a,b) => a[0]+a[1]+a[2]-b[0]-b[1]-b[2]);
  const faces = cells.flatMap(([x,y,z]) => [
    { shade: 1, points: [[x,y+1,z],[x+1,y+1,z],[x+1,y+1,z+1],[x,y+1,z+1]] },
    { shade: .79, points: [[x,y,z+1],[x+1,y,z+1],[x+1,y+1,z+1],[x,y+1,z+1]] },
    { shade: .62, points: [[x+1,y,z],[x+1,y,z+1],[x+1,y+1,z+1],[x+1,y+1,z]] },
  ].map((face) => ({ ...face, points: face.points.map(project) })));
  const points = faces.flatMap((face) => face.points);
  const minX = Math.min(...points.map(p=>p[0]))-.12, minY = Math.min(...points.map(p=>p[1]))-.12;
  const width = Math.max(...points.map(p=>p[0]))-minX+.12, height = Math.max(...points.map(p=>p[1]))-minY+.12;
  const rgb = [1,3,5].map(index=>parseInt(definition.color.slice(index,index+2),16));
  return <svg viewBox={`${minX} ${minY} ${width} ${height}`} aria-hidden="true">{faces.map((face,index)=><polygon key={index} points={face.points.map(p=>p.join(',')).join(' ')} fill={`rgb(${rgb.map(value=>Math.round(value*face.shade)).join(',')})`} stroke="white" strokeWidth=".025" strokeLinejoin="round" />)}</svg>;
}
