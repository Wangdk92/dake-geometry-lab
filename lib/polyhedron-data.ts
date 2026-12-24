/** Serializable geometry only. Recognition and folding never execute imported code. */
export interface PolyhedronFace {
  id:string; label:string; vertices:number[];
  points?:[number,number][];
  edgeLabels?:string[];
  solidEdgeLabels?:string[];
}
export interface PolyhedronData {
  vertices:[number,number,number][];
  vertexLabels?:string[];
  faces:PolyhedronFace[];
  variant?:number;
  /** An explicitly supplied sheet assembly; may include concave hinges. */
  surfaceMode?:'paper';
  allowOpen?:boolean;
}
export interface FaceAnnotations {vertices?:string[];edges?:string[];}
export interface DiceOption {label:string;top:string;front:string;right:string;}
const object=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
export const safeGeometryId=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&/^[a-zA-Z0-9_-]+$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const label=(v:unknown,max=24)=>{if(typeof v!=='string'||v.length>max)throw new Error('题图标记无效或过长。');return v.trim();};
export function parseFaceAnnotations(v:unknown):Record<string,FaceAnnotations>|undefined {
  if(v===undefined)return undefined;
  if(!object(v)||Object.keys(v).length>24)throw new Error('面上的点、棱标记无效。');
  return Object.fromEntries(Object.entries(v).map(([id,item])=>{
    if(!safeGeometryId(id)||!object(item))throw new Error('面标记编号无效。');
    const result:FaceAnnotations={};
    for(const key of ['vertices','edges'] as const)if(item[key]!==undefined){const values=item[key];if(!Array.isArray(values)||values.length>12)throw new Error('点、棱标记数量无效。');result[key]=values.map(s=>label(s));}
    return [id,result];
  }));
}
export function parseDiceOptions(v:unknown):DiceOption[]|undefined {
  if(v===undefined)return undefined;
  if(!Array.isArray(v)||v.length>8)throw new Error('骰子选项数量无效。');
  return v.map(item=>{if(!object(item)||![item.top,item.front,item.right].every(safeGeometryId))throw new Error('骰子选项须引用存在的面编号。');return {label:label(item.label,12),top:item.top as string,front:item.front as string,right:item.right as string};});
}
export function parsePolyhedronData(v:unknown):PolyhedronData {
  if(!object(v)||!Array.isArray(v.vertices)||v.vertices.length<4||v.vertices.length>40||!Array.isArray(v.faces)||v.faces.length<4||v.faces.length>24)throw new Error('多面体需要 4–40 个顶点、4–24 个面。');
  const vertices=v.vertices.map((p):[number,number,number]=>{
    if(!Array.isArray(p)||p.length!==3||!p.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=100))throw new Error('多面体顶点坐标无效。');return [...p] as [number,number,number];
  });
  const ids=new Set<string>();
  const faces=v.faces.map((f):PolyhedronFace=>{
    if(!object(f)||!safeGeometryId(f.id)||ids.has(f.id)||!Array.isArray(f.vertices)||f.vertices.length<3||f.vertices.length>12)throw new Error('多面体面编号或顶点数无效。');ids.add(f.id);
    if(!f.vertices.every(i=>typeof i==='number'&&Number.isInteger(i)&&i>=0&&i<vertices.length)||new Set(f.vertices).size!==f.vertices.length)throw new Error('面引用了不存在或重复的顶点。');
    const face:PolyhedronFace={id:f.id,label:label(f.label??''),vertices:[...f.vertices] as number[]};
    if(f.points!==undefined){if(!Array.isArray(f.points)||f.points.length!==face.vertices.length)throw new Error('展开图顶点必须与立体顶点逐一对应。');face.points=f.points.map((p):[number,number]=>{if(!Array.isArray(p)||p.length!==2||!p.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=200))throw new Error('展开图坐标无效。');return [...p] as [number,number];});}
    for(const key of ['edgeLabels','solidEdgeLabels'] as const)if(f[key]!==undefined){if(!Array.isArray(f[key])||f[key].length!==face.vertices.length)throw new Error('棱标记必须与面边数一致。');face[key]=f[key].map(s=>label(s));}
    return face;
  });
  if(faces.some(f=>f.points)&&!faces.every(f=>f.points))throw new Error('原题展开图需要给出所有面的平面坐标。');
  if(v.surfaceMode!==undefined&&v.surfaceMode!=='paper')throw new Error('纸面模型类型无效。');
  if(v.surfaceMode==='paper'&&!faces.every(f=>f.points))throw new Error('凹折或开口纸面必须给出完整原题展开图。');
  if(v.allowOpen!==undefined&&(typeof v.allowOpen!=='boolean'||v.surfaceMode!=='paper'))throw new Error('开口只能用于明确给出的纸面模型。');
  let vertexLabels:string[]|undefined;
  if(v.vertexLabels!==undefined){if(!Array.isArray(v.vertexLabels)||v.vertexLabels.length!==vertices.length)throw new Error('顶点标记数量不符。');vertexLabels=v.vertexLabels.map(s=>label(s));}
  if(v.variant!==undefined&&(!Number.isInteger(v.variant)||Number(v.variant)<0||Number(v.variant)>1))throw new Error('展开方案无效。');
  return {vertices,faces,...(vertexLabels?{vertexLabels}:{}),...(v.variant!==undefined?{variant:Number(v.variant)}:{}),...(v.surfaceMode==='paper'?{surfaceMode:'paper' as const,allowOpen:v.allowOpen===true}:{})};
}
