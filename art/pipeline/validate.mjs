// Khronos glTF validator + the rules of design/v2/CONTRACT.md.
// node art/pipeline/validate.mjs art/out/plants/pea.glb [more.glb]     exit code 1 when anything fails
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const validator = createRequire(import.meta.url)('./vendor/gltf-validator/index.js');
const CLIPS = ['idle', 'move|deploy', 'attack', 'hit', 'cast', 'ultimate', 'death', 'victory'], ATTACH = ['muzzle', 'hand', 'head', 'center', 'ground'];
let bad = 0;
for (const f of process.argv.slice(2)) {
  const bytes = new Uint8Array(fs.readFileSync(f)), rep = await validator.validateBytes(bytes, { uri: path.basename(f), maxIssues: 60 });
  const n = new DataView(bytes.buffer).getUint32(12, true), g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + n))), err = [], warn = [];
  const tris = (g.meshes ?? []).flatMap(m => m.primitives).reduce((s, p) => s + g.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  const clips = (g.animations ?? []).map(a => a.name), nodes = new Set(g.nodes.map(x => x.name));
  if ((g.skins ?? []).length !== 1) err.push('needs exactly one skin'); if ((g.skins?.[0]?.joints.length ?? 0) > 64) err.push('more than 64 joints');
  // star parts: starN from N on, starAtoB from A to B (CONTRACT.md 13)
  const perStar = [1, 2, 3, 4, 5].map(s => g.nodes.filter(x => x.mesh !== undefined).filter(x => { const m = /^star(\d)(?:to(\d))?(?:_.*)?$/.exec(x.name); return !m || (+m[1] <= s && s <= +(m[2] ?? 5)); }).flatMap(x => g.meshes[x.mesh].primitives).reduce((t, p) => t + g.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0));
  const starred = perStar.some(t => t !== perStar[0]);
  if (perStar[0] > 25000) err.push('more than 25k triangles'); else if (perStar[0] > 14000) warn.push('over 14k triangles at 1 star (large characters only)');
  if (starred) { perStar.forEach((t, i) => { if (i && t > Math.max(18000, perStar[0] > 14000 ? 27000 : 0)) err.push(`${i + 1} stars: ${t} triangles, limit 18000`); }); for (const k of [2, 3, 4, 5]) if (!g.nodes.some(x => x.name?.startsWith('star' + k))) err.push(`no part appears at ${k} stars`); }
  if ((g.materials ?? []).length > 3) err.push('more than 3 materials');
  for (const c of CLIPS) if (!c.split('|').some(x => clips.includes(x))) err.push('clip missing: ' + c);
  for (const a of ATTACH) if (!nodes.has(a)) err.push('attach node missing: ' + a);
  if (!nodes.has('aim')) warn.push('no aim joint (see README), the engine cannot turn this character towards a target'); else if ((g.animations ?? []).some(a => a.channels.some(c => g.nodes[c.target.node].name === 'aim'))) err.push('a clip animates the aim joint; it belongs to the engine');
  if ((g.meshes ?? []).some(m => m.primitives.some(p => p.targets))) err.push('morph targets are not supported by the engine');
  if ((g.animations ?? []).some(a => a.samplers.some(s => s.interpolation === 'CUBICSPLINE'))) err.push('CUBICSPLINE is not supported by the engine');
  for (const m of g.meshes ?? []) for (const p of m.primitives) if (g.materials?.[p.material]?.normalTexture && p.attributes.TANGENT === undefined) err.push(m.name + ': normal map without TANGENT');
  for (const im of rep.info.resources ?? []) if (im.image && Math.max(im.image.width, im.image.height) > 1024) err.push('texture over 1024');
  // <id>.cues.json and loop poses
  const bin = bytes.subarray(20 + n + 8), acc = i => { const a = g.accessors[i], b = g.bufferViews[a.bufferView], k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]; return { k, d: new Float32Array(bin.slice((b.byteOffset ?? 0) + (a.byteOffset ?? 0), (b.byteOffset ?? 0) + (a.byteOffset ?? 0) + a.count * k * 4).buffer) }; };
  const anim = Object.fromEntries((g.animations ?? []).map(a => [a.name, a])), frames = c => Math.round(Math.max(...anim[c].samplers.map(s => g.accessors[s.input].max[0])) * 30);
  const poseGap = (c, fa, fb) => { let worst = 0, where = ''; for (const ch of anim[c].channels) { const s = anim[c].samplers[ch.sampler], t = acc(s.input).d, o = acc(s.output), at = fr => { const x = fr / 30; let j = 0; while (j < t.length - 1 && t[j + 1] <= x + 1e-4) j++; const f = j < t.length - 1 ? Math.max(0, Math.min(1, (x - t[j]) / (t[j + 1] - t[j]))) : 0; return Array.from({ length: o.k }, (_, q) => o.d[j * o.k + q] * (1 - f) + o.d[Math.min(j + 1, t.length - 1) * o.k + q] * f); };
      const A = at(fa), B = at(fb), sg = o.k === 4 && A.reduce((s, x, q) => s + x * B[q], 0) < 0 ? -1 : 1, e = Math.max(...A.map((x, q) => Math.abs(x - sg * B[q]))); if (e > worst) { worst = e; where = g.nodes[ch.target.node].name + '.' + ch.target.path; } } return [worst, where]; };
  let CUES = {};
  const cf = f.replace(/\.glb$/, '.cues.json');
  if (!fs.existsSync(cf)) err.push('missing ' + path.basename(cf)); else { let s = {}; try { s = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch (e) { err.push('cues.json does not parse: ' + e.message); }
    CUES = s;
    if (s.version !== 1) err.push('cues: version must be 1');
    for (const [c, d] of Object.entries(s)) { if (c === 'version') continue; if (!anim[c]) { err.push('cues: no clip named ' + c); continue; } const len = frames(c);
      if (d.hits !== undefined && (!Array.isArray(d.hits) || !d.hits.length)) err.push(`cues ${c}: hits must have at least one frame`);
      for (const h of d.hits ?? []) if (!Number.isInteger(h) || h < 0 || h > len) err.push(`cues ${c}: hit ${h} is not a frame inside 0..${len}`);
      // extra segments: cast.windup/brace/dash (charge skills), ultimate.pull/dash (slingshot). Those marked true repeat, so their ends must match
      const SEG = { cast: { windup: true, brace: false, dash: true }, ultimate: { hold: null, pull: false, dash: true, ram: false } };
      for (const k of Object.keys(d)) if (!['hits', 'loop'].includes(k) && !(k in (SEG[c] ?? {}))) err.push(`cues ${c}: unknown key ${k}`);
      for (const [k, repeats] of Object.entries(SEG[c] ?? {})) { if (d[k] === undefined || repeats === null) continue; const s = d[k];
        if (!Array.isArray(s) || s.length !== 2 || !s.every(Number.isInteger) || s[0] < 0 || s[1] <= s[0] || s[1] > len) { err.push(`cues ${c}: ${k} ${JSON.stringify(s)} must be [first, last] with first < last inside 0..${len}`); continue; }
        if (k === 'ram' && !(d.hits ?? []).includes(s[0])) err.push(`cues ${c}: ram must start on a hit frame, ${s[0]} is not in hits`);
        if (repeats) { const [e, w] = poseGap(c, s[0], s[1]); if (e > .004) err.push(`cues ${c}: ${k} repeats but its ends differ by ${e.toFixed(4)} at ${w}`); } }
      if (d.loop && c !== 'ultimate') err.push(`cues ${c}: only ultimate has a loop section`);
      if (d.loop) { const [a, b] = d.loop; if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= a || b > len) err.push(`cues ${c}: loop ${a}..${b} is outside 0..${len}`); else { const [e, w] = poseGap(c, a, b); if (e > .004) err.push(`cues ${c}: loop start and end differ by ${e.toFixed(4)} at ${w}`); if (d.hold) { const [h0, h1] = d.hold; if (!Number.isInteger(h0) || h0 < 0 || h1 <= h0 || h1 !== a) err.push(`cues ${c}: hold ${h0}..${h1} must end where the loop starts (${a})`); else { const [e2, w2] = poseGap(c, h0, a); if (e2 > .004) err.push(`cues ${c}: hold start and end differ by ${e2.toFixed(4)} at ${w2}`); } if (!d.pull && !(d.hits?.[0] - a <= 3)) err.push(`cues ${c}: press-type, the hit must come within 3 frames of the press`); }
        for (const h of d.hits ?? []) if (h < a || h >= b) err.push(`cues ${c}: hit ${h} must be inside the loop ${a}..${b - 1}`); for (const [nm, v] of [['wind-up', d.hold ? d.hold[0] : a], ['finish', len - b]]) if (v < 20 || v > 30) warn.push(`ultimate ${nm} is ${v} frames, ART.md asks for 20..30`); if (!d.hold && (b - a < 24 || b - a > 36)) warn.push(`ultimate loop is ${b - a} frames, ART.md asks for 24..36`); } } }
    if (anim.ultimate && !s.ultimate?.loop) err.push('cues: ultimate.loop missing'); if (!s.attack?.hits) warn.push('cues: no attack.hits (fine only for characters that never attack)'); if (!s.cast?.hits) warn.push('cues: no cast.hits'); }
  for (const c of ['idle', 'move', 'victory']) if (anim[c]) { const [e, w] = poseGap(c, 0, frames(c)); if (e > .004) err.push(`${c} does not close: first and last frame differ by ${e.toFixed(4)} at ${w}`); }
  const chan = c => new Set(anim[c].channels.map(x => g.nodes[x.target.node].name + '.' + x.target.path)), every = new Set(Object.keys(anim).flatMap(c => [...chan(c)]));
  const gaps = Object.keys(anim).map(c => [c, [...every].filter(x => !chan(c).has(x))]).filter(([, x]) => x.length);
  if (gaps.length) warn.push(`${gaps.length} clips leave out channels that other clips move (${gaps[0][0]}: ${gaps[0][1].slice(0, 3).join(', ')} ...); a pose can stick when clips change. Export again with the current artkit/glb.py`);
  const RANGE = { idle: [48, 72], move: [24, 36], deploy: [22, 28], attack: [20, 30], hit: [8, 10], cast: [26, 36], death: [28, 40], victory: [48, 72] };
  for (const [c, [a, b]] of Object.entries(RANGE)) if (anim[c]) { const l = frames(c); if (c === 'cast' && CUES.cast?.windup) continue; if (l < a || l > b) warn.push(`${c} is ${l} frames, ART.md asks for ${a}..${b}`); }
  const i = rep.issues, ok = !i.numErrors && !err.length; if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${path.basename(f)}  khronos: ${i.numErrors} errors, ${i.numWarnings} warnings, ${i.numInfos} infos | ${starred ? perStar.join('/') : tris} tris, ${g.skins?.[0]?.joints.length} joints, ${g.materials?.length} materials, ${(bytes.length / 1e6).toFixed(2)} MB | clips: ${clips.join(' ')}`);
  for (const e of err) console.log('   contract error: ' + e); for (const w of warn) console.log('   note: ' + w);
  for (const m of i.messages.filter(m => m.severity <= 1).slice(0, 12)) console.log('   khronos ' + ['error', 'warning'][m.severity] + ': ' + m.code + ' ' + m.message + ' ' + (m.pointer ?? ''));
}
process.exit(bad ? 1 : 0);
