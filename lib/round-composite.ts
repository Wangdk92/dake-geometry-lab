import {isCurvedNet,layoutForTarget,solidLabel,solidMetrics,documentToSvg,type PieceInstance,type NetLayout} from './geometry';
import {connectorsFor,solidFacesCoincide,solidOverlap} from './solid-geometry';

/** Cut circular seams, remove buried disks, then develop each remaining skin. */
export function roundCompositeSheets(pieces:PieceInstance[],variant=0){
  if(!pieces.length||pieces.some(p=>!isCurvedNet(p.kind)))throw new Error('请选择一组圆柱、圆锥或圆台。');
  const hidden=new Set<string>();
  for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++){
    const a=pieces[i],b=pieces[j];
    if(solidOverlap(a,b))throw new Error('组合有体积重叠，请先调整拼接。');
    for(const fa of connectorsFor(a))for(const fb of connectorsFor(b))if(solidFacesCoincide(a,fa.id,b,fb.id)){
      hidden.add(`${a.id}:${fa.id}`);hidden.add(`${b.id}:${fb.id}`);
    }
  }
  let area=0;
  const sheets=pieces.map((p,index)=>{
    const layout=layoutForTarget(p.kind,p.sides,p.base,p.height,0,0,{topBase:p.topBase,layoutVariant:variant});
    const excluded=Array.from(hidden).filter(id=>id.startsWith(`${p.id}:`)).map(id=>id.slice(p.id.length+1));
    const faces=layout.faces.filter(f=>!excluded.includes(f.id==='base'?'bottom':f.id)).map(f=>({...f,color:p.color}));
    const metrics=solidMetrics(p.kind,p.sides,p.base,p.height,p);
    area+=metrics.surfaceArea;
    for(const face of excluded)area-=Math.PI*Math.pow(face==='top'?(p.topBase??p.base):p.base,2);
    // Round layouts use a constant physical unit per kind, so all sheets share scale.
    const unit=p.kind==='cylinder'?24:25;
    return {piece:p,label:`${index+1}. ${solidLabel(p.kind,p.sides)}`,layout:{...layout,faces} as NetLayout,scale:30/unit,excluded};
  });
  return {sheets,removedFaces:hidden.size,faceCount:sheets.reduce((sum,s)=>sum+s.layout.faces.length,0),surfaceArea:area};
}
export function roundCompositeSvg(result:ReturnType<typeof roundCompositeSheets>){
  let y=30,width=0;
  const groups=result.sheets.map(s=>{
    const [x0,y0,w,h]=s.layout.viewBox,scale=s.scale;
    const svg=documentToSvg(s.label,s.layout.faces,s.layout.viewBox);
    const body=svg.slice(svg.indexOf('>')+1,svg.lastIndexOf('</svg>')).replace(/<title>.*?<\/title>/,'');
    const group=`<text x="20" y="${y}" font-size="16" font-family="sans-serif">${s.label}</text><g transform="translate(${20-x0*scale} ${y+20-y0*scale}) scale(${scale})">${body}</g>`;
    y+=h*scale+64;width=Math.max(width,w*scale+40);return group;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${y}" role="img"><title>组合外表面分片展开</title>${groups.join('')}</svg>`;
}
