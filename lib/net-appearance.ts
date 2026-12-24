// Face identity is instructional: never reuse a color within a standard solid.
// The first six deliberately span blue, amber, purple, teal, rose and lime.
export const NET_FACE_COLORS = [
  '#3b82f6', '#f59e0b', '#a855f7', '#14b8a6', '#f43f5e', '#a3c635',
  '#3730a3', '#a16207', '#38bdf8', '#f472b6', '#15803d', '#fdba74',
  '#64748b', '#c4b5fd',
] as const;
export const NET_EDGE_COLOR = '#243247';
export const NET_WARNING_COLOR = '#9f1239';

export function nextNetFaceColor(used: Iterable<string>): string {
  const occupied = new Set(Array.from(used, color => color.toLowerCase()));
  const available = NET_FACE_COLORS.find(color => !occupied.has(color));
  if (available) return available;
  // Free experiments may contain more than the 14 faces in supported solids.
  for (let i = 0; ; i++) {
    const hue = (i * 137.508) % 360 / 60;
    const lightness = .44 + .09 * (i % 3), chroma = (1 - Math.abs(2 * lightness - 1)) * .65;
    const x = chroma * (1 - Math.abs(hue % 2 - 1)), m = lightness - chroma / 2;
    const rgb = hue < 1 ? [chroma,x,0] : hue < 2 ? [x,chroma,0] : hue < 3 ? [0,chroma,x] : hue < 4 ? [0,x,chroma] : hue < 5 ? [x,0,chroma] : [chroma,0,x];
    const color = '#' + rgb.map(c => Math.round((c+m)*255).toString(16).padStart(2,'0')).join('');
    if (!occupied.has(color)) return color;
  }
}

const OLD_NET_COLORS = new Set(['#7296e8','#ef8c79','#f0bd58','#71b89a','#9a89df','#5fa8bd','#9ebcf9']);

/** Upgrade old default colors and collisions without changing geometry or custom unique colors. */
export function clearNetFaceColors<T extends {color:string}>(faces:T[]):T[] {
  const reserved = new Set(faces.filter(face => !OLD_NET_COLORS.has(face.color.toLowerCase())).map(face => face.color.toLowerCase()));
  const used = new Set<string>();
  return faces.map(face => {
    const original = face.color.toLowerCase();
    const color = OLD_NET_COLORS.has(original) || used.has(original)
      ? nextNetFaceColor(new Set([...reserved,...used])) : face.color;
    used.add(color.toLowerCase());
    return color === face.color ? face : {...face,color};
  });
}

export function netFaceDescription(index:number, label?:string) {
  // Spoken/accessibility label only; no numbers are drawn over the faces.
  return `第 ${index+1} 个${label?.includes('底') ? '底面' : label?.includes('曲') ? '曲面' : '面片'}`;
}
