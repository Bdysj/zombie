// Shared, loopback-only host for both offline art tools. No application server needed.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const here = import.meta.dirname, art = path.resolve(here, '../..');
const args = process.argv.slice(2);
// Keep the optional external node_modules argument for isolated build directories.
const external = args[0] && (path.basename(args[0]) === 'node_modules' ||
  fs.existsSync(path.join(args[0], 'playwright-core/index.mjs')));
const modules = external ? path.resolve(args.shift()) : path.join(here, 'node_modules');
if (!args.length || !args[0]) throw new Error('Pass an output directory: [node_modules] <out> [shots] [sizes]');
export const [out, only = '', sizes = '1920x1080'] = args;

const models = {}, icons = {};
for (const team of ['plants', 'zombies']) {
  for (const name of fs.readdirSync(path.join(art, 'out', team))) {
    if (name.endsWith('.glb')) models[name.slice(0, -4)] = `/art/out/${team}/${name}`;
  }
}
const iconDir = path.join(art, 'ui/icons');
for (const name of fs.readdirSync(iconDir)) {
  if (name.endsWith('.svg')) icons[name.slice(0, -4)] = fs.readFileSync(path.join(iconDir, name), 'utf8');
}

const roots = {
  '/src/': path.join(here, 'src'),
  '/nm/three/': path.join(modules, 'three'),
  '/art/ui/fonts/': path.join(art, 'ui/fonts'),
  '/art/out/': path.join(art, 'out'),
};
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.ttf':'font/ttf', '.glb':'model/gltf-binary'};
function serve(req, res) {
  const url = req.url.split('?')[0];
  const prefix = Object.keys(roots).find(key => url.startsWith(key));
  if (!prefix || !/^[a-zA-Z0-9_./-]+$/.test(url) || url.includes('..')) return res.writeHead(404).end();
  const file = path.join(roots[prefix], url.slice(prefix.length));
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream'}).end(data);
  });
}

export async function withPreview(run) {
  const {chromium} = await import(pathToFileURL(path.join(modules, 'playwright-core/index.mjs')));
  const executablePath = process.env.MOCKUPS_BROWSER_PATH;
  const browser = await chromium.launch({
    ...(executablePath ? {executablePath} : {channel: 'msedge'}),
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const server = http.createServer(serve);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    async function open(viewport) {
      const page = await browser.newPage({viewport});
      page.on('pageerror', err => console.error(err));
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
      await page.addInitScript(data => Object.assign(window, data), {NEWS: models, ICONS: icons});
      await page.goto(`http://127.0.0.1:${server.address().port}/src/index.html`);
      await page.waitForFunction(() => window.SHOTS);
      return page;
    }
    await run(open, models, icons);
  } finally {
    server.close();
    await browser.close();
  }
}
