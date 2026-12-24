import {FACE_COLORS,initialDocument,isCurvedNet,layoutForTarget,netTargetFaceSides,netTargetLabel,tilePoints,validateImportedDocument,type NetState,type NetTarget,type NetTile,type PieceInstance,type Vec2,type WorkspaceDocument} from './geometry';
import {buildPolyhedronFold,openBoundaryCount} from './net-folding';
import {cubeFoldPoses} from './cube-folding';
import {faceSnap,solidOverlap} from './solid-geometry';
import {parsePolyhedronData,parseDiceOptions,safeGeometryId,type PolyhedronData,type FaceAnnotations,type DiceOption} from './polyhedron-data';
import {polyhedronSurface} from './polyhedron-problem';

export const PHOTO_TARGETS=['cube','cuboid','prism','pyramid','pyramidFrustum','cylinder','cone','frustum'] as const;
export interface PhotoDimensions {sides:number;base:number;height:number;width:number;topBase:number;}
export interface PhotoFace {id:string;label:string;role:'base'|'top'|'side';points:Vec2[];vertexLabels?:string[];edgeLabels?:string[];}
export interface PhotoPart extends PhotoDimensions {target:NetTarget;parent:number;parentFace:string;ownFace:string;}
export interface PhotoPlan extends PhotoDimensions {
  version:1;title:string;source:'net'|'solid'|'unclear';target:NetTarget|'combination'|'polyhedron';
  dimensionsSource:'marked'|'relative';confidence:'high'|'medium'|'low';notes:string[];
  faces:PhotoFace[];parts:PhotoPart[];
  polyhedron?:PolyhedronData; options?:DiceOption[];
}
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,name:string,max=160)=>{if(typeof v!=='string'||v.length>max)throw new Error(`${name}无效。`);return v.trim();};
const number=(v:unknown,name:string,min=.1,max=30)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error(`${name}应在 ${min}–${max} 之间。`);return v;};
function dimensions(v:Record<string,unknown>):PhotoDimensions {
  const sides=number(v.sides,'底面边数',3,12);if(!Number.isInteger(sides))throw new Error('底面边数必须为整数。');
  return {sides,base:number(v.base,'底边或半径'),height:number(v.height,'高'),width:number(v.width,'宽'),topBase:number(v.topBase,'上底边或半径')};
}
export function parsePhotoPlan(input:unknown):PhotoPlan {
  if(!record(input)||input.version!==1)throw new Error('请导入版本为 1 的几何识别结果。');
  if(!['net','solid','unclear'].includes(String(input.source)))throw new Error('题图类型无效。');
  if(![...PHOTO_TARGETS,'combination','polyhedron'].includes(input.target as never))throw new Error('暂不支持这个立体类型。');
  if(!['marked','relative'].includes(String(input.dimensionsSource))||!['high','medium','low'].includes(String(input.confidence)))throw new Error('识别说明不完整。');
  if(!Array.isArray(input.notes)||input.notes.length>12||!Array.isArray(input.faces)||input.faces.length>24||!Array.isArray(input.parts)||input.parts.length>3)throw new Error('识别结果过大。');
  const ids=new Set<string>();
  const faces=input.faces.map((f):PhotoFace=>{
    if(!record(f)||!['base','top','side'].includes(String(f.role))||!Array.isArray(f.points)||f.points.length<3||f.points.length>12)throw new Error('面片数据无效。');
    const id=text(f.id,'面编号',40);if(!safeGeometryId(id)||ids.has(id))throw new Error('面编号必须唯一。');ids.add(id);
    const annotations:Pick<PhotoFace,'vertexLabels'|'edgeLabels'>={};
    for(const key of ['vertexLabels','edgeLabels'] as const)if(f[key]!==undefined){if(!Array.isArray(f[key])||f[key].length!==f.points.length)throw new Error('原题标记须与面顶点顺序一一对应。');annotations[key]=f[key].map(s=>text(s,'原题标记',24));}
    return {id,label:text(f.label,'面标记',24),role:f.role as PhotoFace['role'],...annotations,points:f.points.map(p=>{if(!Array.isArray(p)||p.length!==2)throw new Error('顶点坐标无效。');return [number(p[0],'顶点横坐标',-200,200),number(p[1],'顶点纵坐标',-200,200)];})};
  });
  const parts=input.parts.map((p,index):PhotoPart=>{
    if(!record(p)||!PHOTO_TARGETS.includes(p.target as NetTarget))throw new Error('组合部件类型无效。');
    const parent=number(p.parent,'连接部件编号',-1,2);if(!Number.isInteger(parent)||(index===0?parent!==-1:parent<0||parent>=index))throw new Error('每个部件应连接到前面的部件。');
    return {...dimensions(p),target:p.target as NetTarget,parent,parentFace:text(p.parentFace,'连接面',30),ownFace:text(p.ownFace,'连接面',30)};
  });
  return {...dimensions(input),version:1,title:text(input.title,'题目名称',80),source:input.source as PhotoPlan['source'],target:input.target as PhotoPlan['target'],dimensionsSource:input.dimensionsSource as PhotoPlan['dimensionsSource'],confidence:input.confidence as PhotoPlan['confidence'],notes:input.notes.map(n=>text(n,'识别备注',240)),faces,parts,...(input.target==='polyhedron'?{polyhedron:parsePolyhedronData(input.polyhedron)}:{}),...(input.options!==undefined?{options:parseDiceOptions(input.options)}:{})};
}
export function parsePhotoText(value:string){
  if(value.length>100000)throw new Error('识别结果超过大小限制。');
  const cleaned=value.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  try{return parsePhotoPlan(JSON.parse(cleaned));}catch(error){if(error instanceof SyntaxError)throw new Error('请粘贴完整的 JSON 识别结果。');throw error;}
}
/** Share only structured geometry; never put the photograph or credentials in a URL. */
export function photoPlanLink(origin:string,plan:PhotoPlan){
  const json=JSON.stringify(parsePhotoPlan(plan)),encoded=encodeURIComponent(json);
  if(encoded.length>30000)throw new Error('识别结果太大，请使用 JSON 导入。');
  return `${new URL(origin).origin}/#geometry=${encoded}`;
}
export function photoPlanFromHash(hash:string){
  if(!hash.startsWith('#geometry='))return null;
  if(hash.length>30010)throw new Error('题图链接过长，请改用识别结果导入。');
  try{return parsePhotoText(decodeURIComponent(hash.slice(10)));}catch(error){if(error instanceof URIError)throw new Error('题图链接不完整，请重新复制。');throw error;}
}

function signature(points:Vec2[],scale=1){return points.flatMap((a,i)=>points.slice(i+1).map(b=>Math.hypot(a[0]-b[0],a[1]-b[1])/scale)).sort((a,b)=>a-b);}
function scaleFor(target:NetTarget,base:number){return target==='cube'||target==='cuboid'?36:target==='prism'?54/base:target==='pyramid'?64/base:40;}
/** Compare the complete face inventory, not just the polygon count. */
function validateFaceShapes(plan:PhotoPlan){
  if(plan.target==='combination'||plan.target==='polyhedron'||isCurvedNet(plan.target))throw new Error('此图需要使用曲面或多面体展开方式。');
  const expected=layoutForTarget(plan.target,plan.sides,plan.base,plan.height,0,0,plan).faces;
  if(plan.faces.length!==netTargetFaceSides(plan.target,plan.sides).length)throw new Error('识别到的面片数量与立体不一致，请重新裁剪或核对。');
  const remaining=[...expected];
  for(const face of plan.faces){
    const actual=signature(face.points);
    const index=remaining.findIndex(ref=>{
      if(!ref.points||ref.points.length!==face.points.length)return false;
      if(!['cube','cuboid'].includes(plan.target)){
        const role=ref.id==='base-top'?'top':ref.id.startsWith('base')?'base':'side';
        if(role!==face.role)return false;
      }
      const values=signature(ref.points,scaleFor(plan.target as NetTarget,plan.base));
      return actual.every((v,i)=>Math.abs(v-values[i])<Math.max(.004,values[i]*.003));
    });
    if(index<0)throw new Error('面片形状或尺寸与目标立体不符，请核对长度；不会自动换成另一张展开图。');
    remaining.splice(index,1);
  }
}
export function photoNetCheck(net:NetState){
  if(isCurvedNet(net.target))return {valid:true,message:'使用常见曲面展开示意。'};
  const panels=buildPolyhedronFold(net.target,net.sides,net.base,net.height,0,0,net.tiles,{...net,paperUnit:net.photo?.paperUnit});
  const components=panels.filter(p=>p.parent<0).length;
  if(components!==1)return {valid:false,message:'面片没有完整相连，请核对原图中相接的边。'};
  if(cubeFoldPoses(panels,0).collisions.length)return {valid:false,message:'识别的平面面片存在重叠，请重新核对。'};
  const final=cubeFoldPoses(panels,1);
  if(openBoundaryCount(panels)||final.collisions.length||final.openJoins.length)return {valid:false,message:'按这张图试折不能完全闭合；可以慢放观察缺口或重叠。'};
  if([.2,.4,.6,.8].some(t=>cubeFoldPoses(panels,t).collisions.length))return {valid:false,message:'同时折叠时面片会相交；请核对原图，当前过程只供观察。'};
  return {valid:true,message:'面片连接与折叠闭合检查通过。'};
}

export function preparePhotoPlan(plan:PhotoPlan,current:WorkspaceDocument,prefix='photo'){
  if(plan.source==='unclear')throw new Error(plan.notes[0]||'这张照片还不能确定立体，请只框选一个图形后重试。');
  const warnings=[...plan.notes];
  if(plan.dimensionsSource==='relative')warnings.unshift('原图缺少完整尺寸，使用相对比例；不是题目的精确长度。');
  if(plan.confidence!=='high')warnings.unshift('识别存在不确定处，请先对照照片核对。');
  if(plan.target==='polyhedron'){
    if(!plan.polyhedron)throw new Error('缺少多面体的面和顶点数据。');
    const {data}=polyhedronSurface(plan.polyhedron),exact=Boolean(data.faces[0].points);
    if(plan.source==='net'&&!exact)throw new Error('原题展开图必须提供每个面的平面坐标，不能替换成常见展开。');
    const net:NetState={...initialDocument().net,polyhedron:data,foldProgress:exact?0:1,photo:{title:plan.title,mode:exact?'exact':'representative',notes:warnings,labels:Object.fromEntries(data.faces.map(f=>[f.id,f.label]))}};
    return {document:validateImportedDocument({...current,activeTool:'nets',netSource:null,net}),warnings,summary:`${data.faces.length} 面多面体`,foldable:null as boolean|null};
  }
  if(plan.target==='combination'){
    if(plan.source==='net')throw new Error('复杂组合展开图暂不能自动还原，请提供它对应的立体图。');
    if(plan.parts.length<2)throw new Error('组合需要 2–3 个部件。');
    if(current.pieces.length+plan.parts.length>100)throw new Error('模型数量已达上限，请先保存并整理工作区。');
    const pieces:PieceInstance[]=[],connections=[...current.connections];
    const offset=current.pieces.length?Math.max(...current.pieces.map(p=>p.position[0]+Math.hypot(p.base,p.width??p.base,p.height)))+12:0;
    plan.parts.forEach((part,i)=>{
      const kind=part.target==='cube'?'cuboid':part.target;
      let piece:PieceInstance={id:`${prefix}-${i}`,kind,sides:part.sides,base:part.base,height:part.target==='cube'?part.base:part.height,width:part.target==='cube'?part.base:part.width,topBase:part.topBase,position:[offset,part.height/2,0],quaternion:[0,0,0,1],color:FACE_COLORS[i%FACE_COLORS.length]};
      if(i){const parent=pieces[part.parent],pose=faceSnap(piece,part.ownFace,parent,part.parentFace);if(!pose)throw new Error('识别到的拼接面尺寸不匹配，需重新核对组合。');piece={...piece,...pose};connections.push({id:`${prefix}-join-${i}`,aId:parent.id,bId:piece.id,aFace:part.parentFace,bFace:part.ownFace});}
      if([...current.pieces,...pieces].some(other=>solidOverlap(piece,other)))throw new Error('识别出的组合发生穿模，请重新核对连接。');
      pieces.push(piece);
    });
    const curved=pieces.some(p=>isCurvedNet(p.kind));
    if(curved&&pieces.some(p=>!isCurvedNet(p.kind)))throw new Error('曲面与多面体混合的组合，暂不支持自动展开。');
    const document=validateImportedDocument({...current,activeTool:'nets',netSource:'solids',selectedPiece:pieces[0].id,pieces:[...current.pieces,...pieces],connections});
    warnings.push(curved?'曲面组合沿圆周接缝分片展开。':'由立体图生成一种代表性展开方案。');
    return {document,warnings,summary:`${pieces.length} 个立体的组合`,foldable:null as boolean|null};
  }
  const exact=plan.source==='net'&&!isCurvedNet(plan.target);
  const labels:Record<string,string>={},annotations:Record<string,FaceAnnotations>={},idMap:Record<string,string>={};let tiles:NetTile[]=[],paperUnit:number|undefined;
  if(exact){
    validateFaceShapes(plan);
    const xs=plan.faces.flatMap(f=>f.points.map(p=>p[0])),ys=plan.faces.flatMap(f=>f.points.map(p=>p[1]));
    const minX=Math.min(...xs),minY=Math.min(...ys),scale=Math.min(680/Math.max(.01,Math.max(...xs)-minX),440/Math.max(.01,Math.max(...ys)-minY));
    paperUnit=1/scale;
    let sideIndex=0;
    tiles=plan.faces.map((f,i)=>{
      const id=plan.target==='pyramidFrustum'?(f.role==='base'?'base-bottom':f.role==='top'?'base-top':`side-${sideIndex++}`):f.id;
      if(f.label)labels[id]=f.label;
      idMap[f.id]=id;
      if(f.vertexLabels||f.edgeLabels)annotations[id]={...(f.vertexLabels?{vertices:f.vertexLabels}:{}),...(f.edgeLabels?{edges:f.edgeLabels}:{})};
      const points=f.points.map(([x,y]):Vec2=>[(x-minX)*scale+60,(y-minY)*scale+80]);
      const x=points.reduce((s,p)=>s+p[0],0)/points.length,y=points.reduce((s,p)=>s+p[1],0)/points.length;
      return {id,sides:points.length,side:Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1]),x,y,rotation:0,localPoints:points.map(p=>[p[0]-x,p[1]-y]),color:FACE_COLORS[i%FACE_COLORS.length],role:f.role==='side'?'side':'base'};
    });
  }else warnings.push(plan.source==='net'?'曲面图使用同尺寸的常见展开示意，剪口和底面位置可能与照片不同。':'原图是立体图，演示一种常见展开方式。');
  if(plan.options?.length&&(!exact||plan.target!=='cube'))throw new Error('骰子选项验证需要原题的六面正方体展开图。');
  if(plan.options?.some(option=>[option.top,option.front,option.right].some(id=>!idMap[id])))throw new Error('选项引用了不存在的面。');
  const options=plan.options?.map(o=>({...o,top:idMap[o.top],front:idMap[o.front],right:idMap[o.right]}));
  const net:NetState={...initialDocument().net,target:plan.target,sides:plan.sides,base:plan.base,height:plan.height,width:plan.width,topBase:plan.topBase,freeBuild:exact,tiles,foldProgress:exact?0:1,cubeNetIndex:0,cubeNetRotation:0,layoutVariant:0,photo:{title:plan.title,mode:exact?'exact':'representative',notes:warnings,labels,...(paperUnit?{paperUnit}:{}),...(Object.keys(annotations).length?{annotations}:{}),...(options?{options}:{})}};
  const document=validateImportedDocument({...current,activeTool:'nets',netSource:null,net});
  const check=exact?photoNetCheck(document.net):null;
  if(check&&!check.valid)warnings.push(check.message);
  document.net.photo!.notes=[...warnings];
  return {document,warnings,summary:netTargetLabel(plan.target,plan.sides),foldable:check?.valid??true};
}

/** Instructions travel with the picture in the user's existing ChatGPT conversation. */
export const PHOTO_CHAT_PROMPT=`请读我附上的立体几何题，生成“大可图形空间系统”的模型数据。识别发生在此对话中，网站只作本地几何验证，不调用 AI 服务。先保留原题标记，不直接公布答案；不确定的隐面、切口、数字方向要问我确认。不要假定骰子对面数字和为7。
用户需要通过旋转、折叠建立空间直觉，不需要围绕题干讲解或直接给答案。只填写原题印有的面、棱、点标记，没有标记的地方留空，不自编字母或面名；原题的点、棱、面标记可分别显示或全部隐藏；上传题目不生成额外编号。按 docs/QUESTION_IMPORT.md 的格式返回可导入的 JSON 文件或 JSON 数据。不需要修改网站或访问任何服务器。
基础JSON格式：{"version":1,"title":"题目名称","source":"net","target":"cube","sides":4,"base":2,"height":2,"width":2,"topBase":1,"dimensionsSource":"relative","confidence":"high","notes":[],"faces":[],"parts":[]}。尺寸0.1–30，不适用项用默认值2；有完整尺寸时dimensionsSource为marked，否则relative并在notes列出假设。source为net/solid/unclear。target支持cube/cuboid/prism/pyramid/pyramidFrustum/cylinder/cone/frustum/combination/polyhedron。
标准多面体的展开图：faces每项为{id,label,role,points,vertexLabels?,edgeLabels?}。id用唯一英文字母数字短横线；label保留面上的数字/文字。role为base/top/side。points为按周界顺序的二维坐标数组，x向右、y向下，消除拍摄透视，与base等同单位，共享点坐标须完全相同。保留原图布局，不能替换模板。可选vertexLabels与points逐一对应，空白填空字符串；edgeLabels[i]标记points[i]到下一点的边。立体图和曲面图faces=[]，生成代表性展开，不保证与题图剪口相同。
骰子选项可选options:[{label:"A",top:"面id",front:"面id",right:"面id"},...]，指从上、正面（图中左侧可见面）、右面观察的三个面。仅在原题有完整正方体展开图时提供。若数字/图案朝向影响答案，写入notes，网站只判断面位置与镜像顺序，不能据此断言整个选项正确。
已有完整展开图的凹形或开口纸面也可用polyhedron：添加surfaceMode:"paper"，每面必须提供精确对应的points；确有未画出的面才用allowOpen:true并在notes说明，不擅自补面。edgeLabels保留平面数字，可选solidEdgeLabels保留立体字母，两组标记分开显示。只需生成模型数据供使用者核对与导入，无需修改网站。
切角等凸多面体用target=polyhedron，新增polyhedron:{vertices:[[x,y,z],...],vertexLabels:[...],faces:[{id,label,vertices:[顶点下标按面周界顺序],points?:[[x,y],...],edgeLabels?:[...]}]}。支持4–40顶点、4–24个凸平面。每条棱必须属于两个面、外壳闭合，不能把凹形补成凸包。原题是展开图时，每面都须有与3D顶点顺序一一对应的points，且长度一致；只有立体图则省略points。无法唯一确定顶点对应时先问我，不捏造。
组合仅支持2–3个完整平面相接的标准部件。parts项为{target,sides,base,height,width,topBase,parent,parentFace,ownFace}，parent为前一部件下标，根为-1；面为top/bottom/side-0等。根的两面填空字符串。不要把挖空或部分贴合当整面连接。圆台base是下底半径、topBase是上底半径；棱台二者是底边。height是竖直高而非母线。球面不可无拉伸地展平，不能输出假的精确展开。`;
