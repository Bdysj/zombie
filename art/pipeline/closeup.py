"""Large pictures of one moment, for judging faces and for trying poses without a rebuild.

python art/pipeline/closeup.py art/out/plants/pea.glb --out x.png --at 0,.78,0 --height .5 --views 0,-45,-90 --pitch 10 --clip idle --frames 0
   --pose "lidR=-10,0,5;lidL=0,0,-5"     extra local rotation (degrees x,y,z) on top of the clip; repeat --pose for several variants (one row each)
"""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw
from artkit import render as R
from stars import shown

p = argparse.ArgumentParser(); p.add_argument('glb'); p.add_argument('--out', required=True); p.add_argument('--at', default='0,.6,0'); p.add_argument('--height', type=float, default=1.3); p.add_argument('--views', default='0,-45,-90'); p.add_argument('--pitch', type=float, default=10)
p.add_argument('--clip', default='idle'); p.add_argument('--frames', default='0'); p.add_argument('--pose', action='append', default=[], help='write --pose=x; --pose= is the plain clip'); p.add_argument('--size', type=int, default=480); p.add_argument('--mode', default='beauty'); p.add_argument('--glow', type=float, default=.3); p.add_argument('--aim', type=float, default=0)
p.add_argument('--star', type=int, default=0, help='1..5: show only the parts of that star level'); a = p.parse_args(); L = R.Look(a.glb); L.m.aim = a.aim; at = [float(x) for x in a.at.split(',')]; V = [float(x) for x in a.views.split(',')]; F = [float(x) for x in a.frames.split(',')]; P = a.pose or ['']; D = a.height*.5/np.tan(np.radians(10)); S = a.size
W = Image.new('RGB', (S*len(V)*len(F), S*len(P))); d = ImageDraw.Draw(W)
for r, q in enumerate(P):
    L.m.extra = {k: [float(x) for x in v.split(',')] for k, v in (e.split('=') for e in q.split(';') if e)}
    for i, f in enumerate(F):
        for j, y in enumerate(V): x = (i*len(V)+j)*S; W.paste(R.draw(L, a.clip if a.clip in L.m.clips else None, f/30, R.orbit(y, a.pitch, D, at, 20), (S, S), 2, mode=a.mode, glow=a.glow, hide=[q['name'] for q in L.prims if not shown(q['name'], a.star or 5)] if a.star else ()), (x, r*S)); d.text((x+6, r*S+4), f'{a.clip} {f:.0f} yaw {y:.0f} {q}', fill='white')
W.save(a.out); print(a.out)
