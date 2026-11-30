import * as T from './three.js';
import {seededRandom} from './config.js';

export function createBrushCrossTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(931);

  ctx.fillStyle = '#fffcf3';
  ctx.beginPath();
  ctx.moveTo(106, 36);
  ctx.quadraticCurveTo(121, 22, 148, 33);
  ctx.bezierCurveTo(153, 58, 137, 104, 136, 138);
  ctx.bezierCurveTo(135, 173, 123, 205, 124, 226);
  ctx.quadraticCurveTo(111, 239, 92, 224);
  ctx.bezierCurveTo(94, 194, 111, 162, 111, 133);
  ctx.bezierCurveTo(114, 99, 107, 67, 106, 36);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(9, 145);
  ctx.bezierCurveTo(45, 125, 89, 124, 119, 122);
  ctx.bezierCurveTo(168, 118, 217, 112, 249, 116);
  ctx.bezierCurveTo(215, 127, 199, 135, 166, 139);
  ctx.bezierCurveTo(138, 144, 106, 149, 80, 148);
  ctx.bezierCurveTo(52, 148, 27, 145, 9, 145);
  ctx.closePath();
  ctx.fill();

  // Scrape thin gaps along the bristles and leave a few flecks beyond the tips.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  for (let i = 0; i < 72; i++) {
    const horizontal = i < 44;
    const x = horizontal ? 20 + random()*219 : 99 + random()*48;
    const y = horizontal ? 117 + random()*32 : 27 + random()*207;
    ctx.strokeStyle = `rgba(0,0,0,${.16 + random()*.62})`;
    ctx.lineWidth = .55 + random()*1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (horizontal ? 3 + random()*17 : -1 + random()*2),
      y + (horizontal ? -1 - random()*1.5 : 3 + random()*19));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 23; i++) {
    const [cx,cy] = [[30,142],[219,124],[121,38],[111,225]][i%4];
    ctx.globalAlpha = .18 + random()*.6;
    ctx.fillRect(cx + (random()-.5)*45, cy + (random()-.5)*30, 1 + random()*2.7, 1 + random()*2);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
