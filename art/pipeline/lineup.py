"""All finished characters of a side in one picture, from the real game camera (ART.md section 2) and as 100 px silhouettes.

python art/pipeline/lineup.py art/out/plants/*.glb --out x.png [--clip idle --frame 0] [--light moon|tower|back]"""
import argparse, glob, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw
from artkit import render as R

p = argparse.ArgumentParser(); p.add_argument('glb', nargs='+'); p.add_argument('--out', required=True); p.add_argument('--clip', default='idle'); p.add_argument('--frame', type=float, default=0); p.add_argument('--px', type=int, default=100, help='height of a 1.2 m figure'); a = p.parse_args()
files = [g for f in a.glb for g in sorted(glob.glob(f))]; T = int(a.px*1.75); bg = (.16, .19, .17); Lk = [R.Look(f) for f in files]
LIGHT = dict(moon=(np.array([.62, .74, 1.0])*2.1, np.array([1.0, .86, .66])*.9, .75), tower=(np.array([1.0, .95, .79])*4.2, np.array([.62, .74, 1.0])*.8, .8), back=(np.array([.62, .74, 1.0])*.55, np.array([.8, .88, 1.0])*2.6, .55)); rows = []
key = (R.KEY.copy(), R.RIM.copy(), R.SKY.copy(), R.GROUND.copy())
def one(L, f, mode='beauty', s=1.0): face = 90 if 'zombies' in os.path.abspath(f) else -90; h = 1.2*T/a.px; return R.draw(L, a.clip if a.clip in L.m.clips else None, a.frame/30, R.orbit(face, 42, h*.5/np.tan(np.radians(13)), (0, .55, 0), 26), (T, T), 3, bg=bg, mode=mode, mip=4 if s == 1 else 1, ground=mode == 'beauty')
for nm in ('moon', 'tower', 'back'):
    k, r, amb = LIGHT[nm]; R.KEY, R.RIM, R.SKY, R.GROUND = k, r, key[2]*amb, key[3]*amb; rows.append((nm, [one(L, f) for L, f in zip(Lk, files)]))
R.KEY, R.RIM, R.SKY, R.GROUND = key; rows.append(('grey', [x.convert('L').convert('RGB') for x in rows[0][1]])); rows.append(('silhouette', [one(L, f, 'silhouette') for L, f in zip(Lk, files)]))
W = Image.new('RGB', (T*len(files)+84, (T+4)*len(rows)+20), (20, 20, 22)); d = ImageDraw.Draw(W)
for j, (nm, im) in enumerate(rows):
    d.text((6, 20+j*(T+4)+T//2), nm, fill='white')
    for i, x in enumerate(im): W.paste(x, (84+i*T, 20+j*(T+4)))
for i, f in enumerate(files): d.text((88+i*T, 4), os.path.basename(f)[:-4], fill='white')
W.save(a.out); print(a.out)
