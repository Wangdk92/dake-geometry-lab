import { Box3, Quaternion, Vector3 } from 'three';
import type { SvgFace, Vec2 } from './geometry';

export interface CubeFoldPanel {
  id: string;
  number: number;
  color: string;
  points: Vec2[];
  flatPosition: Vector3;
  parent: number;
  hinge: Vector3;
  axis: Vector3;
  foldAngle: number;
  joins: { other: number; endpoints: Vector3[] }[];
}

/** Follow actual shared edges, including invalid nets and disconnected components. */
export function buildCubeFold(faces: SvgFace[], options: { edgeLength?:number; angleForJoin?:(a:number,b:number)=>number } = {}): CubeFoldPanel[] {
  if (!faces.length) return [];
  if (faces.some((face) => !face.points || face.points.length < 3)) return [];
  const root = faces[0].points!;
  const edge = new Vector3(root[1][0] - root[0][0], -(root[1][1] - root[0][1]), 0);
  const unit = edge.length();
  if (unit < 0.001) throw new Error('展开图边长无效。');
  const centerOf = (points: Vec2[]) => points.reduce((sum, [x, y]) => sum.add(new Vector3(x, -y, 0)), new Vector3()).divideScalar(points.length);
  const origin = centerOf(root);
  const scale=(options.edgeLength ?? 2)/unit;
  const world = faces.map(face => face.points!.map(([x,y]) => new Vector3(x,-y,0).sub(origin).multiplyScalar(scale)));
  const panels = faces.map((face,index): CubeFoldPanel => {
    const center = centerOf(face.points!).sub(origin).multiplyScalar(scale);
    return { id:face.id, number:index+1, color:face.color, points:world[index].map(p=>[p.x-center.x,p.y-center.y]), flatPosition:center,
      parent:-1, hinge:new Vector3(), axis:new Vector3(), foldAngle:Math.PI/2, joins:[] };
  });
  // Snapping already aligns matching endpoints. A visible near miss must stay
  // disconnected; averaging a two-pixel gap creates a hinge that neither face
  // actually reaches and makes its edges separate during the animation.
  const tolerance = 1e-4 * scale;
  for (let a=0;a<panels.length;a++) for (let b=a+1;b<panels.length;b++) {
    for (let i=0;i<world[a].length;i++) for (let j=0;j<world[b].length;j++) {
      const p=world[a][i], q=world[a][(i+1)%world[a].length];
      const r=world[b][j], s=world[b][(j+1)%world[b].length];
      const reversed=p.distanceTo(s)<=tolerance && q.distanceTo(r)<=tolerance;
      const same=p.distanceTo(r)<=tolerance && q.distanceTo(s)<=tolerance;
      if(!reversed && !same) continue;
      // Winding may differ in older saved kits; real neighbors lie on opposite sides.
      const edgeNormal=q.clone().sub(p).cross(new Vector3(0,0,1));
      if(panels[a].flatPosition.clone().sub(p).dot(edgeNormal)*panels[b].flatPosition.clone().sub(p).dot(edgeNormal)>=0) continue;
      const endpoints=[p.clone().add(reversed?s:r).multiplyScalar(.5),q.clone().add(reversed?r:s).multiplyScalar(.5)];
      panels[a].joins.push({other:b,endpoints}); panels[b].joins.push({other:a,endpoints});
    }
  }
  const ordered:number[]=[]; const visited=new Set<number>();
  for(let rootIndex=0;rootIndex<panels.length;rootIndex++) {
    if(visited.has(rootIndex)) continue;
    const queue=[rootIndex]; visited.add(rootIndex);
    for(let cursor=0;cursor<queue.length;cursor++) {
      const parent=queue[cursor]; ordered.push(parent);
      panels[parent].joins.forEach(({other:child,endpoints})=>{
        if(visited.has(child)) return;
        visited.add(child);queue.push(child);panels[child].parent=parent;
        panels[child].foldAngle=options.angleForJoin?.(parent,child) ?? Math.PI/2;
        panels[child].hinge.copy(endpoints[0]).add(endpoints[1]).multiplyScalar(.5);
        const axis=endpoints[1].clone().sub(endpoints[0]).normalize();
        const toward=panels[child].flatPosition.clone().sub(panels[parent].flatPosition);
        if(axis.dot(new Vector3(0,0,1).cross(toward))<0) axis.negate();
        panels[child].axis.copy(axis);
      });
    }
  }
  return ordered.map(index=>({...panels[index],parent:ordered.indexOf(panels[index].parent),joins:panels[index].joins.map(join=>({...join,other:ordered.indexOf(join.other)}))}));
}

export function cubeFoldPoses(panels: CubeFoldPanel[], progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const eased = t * t * (3 - 2 * t);
  const poses: { position: Vector3; quaternion: Quaternion }[] = [];
  panels.forEach((panel) => {
    if (panel.parent < 0) { poses.push({ position: panel.flatPosition.clone(), quaternion: new Quaternion() }); return; }
    const parent = poses[panel.parent];
    const quaternion = parent.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(panel.axis, eased*panel.foldAngle));
    const position = parent.position.clone()
      .add(panel.hinge.clone().sub(panels[panel.parent].flatPosition).applyQuaternion(parent.quaternion))
      .add(panel.flatPosition.clone().sub(panel.hinge).applyQuaternion(quaternion));
    poses.push({ position, quaternion });
  });
  const corners = panels.map((panel,index)=>panel.points.map(([x,y])=>new Vector3(x,y,0).applyQuaternion(poses[index].quaternion).add(poses[index].position)));
  const bounds = new Box3().setFromPoints(corners.flat());
  const size = bounds.getSize(new Vector3());
  const collisions:[number,number][]=[];
  for(let i=0;i<corners.length;i++) for(let j=i+1;j<corners.length;j++) {
    if(panelsIntersect(corners[i],corners[j])) collisions.push([i,j]);
  }
  const openJoins:[number,number][]=[];
  panels.forEach((panel,i)=>panel.joins.forEach(({other:j,endpoints})=>{
    if(j<=i || panel.parent===j || panels[j].parent===i) return;
    const separated=endpoints.some(point=>point.clone().sub(panel.flatPosition).applyQuaternion(poses[i].quaternion).add(poses[i].position)
      .distanceTo(point.clone().sub(panels[j].flatPosition).applyQuaternion(poses[j].quaternion).add(poses[j].position))>.06);
    if(separated) openJoins.push([i,j]);
  }));
  return { poses, center: bounds.getCenter(new Vector3()), span: Math.max(size.x, size.y, size.z), collisions, openJoins };
}

/** Strict interior intersection of convex panels; shared boundary contact is allowed. */
export function panelsIntersect(a:Vector3[],b:Vector3[]) {
  const normal=(p:Vector3[])=>p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
  const na=normal(a),nb=normal(b);
  const size=Math.max(...[a,b].flatMap(polygon=>polygon.map((point,i)=>point.distanceTo(polygon[(i+1)%polygon.length]))));
  const eps=Math.max(1e-9,size*1e-7);
  const line=na.clone().cross(nb);
  if(line.lengthSq()<1e-16) {
    if(Math.abs(b[0].clone().sub(a[0]).dot(na))>eps) return false;
    for(const polygon of [a,b]) for(let i=0;i<polygon.length;i++) {
      const axis=polygon[(i+1)%polygon.length].clone().sub(polygon[i]).cross(na).normalize();
      const pa=a.map(p=>p.dot(axis)),pb=b.map(p=>p.dot(axis));
      if(Math.min(Math.max(...pa),Math.max(...pb))-Math.max(Math.min(...pa),Math.min(...pb))<=eps) return false;
    }
    return true;
  }
  line.normalize();
  // Each plane cuts a segment through the other panel. The two segment
  // interiors must overlap. Edge-hit-only tests miss symmetric crossings,
  // where every hit happens to land exactly on the other panel's boundary.
  const section=(polygon:Vector3[],origin:Vector3,n:Vector3):[number,number]|null=>{
    const distances=polygon.map(point=>point.clone().sub(origin).dot(n));
    if(Math.min(...distances)>=-eps || Math.max(...distances)<=eps) return null;
    const hits:number[]=[];
    polygon.forEach((point,i)=>{
      const j=(i+1)%polygon.length,dp=distances[i],dq=distances[j];
      if(Math.abs(dp)<=eps) hits.push(point.dot(line));
      if(dp*dq<0) hits.push(point.clone().lerp(polygon[j],dp/(dp-dq)).dot(line));
    });
    return hits.length<2?null:[Math.min(...hits),Math.max(...hits)];
  };
  const sa=section(a,b[0],nb),sb=section(b,a[0],na);
  return Boolean(sa&&sb&&Math.min(sa[1],sb[1])-Math.max(sa[0],sb[0])>eps);
}
