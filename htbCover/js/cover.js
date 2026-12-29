// Punto de entrada del dibujo: prepara el canvas y elige el diseño.
import { drawCards } from './design-cards.js';
import { drawClassic } from './design-classic.js';
import { HEIGHT, WIDTH } from './drawing.js';

export { HEIGHT, WIDTH };
export const DEFAULT_FOOTER = 'app.hackthebox.com';

/** `scale` y `dateFormat` son los valores por defecto de cada versión del script original. */
export const DESIGNS = {
  cards: { draw: drawCards, scale: 2, dateFormat: 'es' },
  classic: { draw: drawClassic, scale: 1, dateFormat: 'en' },
};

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

  const design = DESIGNS[machine.design] || DESIGNS.cards;
  design.draw(ctx, {
    ...machine,
    name: machine.name.trim() || 'Unknown',
    os: machine.os.trim() || 'Unknown',
    difficulty: machine.difficulty || 'Unknown',
    maker: (machine.maker || '').trim(),
    dateFormat: machine.dateFormat === 'auto' ? design.dateFormat : machine.dateFormat,
  }, { avatar, icons, scale });
}
