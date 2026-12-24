export interface CubePhotoRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

const PHOTO_EDGE = 1440;

export async function readCubePhoto(file: File): Promise<ImageData> {
  if (!file.size || file.size > 25 * 1024 * 1024) {
    throw new Error('请选择 25 MB 以内的照片或截图。');
  }

  const bitmap = typeof createImageBitmap === 'undefined'
    ? null
    : await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (bitmap) {
    try {
      return drawPhoto(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const photo = new Image();
    await new Promise<void>((resolve, reject) => {
      photo.onload = () => resolve();
      photo.onerror = () => reject(new Error('无法打开这张照片，请换用 JPG、PNG、WebP 或截图。'));
      photo.src = url;
    });
    return drawPhoto(photo, photo.naturalWidth, photo.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawPhoto(photo: CanvasImageSource, sourceWidth: number, sourceHeight: number): ImageData {
  const scale = Math.min(1, PHOTO_EDGE / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('浏览器暂时无法处理这张照片。');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
