"""One picture to approve a new character before it is finished: three views, 100 px silhouettes next to finished team mates, key poses in colour and as silhouettes.

python art/pipeline/pitch.py sketch.glb --out pitch.png --mates art/out/plants/pea.glb art/out/plants/nut.glb --keys attack:0,8,10,13 ultimate:15,28,34 --height 1.5 --wide 2.1"""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from artkit import render as R

p = argparse.ArgumentParser(); p.add_argument('glb'); p.add_argument('--out', required=True); p.add_argument('--mates', nargs='*', default=[]); p.add_argument('--keys', nargs='*', default=[]); p.add_argument('--height', type=float, default=1.5); p.add_argument('--wide', type=float, default=2.1); p.add_argument('--side', type=int, default=None)
a = p.parse_args(); face = a.side or (1 if 'zombies' in os.path.abspath(a.glb) else -1); L = R.Look(a.glb); F = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 16) if os.path.exists('C:/Windows/Fonts/segoeui.ttf') else ImageFont.load_default(); k = np.tan(np.radians(10))
def pic(L, clip, f, yaw, pitch, h, y, s, mode='beauty', bg=(.23, .30, .25)): return R.draw(L, clip if clip in L.m.clips else None, f/30, R.orbit(yaw, pitch, h*.5/k, (0, y, .08), 20), (s, s), 2, mode=mode, ground=mode == 'beauty', bg=bg)
keys = [(c, int(f)) for q in a.keys for c, fs in [q.split(':')] for f in fs.split(',')]; S = 420; KS = 250; W0 = max(S*3+4*150, KS*len(keys)); W = Image.new('RGB', (W0, S+KS*2+60), (22, 22, 24)); d = ImageDraw.Draw(W)
for i, y in enumerate((0, 45*face, 90*face)): W.paste(pic(L, 'idle', 0, y, 14, a.height, a.height*.44, S), (i*S, 0))
all_ = [L]+[R.Look(m) for m in a.mates]
for i, m in enumerate(all_):
    x = S*3+(i % 4)*150
    for j, md in enumerate(('silhouette', 'beauty')): W.paste(pic(m, 'idle', 0, 90*face, 42, 1.2*150/100, .55, 150, md), (x, 30+j*160+(i//4)*330))
d.text((S*3+6, 6), 'game camera, 100 px, new one first', fill='white', font=F)
for i, (c, f) in enumerate(keys):
    for j, md in enumerate(('beauty', 'silhouette')): W.paste(pic(L, c, f, 80*face, 26, a.wide, a.wide*.36, KS, md), (i*KS, S+30+j*KS))
    d.text((i*KS+6, S+6), f'{c} {f}', fill='white', font=F)
W.save(a.out); print(a.out)
