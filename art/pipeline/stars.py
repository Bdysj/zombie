"""One to five stars side by side: relative size as in the game, black silhouettes at real board size, optional second moment (hit frame).
Mesh nodes named starN show from N stars on, starAtoB from A to B stars, everything else always (CONTRACT.md point 13).

python art/pipeline/stars.py art/out/plants/pea.glb --out x.png [--clip attack --frame 10]"""
import argparse, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from artkit import render as R
SIZE = (1.0, 1.12, 1.25, 1.42, 1.7); GLOW = (.2, .5, .9, 1.4, 2.2)


def shown(name, star):
    m = re.fullmatch(r'star(\d)(?:to(\d))?(?:_.*)?', name); return True if not m else int(m[1]) <= star <= int(m[2] or 5)


def main():
    p = argparse.ArgumentParser(); p.add_argument('glb'); p.add_argument('--out', required=True); p.add_argument('--clip', default='idle'); p.add_argument('--frame', type=float, default=0); p.add_argument('--side', type=int, default=None); a = p.parse_args()
    L = R.Look(a.glb); face = a.side or (1 if 'zombies' in os.path.abspath(a.glb) else -1); names = {q['name'] for q in L.prims}; tri = {}
    for q in L.prims: tri[q['name']] = tri.get(q['name'], 0)+len(q['t'])
    F = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 18) if os.path.exists('C:/Windows/Fonts/msyh.ttc') else ImageFont.load_default(); S, Q = 380, 270; W = Image.new('RGB', (S*5, S*2+Q*2+34), (22, 22, 24)); d = ImageDraw.Draw(W)
    def cam(yaw, pitch, h, y, fov, k):
        c = R.orbit(yaw, pitch, h*.5/np.tan(np.radians(fov/2)), (0, y, .05), fov); c.eye = c.eye/k; return c
    for i in range(5):
        k = SIZE[i]; hide = [n for n in names if not shown(n, i+1)]; clip = lambda c: c if c in L.m.clips else None; total = sum(v for n, v in tri.items() if n not in hide)
        W.paste(R.draw(L, clip('idle'), 0, cam(45*face, 24, 3.3, 1.18, 20, k), (S, S), 2, hide=hide, glow=GLOW[i], bg=(.23, .30, .25)), (i*S, 34)); W.paste(R.draw(L, clip(a.clip), a.frame/30, cam(90*face, 30, 3.3, 1.12, 20, k), (S, S), 2, hide=hide, glow=GLOW[i], bg=(.23, .30, .25)), (i*S, 34+S))
        for j, md in enumerate(('silhouette', 'beauty')): W.paste(R.draw(L, clip('idle'), 0, cam(90*face, 42, 1.2*Q/97, .98, 26, k), (Q, Q), 3, hide=hide, mode=md, ground=md == 'beauty', glow=GLOW[i], bg=(.20, .24, .22), mip=4 if md == 'beauty' else 1), (i*S+(S-Q)//2, 34+S*2+j*Q))
        d.text((i*S+8, 6), f'{i+1} 星   {total} 面', fill='white', font=F)
    d.text((8, 36+S*2), '实际大小', fill='white', font=F); W.save(a.out); print(a.out, {n: tri[n] for n in sorted(tri)})


if __name__ == '__main__': main()
