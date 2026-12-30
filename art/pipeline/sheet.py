"""Contact sheets from a finished .glb. Runs with the normal Python (numpy + Pillow), no Blender.

python art/pipeline/sheet.py art/out/plants/pea.glb --out DIR [--tag r1] [--only turn,clips] [--clips attack,death] [--frames 12]
Writes <id>-<tag>-turn.png   turntable, clay, silhouette, 120 px game view
       <id>-<tag>-clips.png  one strip per clip; the red mark is the frame nearest to a hit
       <id>-<tag>-<clip>.png with --big: one large strip per clip
"""
import argparse, json, os, sys
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from artkit import render as R

_L = {}
def job(a):
    path, clip, t, cam, size, ss, kw = a; kw = {'glow': float(os.environ.get('SHEET_GLOW', .3)), **kw}
    if path not in _L: _L[path] = R.Look(path)
    _L[path].m.aim = float(os.environ.get('SHEET_AIM', 0))
    return R.draw(_L[path], clip, t, cam, size, ss, **kw)

def font(n):
    for f in ('C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, n)
    return ImageFont.load_default()

def main():
    p = argparse.ArgumentParser(); p.add_argument('glb'); p.add_argument('--out', required=True); p.add_argument('--tag', default='r0')
    p.add_argument('--only', default='turn,clips'); p.add_argument('--clips', default=''); p.add_argument('--frames', type=int, default=12)
    p.add_argument('--big', action='store_true'); p.add_argument('--aim', type=float, default=0, help='turn the aim joint by this many degrees'); p.add_argument('--glow', type=float, default=.3, help='brightness of the glow map, the engine uses 0.2 (1 star) to 2.2 (5 stars)'); p.add_argument('--yaw', type=float, default=None); p.add_argument('--workers', type=int, default=8); p.add_argument('--fit', type=float, default=None, help='height in metres that fills the picture')
    a = p.parse_args(); os.environ['SHEET_GLOW'] = str(a.glow); os.environ['SHEET_AIM'] = str(a.aim); L = R.Look(a.glb); _L[a.glb] = L; ident = os.path.splitext(os.path.basename(a.glb))[0]; os.makedirs(a.out, exist_ok=True)
    side = {}
    sj = os.path.splitext(a.glb)[0]+'.cues.json'; face = 1 if 'zombies' in os.path.abspath(a.glb).replace(chr(92), '/').split('/')[-3:] else -1   # plants look right, zombies left
    if os.path.exists(sj): side = json.load(open(sj, encoding='utf-8'))
    v, _ = L.pose('idle' if 'idle' in L.m.clips else None, 0); H = a.fit or max(v[:, 1].max()*1.12, np.ptp(v[:, 0])*1.05, .8); at = (0, H*.46, 0); fov = 20
    D = H*.5/np.tan(np.radians(fov/2))*1.06; idle = 'idle' if 'idle' in L.m.clips else None
    F, S = font(17), font(13); only = a.only.split(',')
    with ProcessPoolExecutor(a.workers) as ex:
        if 'turn' in only:
            jobs = [(a.glb, idle, 0, R.orbit(y, 12, D, at, fov), (380, 420), 2, {}) for y in (0, 45*face, 90*face, 140*face, 180, -60*face)]
            jobs += [(a.glb, idle, 0, R.orbit(y, 12, D, at, fov), (380, 420), 2, dict(mode='clay')) for y in (0, 45*face, 90*face)]
            jobs += [(a.glb, idle, 0, R.orbit(y, p, D, at, fov), (380, 420), 2, dict(mode='silhouette', ground=False)) for y, p in ((0, 12), (45*face, 12), (90*face, 42))]
            # game view: about 120 px tall, camera from above, side on and three quarter, three backgrounds
            GD = D*1.05
            for k, bg in enumerate(((.20, .26, .22), (.23, .24, .31), (.36, .47, .30))):
                jobs += [(a.glb, idle, 0, R.orbit(y*face, 42, GD, at, fov), (128, 134), 3, dict(bg=bg, mip=4)) for y in (90, 70, 45, 0)]
            im = list(ex.map(job, jobs)); W = Image.new('RGB', (380*6, 420*2+150), (28, 28, 30)); d = ImageDraw.Draw(W)
            for i, x in enumerate(im[:12]): W.paste(x, (380*(i % 6), 420*(i//6)))
            for i, x in enumerate(im[12:]): W.paste(x, (8+132*i, 848))
            v0 = sum(len(q['t']) for q in L.m.prims); d.text((1620, 850), f'{ident}  {a.tag}', fill='white', font=font(26))
            d.text((1620, 890), f"{v0} triangles   {len(L.m.g['skins'][0]['joints'])} joints   {len(L.mats)} materials   {os.path.getsize(a.glb)/1e6:.1f} MB", fill=(200, 200, 200), font=F)
            d.text((1620, 915), f'rest height {v[:, 1].max():.2f} m, width {np.ptp(v[:, 0]):.2f} m, depth {np.ptp(v[:, 2]):.2f} m, lowest {v[:, 1].min():.3f}', fill=(200, 200, 200), font=F)
            f = os.path.join(a.out, f'{ident}-{a.tag}-turn.png'); W.save(f); print(f)
        if 'clips' in only:
            names = [c for c in (a.clips.split(',') if a.clips else L.m.clips) if c in L.m.clips]; n = a.frames; cw, ch = ((300, 320) if a.big else (190, 206)); rows = []
            yaw = 62*face if a.yaw is None else a.yaw; jobs = []; meta = []
            for c in names:
                T = L.m.length(c); hits = [h/30 for h in side.get(c, {}).get('hits', [])]; ts = np.linspace(0, T, n, endpoint=c not in ('idle', 'move', 'victory')); mark = set()
                for x in hits: k = int(np.argmin(np.abs(ts-x))); ts[k] = x; mark.add(k)
                cam = R.orbit(yaw, 24, D*1.42, (at[0], at[1]*1.12, at[2]), fov); q = np.concatenate([L.pose(c, float(t))[0][::7] for t in ts]); q = q[q[:, 1] > -.05]; xy, _ = cam.project(q, cw, ch); lo, hi = xy.min(0), xy.max(0)      # widen and shift the view only when something would be cut off
                need = max((hi[0]-lo[0])/(cw*.94), (hi[1]-lo[1])/(ch*.90), 1); m = (lo+hi)/2-[cw/2, ch/2]; px = D*1.42*np.tan(np.radians(fov/2))/(min(cw, ch)/2); out = lo.min() < 2 or hi[0] > cw-2 or hi[1] > ch-2
                if need > 1 or out: cen = np.array([at[0], at[1]*1.12, at[2]])+(cam.R[0]*m[0]-cam.R[1]*m[1])*px; cam = R.orbit(yaw, 24, D*1.42*need, cen, fov)
                meta.append((c, T, ts, mark)); jobs += [(a.glb, c, float(t), cam, (cw, ch), 2, dict(mip=2)) for t in ts]
            im = list(ex.map(job, jobs, chunksize=2)); per = min(n, 6) if a.big else n; rr = -(-n//per)
            for i, (c, T, ts, mark) in enumerate(meta):
                W = Image.new('RGB', (cw*per, ch*rr+26), (28, 28, 30)); d = ImageDraw.Draw(W); d.text((6, 2), f'{ident} {a.tag}   {c}   {T*30:.0f} frames', fill='white', font=F)
                for k in range(n):
                    x, y = cw*(k % per), 26+ch*(k//per); W.paste(im[i*n+k], (x, y)); d.text((x+5, y+3), f'{ts[k]*30:.0f}', fill=(255, 90, 70) if k in mark else 'white', font=S)
                    if k in mark: d.rectangle((x, y, x+cw-1, y+ch-1), outline=(255, 70, 50), width=3)
                rows.append(W)
            if a.big:
                for (c, *_), W in zip(meta, rows): f = os.path.join(a.out, f'{ident}-{a.tag}-{c}.png'); W.save(f); print(f)
            else:
                W = Image.new('RGB', (rows[0].width, sum(r.height for r in rows))); y = 0
                for r in rows: W.paste(r, (0, y)); y += r.height
                f = os.path.join(a.out, f'{ident}-{a.tag}-clips.png'); W.save(f); print(f)

if __name__ == '__main__': main()
