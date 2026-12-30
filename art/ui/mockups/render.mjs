// node render.mjs [node_modules] <out> [all|place,tower,...] [1920x1080,1280x720,...]
import fs from 'node:fs';
import path from 'node:path';
import {out, only, sizes, withPreview} from './preview.mjs';

// Compare the HUD on black and white to recover its opacity, including the central 60% measurement.
async function coverage(page) {
  await page.evaluate(() => document.getElementById('stage').style.visibility = 'hidden');
  async function shot(color) {
    await page.evaluate(c => document.documentElement.style.background = document.body.style.background = c, color);
    return (await page.screenshot()).toString('base64');
  }
  const black = await shot('#000'), white = await shot('#fff');
  return page.evaluate(async ([black, white]) => {
    document.getElementById('stage').style.visibility = '';
    document.documentElement.style.background = document.body.style.background = '#000';
    async function pixels(data) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    }
    const a = await pixels(black), b = await pixels(white);
    const {width: w, height: h} = a, k = (1 - Math.sqrt(.6)) / 2;
    let all = 0, middle = 0, total = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4 + 1;
      const inside = x >= w*k && x < w*(1-k) && y >= h*k && y < h*(1-k);
      if (inside) total++;
      if (1 - (b.data[i] - a.data[i]) / 255 > .06) {
        all++;
        if (inside) middle++;
      }
    }
    return {screen: +(100*all/w/h).toFixed(2), middle60: +(100*middle/total).toFixed(2)};
  }, [black, white]);
}

await withPreview(async open => {
  fs.mkdirSync(out, {recursive: true});
  for (const size of sizes.split(',')) {
    if (!/^[1-9][0-9]*x[1-9][0-9]*$/.test(size)) throw new Error(`Invalid size: ${size}`);
    const [width, height] = size.split('x').map(Number);
    const page = await open({width, height});
    const names = await page.evaluate(() => Object.keys(SHOTS));
    for (const name of only && only !== 'all' ? only.split(',') : names) {
      if (!names.includes(name)) throw new Error(`Unknown shot: ${name}. Choose from ${names.join(", ")}`);
      const info = await page.evaluate(n => window.shoot(n), name);
      const file = path.join(out, `${name}_${size}.png`);
      await page.screenshot({path: file});
      const area = await coverage(page);
      console.log(file, 'interface % of screen', area.screen, ' of the middle 60%', area.middle60, JSON.stringify(info));
    }
    await page.close();
  }
});
