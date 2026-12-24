import type {PhotoPlan} from './photo-geometry';
import {cornerCutExample} from './polyhedron-problem';
export const PHOTO_DEMO:PhotoPlan={version:1,title:'演示：自定义数字骰子',source:'net',target:'cube',sides:4,base:2,height:2,width:2,topBase:1,dimensionsSource:'relative',confidence:'high',notes:['这是内置演示，不是对照片的识别结果。','仅验证面的位置；数字和图案的朝向另行核对。'],parts:[],faces:[[1,0],[0,1],[1,1],[2,1],[3,1],[1,2]].map(([x,y],i)=>({id:`face-${i}`,label:['5','12','3','8','2','6'][i],role:'side',points:[[x*2,y*2],[x*2+2,y*2],[x*2+2,y*2+2],[x*2,y*2+2]]})),options:[
  {label:'A',top:'face-0',front:'face-2',right:'face-3'},
  {label:'B',top:'face-0',front:'face-5',right:'face-3'},
  {label:'C',top:'face-0',front:'face-3',right:'face-2'},
  {label:'D',top:'face-0',front:'face-1',right:'face-3'},
]};
export const CUT_CORNER_DEMO:PhotoPlan={...PHOTO_DEMO,title:'演示：长方体切掉一个角',target:'polyhedron',source:'solid',faces:[],options:undefined,polyhedron:cornerCutExample(),notes:['这是内置演示，不是对照片的识别结果。','三条棱各截去 1 个单位，新增三角形切面 PQR。']};
