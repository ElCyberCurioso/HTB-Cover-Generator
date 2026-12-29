// Port a canvas de generate_cover() de cover_generator.py. Mismas coordenadas y colores.
import { formatDate, formatStars, osKey, starsValue } from './machine.js';

export const WIDTH = 1200;
export const HEIGHT = 675;

const BG_TOP = [10, 14, 20];
const BG_BOTTOM = [15, 22, 35];
const GREEN = '#9fef00';
const WHITE = 'rgb(240,240,240)';
const GREY = 'rgb(130,140,155)';
const BORDER = 'rgb(30,50,70)';
const GOLD = 'rgb(255,200,0)';

export const DIFFICULTY_COLORS = {
  Easy: [0, 204, 68],
  Medium: [255, 130, 0],
  Hard: [210, 35, 35],
  Insane: [220, 220, 205],
};
export const UNKNOWN_COLOR = [150, 150, 150];

const LABELS = {
  es: { os: 'SISTEMA OPERATIVO', release: 'FECHA DE LANZAMIENTO', points: 'PUNTOS', rating: 'VALORACIÓN', unknown: 'Desconocida' },
  en: { os: 'OPERATING SYSTEM', release: 'RELEASE DATE', points: 'POINTS', rating: 'RATING', unknown: 'Unknown' },
};

export const DEFAULT_FOOTER = 'app.hackthebox.com';

const rgb = (c) => `rgb(${c.join(',')})`;

// Medidas por glifo a 1000 px: a tamaño real cada navegador las redondea a su manera.
const glyphCache = new Map();
function glyph(ctx, weight, ch) {
  const key = weight + ch;
  if (!glyphCache.has(key)) {
    ctx.font = `${weight} 1000px Poppins`;
    const m = ctx.measureText(ch);
    glyphCache.set(key, { width: m.width / 1000, up: m.actualBoundingBoxAscent / 1000, down: m.actualBoundingBoxDescent / 1000 });
  }
  return glyphCache.get(key);
}

/**
 * Texto colocado como en Pillow: por la línea de ascendente, sin kerning y con la caja ajustada a
 * la rejilla de píxeles. `grid` es el tamaño de esa rejilla (el badge se dibujaba a 4x: 0.25).
 */
class Text {
  constructor(ctx, text, weight, size, grid = 1) {
    this.ctx = ctx;
    this.font = `${weight} ${size}px Poppins`;
    this.ascent = Math.ceil((1.05 * size) / grid) * grid;
    this.glyphs = [];
    let x = 0;
    let up = 0;
    let down = 0;
    for (const ch of text) {
      const g = glyph(ctx, weight, ch);
      this.glyphs.push([ch, x]);
      x += g.width * size;
      up = Math.max(up, g.up * size);
      down = Math.max(down, g.down * size);
    }
    this.width = x;
    this.top = this.ascent - Math.ceil(up / grid - 0.25) * grid;
    this.bottom = this.ascent + Math.ceil(down / grid - 0.5) * grid;
  }

  draw(x, y, color) {
    this.ctx.font = this.font;
    this.ctx.fillStyle = color;
    for (const [ch, dx] of this.glyphs) this.ctx.fillText(ch, x + dx, y + this.ascent);
  }
}

function circle(ctx, cx, cy, r, color) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBackground(ctx) {
  for (let y = 0; y < HEIGHT; y++) {
    const t = y / HEIGHT;
    ctx.fillStyle = rgb(BG_TOP.map((c, i) => Math.floor(c + (BG_BOTTOM[i] - c) * t)));
    ctx.fillRect(0, y, WIDTH, 1);
  }
  ctx.fillStyle = 'rgba(159,239,0,0.0706)';
  for (let y = 0; y < HEIGHT; y += 40) {
    for (let x = 0; x < WIDTH; x += 40) {
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillRect(x, y - 1, 1, 1);
      ctx.fillRect(x, y + 1, 1, 1);
    }
  }
}

function drawPanel(ctx) {
  ctx.beginPath();
  ctx.roundRect(60, 60, 1081, 556, 16);
  ctx.fillStyle = 'rgba(15,25,40,0.7843)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(60.5, 60.5, 1080, 555, 15.5);
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();
  new Text(ctx, 'HACK THE BOX', 700, 18).draw(84, 78, GREEN);
  ctx.fillStyle = BORDER;
  ctx.fillRect(76, 105, 1049, 1);
}

function drawAvatar(ctx, image, name) {
  const cx = 280;
  const cy = 285;
  circle(ctx, cx, cy, 125, GREEN);
  circle(ctx, cx, cy, 122, 'rgb(10,18,30)');
  if (image) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 120, 0, Math.PI * 2);
    ctx.clip();
    // Recorte centrado: una imagen que no sea cuadrada no se deforma.
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    const side = Math.min(w, h);
    ctx.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, cx - 120, cy - 120, 240, 240);
    ctx.restore();
    return;
  }
  circle(ctx, cx, cy, 120, 'rgb(22,42,68)');
  const letter = new Text(ctx, ([...name][0] || '?').toUpperCase(), 700, 90);
  letter.draw(
    155 + Math.floor((250 - letter.width) / 2),
    160 + Math.floor((250 - (letter.bottom - letter.top)) / 2) - letter.top - 4,
    GREEN,
  );
}

function drawBadge(ctx, difficulty) {
  const color = DIFFICULTY_COLORS[difficulty] || UNKNOWN_COLOR;
  const fill = [
    Math.min(Math.floor(color[0] / 6), 35),
    Math.min(Math.floor(color[1] / 6), 45),
    Math.min(Math.floor(color[2] / 6) + 30, 60),
  ];
  ctx.beginPath();
  ctx.roundRect(180, 424, 200, 48, 24);
  ctx.fillStyle = rgb(color);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(182, 426, 196, 44, 22);
  ctx.fillStyle = rgb(fill);
  ctx.fill();
  const t = new Text(ctx, difficulty, 700, 22, 0.25);
  t.draw(180 + (200 - t.width) / 2, 424 + (48 - (t.bottom - t.top)) / 2 - t.top, rgb(color));
}

function drawOsFallback(ctx, os, x, y) {
  // El original dibuja 32 px y amplía a 36; aquí se dibuja directamente al tamaño final.
  const k = 36 / 32;
  ctx.beginPath();
  ctx.arc(x + 18, y + 18, 13 * k, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgb(150,150,160)';
  ctx.lineWidth = 2 * k;
  ctx.stroke();
  ctx.font = '700 18px Poppins';
  ctx.fillStyle = 'rgb(150,150,160)';
  ctx.textAlign = 'center';
  const letter = ([...os][0] || '?').toUpperCase();
  const m = ctx.measureText(letter);
  ctx.fillText(letter, x + 18, y + 18 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  ctx.textAlign = 'left';
}

function drawIcon(ctx, icon, x, y) {
  const k = 36 / Math.max(icon.width, icon.height);
  const w = icon.width * k;
  const h = icon.height * k;
  ctx.drawImage(icon, x + (36 - w) / 2, y + (36 - h) / 2, w, h);
}

function drawStar(ctx, cx, cy, color) {
  ctx.beginPath();
  for (let j = 0; j < 10; j++) {
    const a = (Math.PI / 5) * j - Math.PI / 2;
    const r = j % 2 ? 6 : 13;
    ctx.lineTo(cx + 0.5 + r * Math.cos(a), cy + 0.5 + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawInfo(ctx, m, icons, labels) {
  const x = 530;
  const maxWidth = 580;
  let name = new Text(ctx, m.name, 700, 72);
  if (name.width > maxWidth) {
    // El original se detiene en 30 px; con nombres muy largos el texto se salía del panel.
    let size = Math.max(30, Math.floor((72 * maxWidth) / name.width));
    name = new Text(ctx, m.name, 700, size);
    while (size <= 30 && size > 12 && name.width > maxWidth) name = new Text(ctx, m.name, 700, --size);
  }
  name.draw(x, 135, WHITE);
  const lineY = 135 + name.bottom + 8;
  ctx.fillStyle = GREEN;
  ctx.fillRect(x, lineY - 1, 121, 3);

  const rows = lineY + 45;
  const label = (text, y) => new Text(ctx, text, 400, 18).draw(x, y, GREY);

  label(labels.os, rows);
  const os = new Text(ctx, m.os, 700, 32);
  const osY = rows + 28;
  const iconY = Math.floor((osY + os.top + osY + os.bottom) / 2) - 18;
  const icon = icons[osKey(m.os)];
  if (icon) drawIcon(ctx, icon, x, iconY);
  else drawOsFallback(ctx, m.os, x, iconY);
  os.draw(x + 50, osY, WHITE);

  label(labels.release, rows + 85);
  new Text(ctx, formatDate(m.release, m.dateFormat, labels.unknown), 700, 32).draw(x, rows + 113, WHITE);

  label(labels.points, rows + 170);
  new Text(ctx, `${m.points === '' ? '?' : m.points} pts`, 700, 32).draw(x, rows + 198, GREEN);

  label(labels.rating, rows + 255);
  const stars = starsValue(m.stars);
  const starY = rows + 283;
  for (let i = 0; i < 5; i++) {
    const rest = stars - i;
    drawStar(ctx, x + i * 34 + 13, starY + 13, rest >= 1 ? GOLD : rest > 0 ? 'rgb(200,150,30)' : 'rgb(50,60,75)');
  }
  const value = new Text(ctx, formatStars(stars), 700, 26);
  value.draw(x + 180, starY + Math.floor((26 - (value.bottom - value.top)) / 2) - value.top, GOLD);
}

/** Dibuja la portada completa. `scale` multiplica la resolución de salida. */
export function drawCover(canvas, machine, { avatar = null, icons = {}, scale = 1 } = {}) {
  canvas.width = WIDTH * scale;
  canvas.height = HEIGHT * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fontKerning = 'none';
  ctx.textBaseline = 'alphabetic';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const m = {
    ...machine,
    name: machine.name.trim() || 'Unknown',
    os: machine.os.trim() || 'Unknown',
    difficulty: machine.difficulty || 'Unknown',
  };
  const labels = LABELS[m.lang] || LABELS.es;

  drawBackground(ctx);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, WIDTH, 9);
  drawPanel(ctx);
  drawAvatar(ctx, avatar, m.name);
  drawBadge(ctx, m.difficulty);
  drawInfo(ctx, m, icons, labels);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, HEIGHT - 9, WIDTH, 9);

  const footer = new Text(ctx, m.footer, 300, 18);
  // Un pie más largo que el original crece hacia la izquierda en lugar de salirse del panel.
  footer.draw(Math.min(890, 1124 - footer.width), 583, GREY);
}
