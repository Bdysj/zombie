// node export.mjs [node_modules] <out> — 360px portraits and tintable white 128px icons.
import fs from 'node:fs';
import path from 'node:path';
import {out, withPreview} from './preview.mjs';

await withPreview(async (open, models, icons) => {
  const page = await open({width: 640, height: 360});
  const ids = Object.keys(models);
  if (!ids.length) throw new Error('No character models in art/out');
  for (const dir of ['portraits', 'icons']) {
    fs.mkdirSync(path.join(out, dir), {recursive: true});
    for (const id of dir === 'portraits' ? ids : Object.keys(icons)) {
      const url = await page.evaluate(async ({dir, id}) => {
        const portrait = dir === 'portraits', image = new Image();
        if (portrait) {
          const {Stage} = await import('./scene.js');
          window.PS ??= new Stage(320, 180, NEWS);
          image.src = await PS.portrait(id);
        } else {
          const svg = ICONS[id].replace('<svg ', '<svg width="512" height="512" ');
          image.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
        }
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = portrait ? 360 : 128;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        if (portrait) {
          ctx.drawImage(image, 0, 0, 360, 360);
        } else {
          ctx.drawImage(image, 4, 4, 120, 120);
          const pixels = ctx.getImageData(0, 0, 128, 128), d = pixels.data;
          for (let i = 0; i < d.length; i += 4) d[i] = d[i+1] = d[i+2] = 255;
          ctx.putImageData(pixels, 0, 0);
        }
        return canvas.toDataURL('image/png');
      }, {dir, id});
      fs.writeFileSync(path.join(out, dir, id + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  console.log(ids.length, 'portraits,', Object.keys(icons).length, 'icons');
});
