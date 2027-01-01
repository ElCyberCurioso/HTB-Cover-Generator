// Diseño de tarjetas: port de generate_cover() de la versión actual de cover_generator.py.
import { HEIGHT, WIDTH, circle, drawCircleImage, drawIcon, glyph, initial, rgb } from './drawing.js';
import { formatDate, formatStars, osKey, starsValue } from './machine.js';

const BG_TOP = [10, 14, 22];
const BG_BOTTOM = [17, 25, 39];
const PANEL = rgb([17, 26, 40]);
const GREEN_RGB = [159, 239, 0];
const GREEN = rgb(GREEN_RGB);
const WHITE = rgb([240, 242, 245]);
const GREY = rgb([138, 148, 165]);
const GREY_DARK = rgb([95, 106, 124]);
const BORDER = rgb([38, 54, 76]);
const STAR = rgb([255, 196, 30]);
const STAR_EMPTY = rgb([48, 60, 78]);

const DIFFICULTY_COLORS = {
  Easy: [148, 212, 87],
  Medium: [255, 149, 0],
  Hard: [255, 65, 65],
  Insane: [225, 225, 215],
};
const UNKNOWN_COLOR = [150, 150, 150];

const LABELS = {
  es: { maker: 'Creada por ', os: 'SISTEMA OPERATIVO', release: 'LANZAMIENTO', points: 'PUNTOS', rating: 'VALORACIÓN', unknown: 'Desconocida' },
  en: { maker: 'Created by ', os: 'OPERATING SYSTEM', release: 'RELEASED', points: 'POINTS', rating: 'RATING', unknown: 'Unknown' },
};

// Panel, y centro de sus dos zonas bajo la cabecera.
const PX1 = 48;
const PY1 = 48;
const PX2 = WIDTH - 48;
const PY2 = HEIGHT - 48;
const CONTENT_TOP = PY1 + 62;
const CONTENT_H = PY2 - CONTENT_TOP;
const INFO_X = PX1 + 482;
const INFO_W = PX2 - 40 - INFO_X;

// ── Texto: anclado en la línea base, sin kerning y con espaciado opcional ──
function textWidth(ctx, text, weight, size, tracking = 0) {
  const chars = [...text];
  return chars.reduce((sum, ch) => sum + glyph(ctx, weight, ch).width * size, 0) + tracking * Math.max(0, chars.length - 1);
}

function drawText(ctx, text, x, base, weight, size, color, tracking = 0) {
  let at = x;
  const steps = [...text].map((ch) => {
    const from = at;
    at += glyph(ctx, weight, ch).width * size + tracking;
    return [ch, from];
  });
  ctx.font = `${weight} ${size}px Poppins`;
  ctx.fillStyle = color;
  for (const [ch, from] of steps) ctx.fillText(ch, from, base);
}

const capHeight = (ctx, weight, size) => glyph(ctx, weight, 'H').up * size;

/** Mayor tamaño, bajando de `step` en `step`, con el que el texto cabe en `max`. */
function fitSize(ctx, text, weight, size, max, min = 12, step = 1) {
  let s = size;
  while (s > min && textWidth(ctx, text, weight, s) > max) s -= step;
  return s;
}

// ── Fondo ──
/** Degradado radial con la curva que se indique, de `r = 0` (centro) a `r = end` (en radios). */
function radialFill(ctx, x, y, rx, ry, color, alphaAt, end = 1) {
  const STOPS = 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, end);
  for (let i = 0; i <= STOPS; i++) g.addColorStop(i / STOPS, rgb(color, (alphaAt((i / STOPS) * end) / 255).toFixed(4)));
  ctx.fillStyle = g;
  ctx.fillRect(-end, -end, end * 2, end * 2);
  ctx.restore();
}

const glow = (ctx, x, y, r, color, alpha, power) => radialFill(ctx, x, y, r, r, color, (d) => alpha * (1 - d) ** power);

function drawBackground(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  g.addColorStop(0, rgb(BG_TOP));
  g.addColorStop(1, rgb(BG_BOTTOM));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Puntos que se desvanecen hacia el centro.
  for (let y = 16; y < HEIGHT; y += 32) {
    for (let x = 16; x < WIDTH; x += 32) {
      const d = Math.hypot(x / (WIDTH / 2) - 1, y / (HEIGHT / 2) - 1);
      circle(ctx, x, y, 1.125, rgb(GREEN_RGB, (20 / 255) * (1 - (200 / 255) * Math.max(0, 1 - d))));
    }
  }
  glow(ctx, WIDTH * 0.92, -40, 520, GREEN_RGB, 26, 2);
  // Viñeta
  radialFill(ctx, WIDTH / 2, HEIGHT / 2, WIDTH / 2, HEIGHT / 2, [0, 0, 0],
    (d) => 110 * Math.min(1, Math.max(0, (d - 0.6) / 0.8)) ** 1.6, Math.SQRT2);
}

function drawPanel(ctx, scale, footer) {
  ctx.save();
  // La sombra del canvas ignora la escala, y su desenfoque es el doble de la sigma de Pillow.
  ctx.shadowColor = `rgba(0,0,0,${190 / 255})`;
  ctx.shadowBlur = 26 * 2 * scale;
  ctx.shadowOffsetY = 14 * scale;
  ctx.beginPath();
  ctx.roundRect(PX1, PY1, PX2 - PX1, PY2 - PY1, 22);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.restore();
  strokeInside(ctx, PX1, PY1, PX2 - PX1, PY2 - PY1, 22, 1, BORDER);

  drawText(ctx, 'HACK THE BOX', PX1 + 32, PY1 + 40, 700, 15, GREEN, 3);
  drawText(ctx, footer, PX2 - 32 - textWidth(ctx, footer, 400, 14), PY1 + 40, 400, 14, GREY_DARK);
  ctx.fillStyle = BORDER;
  ctx.fillRect(PX1 + 1, CONTENT_TOP - 0.5, PX2 - PX1 - 2, 1);
}

function strokeInside(ctx, x, y, w, h, r, width, color) {
  ctx.beginPath();
  ctx.roundRect(x + width / 2, y + width / 2, w - width, h - width, r - width / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

// ── Izquierda: avatar y dificultad ──
function drawLeft(ctx, m, avatar) {
  const color = DIFFICULTY_COLORS[m.difficulty] || UNKNOWN_COLOR;
  const cx = PX1 + 250;
  const outer = 254;
  const badgeH = 42;
  const top = CONTENT_TOP + (CONTENT_H - (outer + 26 + badgeH)) / 2;
  const cy = top + outer / 2;

  glow(ctx, cx, cy, 250, color, 85, 1.8);
  circle(ctx, cx, cy, 127, GREEN);
  circle(ctx, cx, cy, 123, rgb([9, 14, 22]));
  if (avatar) {
    drawCircleImage(ctx, avatar, cx, cy, 116);
  } else {
    circle(ctx, cx, cy, 116, rgb([22, 42, 68]));
    const letter = initial(m.name);
    // Centrado por la caja de la fuente (ascendente 1.05, descendente 0.35), como el ancla «mm».
    drawText(ctx, letter, cx - textWidth(ctx, letter, 700, 96) / 2, cy + 0.35 * 96, 700, 96, GREEN);
  }

  const text = m.difficulty.toUpperCase();
  const textW = textWidth(ctx, text, 700, 15, 2.5);
  const contentW = 18 + textW;
  const w = Math.max(150, contentW + 52);
  const x = cx - w / 2;
  const y = top + outer + 26;
  ctx.beginPath();
  ctx.roundRect(x, y, w, badgeH, badgeH / 2);
  ctx.fillStyle = rgb(color, 34 / 255);
  ctx.fill();
  strokeInside(ctx, x, y, w, badgeH, badgeH / 2, 1.5, rgb(color, 230 / 255));
  const start = cx - contentW / 2;
  const mid = y + badgeH / 2;
  circle(ctx, start + 4, mid, 4, rgb(color));
  drawText(ctx, text, start + 18, mid + capHeight(ctx, 700, 15) / 2, 700, 15, rgb(color), 2.5);
}

// ── Derecha: nombre y tarjetas ──
function drawStar(ctx, cx, cy, r, fraction) {
  const star = new Path2D();
  for (let j = 0; j < 10; j++) {
    const a = (Math.PI / 5) * j - Math.PI / 2;
    const d = j % 2 ? r * 0.48 : r;
    star.lineTo(cx + d * Math.cos(a), cy + d * Math.sin(a));
  }
  star.closePath();
  ctx.fillStyle = STAR_EMPTY;
  ctx.fill(star);
  if (fraction <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - r - 1, cy - r - 1, fraction < 1 ? 1 + 2 * r * fraction : 2 * r + 2, 2 * r + 2);
  ctx.clip();
  ctx.fillStyle = STAR;
  ctx.fill(star);
  ctx.restore();
}

function drawOsFallback(ctx, os, x, y) {
  ctx.beginPath();
  ctx.arc(x + 14, y + 14, 12.75, 0, Math.PI * 2);
  ctx.strokeStyle = rgb([150, 150, 160]);
  ctx.lineWidth = 2;
  ctx.stroke();
  const letter = initial(os);
  drawText(ctx, letter, x + 14 - textWidth(ctx, letter, 700, 14) / 2, y + 14 + 0.35 * 14, 700, 14, rgb([150, 150, 160]));
}

function drawRight(ctx, m, icons, labels) {
  const TILE_H = 92;
  const TILE_GAP = 14;
  const TILE_W = (INFO_W - TILE_GAP) / 2;

  // El script se detiene en 34 px; aquí se sigue bajando para que un nombre muy largo no se salga.
  let nameSize = fitSize(ctx, m.name, 700, 74, INFO_W, 34, 2);
  nameSize = fitSize(ctx, m.name, 700, nameSize, INFO_W);
  const nameCap = capHeight(ctx, 700, nameSize);
  const block = nameCap + (m.maker ? 40 : 0) + 22 + 4 + 34 + TILE_H * 2 + TILE_GAP;
  let y = CONTENT_TOP + (CONTENT_H - block) / 2 + nameCap;
  drawText(ctx, m.name, INFO_X, y, 700, nameSize, WHITE);

  if (m.maker) {
    y += 40;
    const size = fitSize(ctx, labels.maker + m.maker, 500, 18, INFO_W);
    drawText(ctx, labels.maker, INFO_X, y, 400, size, GREY);
    drawText(ctx, m.maker, INFO_X + textWidth(ctx, labels.maker, 400, size), y, 500, size, WHITE);
  }

  y += 22;
  ctx.beginPath();
  ctx.roundRect(INFO_X, y, 72, 4, 2);
  ctx.fillStyle = GREEN;
  ctx.fill();
  y += 4 + 34;

  /** Dibuja la tarjeta y devuelve dónde empieza su valor: [x, línea base]. */
  const tile = (col, row, label) => {
    const tx = INFO_X + col * (TILE_W + TILE_GAP);
    const ty = y + row * (TILE_H + TILE_GAP);
    ctx.beginPath();
    ctx.roundRect(tx, ty, TILE_W, TILE_H, 12);
    ctx.fillStyle = `rgba(255,255,255,${9 / 255})`;
    ctx.fill();
    strokeInside(ctx, tx, ty, TILE_W, TILE_H, 12, 1, `rgba(255,255,255,${20 / 255})`);
    drawText(ctx, label, tx + 20, ty + 32, 500, 12, GREY, 1.5);
    return [tx + 20, ty + 70];
  };
  const middle = capHeight(ctx, 700, 26) / 2;

  let [vx, base] = tile(0, 0, labels.os);
  const icon = icons[osKey(m.os)];
  if (icon) drawIcon(ctx, icon, vx, base - middle - 14, 28);
  else drawOsFallback(ctx, m.os, vx, base - middle - 14);
  drawText(ctx, m.os, vx + 40, base, 700, fitSize(ctx, m.os, 700, 26, TILE_W - 80), WHITE);

  [vx, base] = tile(1, 0, labels.release);
  drawText(ctx, formatDate(m.release, m.dateFormat, labels.unknown), vx, base, 700, 26, WHITE);

  [vx, base] = tile(0, 1, labels.points);
  const points = m.points === '' ? '?' : m.points;
  drawText(ctx, points, vx, base, 700, 26, GREEN);
  drawText(ctx, 'pts', vx + textWidth(ctx, points, 700, 26) + 6, base, 500, 17, GREY);

  [vx, base] = tile(1, 1, labels.rating);
  const stars = starsValue(m.stars);
  for (let i = 0; i < 5; i++) drawStar(ctx, vx + 11 + i * 27, base - middle, 11, stars - i);
  drawText(ctx, formatStars(stars), vx + 5 * 27 + 8, base, 700, 26, STAR);
}

function drawAccentBars(ctx) {
  const g = ctx.createLinearGradient(0, 0, WIDTH, 0);
  for (let i = 0; i <= 64; i++) g.addColorStop(i / 64, rgb(GREEN_RGB, (Math.sin((Math.PI * i) / 64) ** 0.6).toFixed(4)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WIDTH, 4);
  ctx.fillRect(0, HEIGHT - 4, WIDTH, 4);
}

// ── Grano: evita bandas en los degradados oscuros ──
let grain = null;

/** Dos mosaicos de ruido normal (sigma 2): lo que se suma y lo que se resta. Siempre los mismos. */
function grainTiles() {
  if (grain) return grain;
  const SIZE = 512;
  let seed = 1;
  const random = () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tiles = [new ImageData(SIZE, SIZE), new ImageData(SIZE, SIZE)];
  for (let i = 0; i < SIZE * SIZE * 4; i += 4) {
    const n = Math.round(2 * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
    tiles[0].data.set([Math.max(0, n), Math.max(0, n), Math.max(0, n), 255], i);
    tiles[1].data.set([Math.max(0, -n), Math.max(0, -n), Math.max(0, -n), 255], i);
  }
  grain = tiles.map((data) => {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d').putImageData(data, 0, 0);
    return c;
  });
  return grain;
}

function drawGrain(ctx, scale) {
  const [plus, minus] = grainTiles();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const [tile, mode] of [[plus, 'lighter'], [minus, 'difference']]) {
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, WIDTH * scale, HEIGHT * scale);
  }
  ctx.restore();
}

export function drawCards(ctx, m, { avatar, icons, scale }) {
  drawBackground(ctx);
  drawPanel(ctx, scale, m.footer);
  drawLeft(ctx, m, avatar);
  drawRight(ctx, m, icons, LABELS[m.lang] || LABELS.es);
  drawAccentBars(ctx);
  drawGrain(ctx, scale);
}
