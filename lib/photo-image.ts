export interface PhotoImage {dataUrl:string;width:number;height:number;}
async function decode(src:string){const image=new Image();image.src=src;await image.decode();return image;}
function canvasFor(width:number,height:number){const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');if(!context)throw new Error('浏览器无法读取照片，请换一张截图。');context.fillStyle='#fff';context.fillRect(0,0,width,height);return {canvas,context};}
export async function readPhoto(file:File):Promise<PhotoImage>{
  if(file.size>25*1024*1024)throw new Error('照片超过 25 MB，请先裁剪或用截图上传。');
  if(!file.type.startsWith('image/'))throw new Error('请选择照片或截图。');
  const url=URL.createObjectURL(file);
  try{
    const image=await decode(url);if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>50000000)throw new Error('照片像素过大，请先裁剪。');
    const scale=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight)),width=Math.round(image.naturalWidth*scale),height=Math.round(image.naturalHeight*scale);
    const {canvas,context}=canvasFor(width,height);context.drawImage(image,0,0,width,height);
    return {dataUrl:canvas.toDataURL('image/jpeg',.9),width,height};
  }catch(error){if(error instanceof Error&&error.message.includes('照片'))throw error;throw new Error('这张照片格式暂时无法读取，请改用 JPG、PNG 或截图。');}
  finally{URL.revokeObjectURL(url);}
}
