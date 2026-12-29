// Piezas de dibujo que comparten los diseños de portada.

export const WIDTH = 1200;
export const HEIGHT = 675;

export const rgb = (c, alpha = 1) => `rgba(${c.join(',')},${alpha})`;
export const initial = (text) => ([...text][0] || '?').toUpperCase();

// Medidas por glifo a 1000 px: a tamaño real cada navegador las redondea a su manera.
const glyphCache = new Map();
export function glyph(ctx, weight, ch) {
  const key = weight + ch;
  if (!glyphCache.has(key)) {
    ctx.font = `${weight} 1000px Poppins`;
    const m = ctx.measureText(ch);
    glyphCache.set(key, { width: m.width / 1000, up: m.actualBoundingBoxAscent / 1000, down: m.actualBoundingBoxDescent / 1000 });
  }
  return glyphCache.get(key);
}

export function circle(ctx, cx, cy, r, color) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Dibuja el icono centrado en un cuadrado de lado `size`, sin deformarlo. */
export function drawIcon(ctx, icon, x, y, size) {
  const k = size / Math.max(icon.width, icon.height);
  const w = icon.width * k;
  const h = icon.height * k;
  ctx.drawImage(icon, x + (size - w) / 2, y + (size - h) / 2, w, h);
}

/** Dibuja la zona circular del avatar, recortado al centro. */
export function drawCircleImage(ctx, image, cx, cy, r) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  const side = Math.min(w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}
