"""The arena as the game shows it, without the game: same cameras (rig.rs), same light (look.rs, char.wesl, ground.wesl), numpy only.
python art/arena/preview.py --out x.png [--cam board|battle|wide|tower] [--units] [--stage 0..2] [--light -3.2,0] [--look plants|zombies]"""
import argparse, glob, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from PIL import Image
from artkit import render as R
from artkit.glb import qeuler, qrot, qmul
import light as LT
from layout import CELL, COLS, ROWS, MAIN_X, TOWERS
p = argparse.ArgumentParser(); p.add_argument('--out', required=True); p.add_argument('--cam', default='board'); p.add_argument('--units', action='store_true'); p.add_argument('--stage', type=int, default=0); p.add_argument('--light', default=''); p.add_argument('--size', default='1920x1080'); p.add_argument('--ss', type=int, default=1); p.add_argument('--gray', action='store_true'); p.add_argument('--side', default='plants'); p.add_argument('--stats', action='store_true'); p.add_argument('--side-at', default=None, help='x,z of the side towers'); a = p.parse_args()
W, H = [int(x) for x in a.size.split('x')]; W *= a.ss; H *= a.ss; OUT = os.path.join(ROOT, 'art', 'out')


class Cam:
    def __init__(s, pitch, fov, dist, target): q = np.radians(pitch); t = np.array(target, float); s.eye = t+np.array([0, np.sin(q), np.cos(q)])*dist*max(1, 16/9/(W/H)); s.R, _ = R.look(s.eye, t); s.f = 1/np.tan(np.radians(fov)/2)
    def project(s, P): c = (P-s.eye) @ s.R.T; d = -c[:, 2]; k = s.f/np.maximum(d, 1e-3)*H/2; return np.stack([W/2+c[:, 0]*k, H/2-c[:, 1]*k], 1), d
CAM = dict(board=Cam(42, 26, 30.6, (0, 0, .5)), battle=Cam(38, 28, 28.6, (0, 0, .1)), close=Cam(38, 28, 14.2, (2.6, 0, .25)), tower=Cam(24, 22, 9.5, (0, 1.45, 0)), far=Cam(38, 28, 28.6, (-2.5, 0, .1)))[a.cam]
def near_clip(xy, d, t): return t[(d[t] > .3).all(1)]
L = {}
def load(f):
    if f not in L: L[f] = R.Look(f)
    return L[f]
def nodes_hidden(m, hide):
    """names of meshes below hidden nodes"""
    out = set()
    for i, n in enumerate(m.nodes):
        j = i
        while j >= 0:
            if m.nodes[j].get('name') in hide: out.add(n.get('name')); break
            j = m.parent[j]
    return out
ITEMS = []      # (Look, verts, normals, glow per material name)
def add(f, pos=(0, 0, 0), k=1., clip=None, t=0., hide=(), extra=None, glow=.3, yaw=0., gain=None):
    l = load(f); l.m.extra = extra or {}; h = nodes_hidden(l.m, set(hide)); v, n = l.pose(clip, t, h); q = qeuler(y=yaw); ITEMS.append((l, qrot(q, v)*k+pos, qrot(q, n), glow, gain or {}, h))
TW = [(x, 0, z, k) for x, z, k in TOWERS]
if a.side_at:
    sx, sz = map(float, a.side_at.split(','))
    TW = [(s*x, 0, z, k) for s in (-1, 1) for x, z, k in ((MAIN_X, 0, 1.), (sx, -sz, 2.3/3), (sx, sz, 2.3/3))]
HID = [f'shard_{i}' for i in range(8)]+(['crack_0', 'crack_1'] if a.stage < 1 else [])+[f'line_{i}_broken' for i in range(1, ROWS+1)]
if a.cam == 'tower':
    for i, sd in enumerate(('plants', 'zombies')): add(os.path.join(OUT, 'arena', f'tower-{sd}.glb'), (-1.9+3.8*i, 0, 0), 1., hide=HID, glow=.8, extra={'top': (4, 0, -7), 'crystal': (0, 0, 14)} if a.stage == 2 else None)
    for i, sd in enumerate(('plants', 'zombies')): add(os.path.join(OUT, 'arena', f'tower-{sd}.glb'), ((-3.75, 3.75)[i], 0, -.2), .7667, hide=HID+['halo'], glow=.8)
else:
    for f in ('board', 'garden'):
        g = os.path.join(OUT, 'arena', f+'.glb')
        if os.path.exists(g): add(g, hide=HID)
    for x, y, z, k in TW: add(os.path.join(OUT, 'arena', f'tower-{"plants" if x < 0 else "zombies"}.glb'), (x, y, z), k, hide=HID+([] if z == 0 else ['halo']), glow=.8, extra={'top': (3, 0, -6)} if a.stage == 2 else None)
if a.units:
    cell = lambda c, r: ((c+.5-COLS)*CELL, 0, (r+.5-ROWS/2)*CELL)
    for nm, c, r in (('pea', 1, 1), ('classic-sunflower', 1, 3), ('frost', 0, 5), ('pea', 0, 0), ('nut', 6, 2), ('nut', 5, 4), ('classic-sunflower', 0, 6)): add(os.path.join(OUT, 'plants', nm+'.glb'), cell(c, r), 1., 'idle', 0., yaw=90)
    for nm, c, r in (('normal', 7, 1), ('classic-buckethead', 8, 3), ('classic-gargantuar', 10, 2), ('normal', 12, 5), ('classic-digger-zombie', 13, 0), ('classic-buckethead', 13, 6), ('normal', 13, 4)):
        f = os.path.join(OUT, 'zombies', nm+'.glb')
        if os.path.exists(f): add(f, cell(c, r), 1., 'idle', 0., yaw=-90)
if not a.light: TA = (0, 0, 1, 0.)
else: x, z = [float(q) for q in a.light.split(',')]; TA = (x, z, 1.4, 1.)
TC = R.to_lin(np.array([1, .953, .788]))*1.15
def pool(P): return (1-np.clip((np.hypot(P[:, 0]-TA[0], P[:, 2]-TA[1])/TA[2]-.94)/.12, 0, 1))*TA[3]
# shadow map of everything except ground and garden
sm = 3000; sc = R.Cam(LT.MOON*40, (0, 0, 0), ortho=11.5); Z = np.full(sm*sm, np.inf)
for l, v, n, *_ in ITEMS:
    if os.path.basename(l.m.path) in ('board.glb', 'garden.glb') or os.path.basename(l.m.path).startswith('tower-'): continue
    q, d = sc.project(v, sm, sm); _, _, z = R.raster(q, d, l.tris, sm, sm, np.ones(len(l.tris), bool)); Z = np.minimum(Z, z)
Z = Z.reshape(sm, sm)
def shadow(P, bias):
    q, d = sc.project(P, sm, sm); s = np.zeros(len(P))
    for ox in (-1.6, 0, 1.6):
        for oy in (-1.6, 0, 1.6): X = np.clip((q[:, 0]+ox).astype(int), 0, sm-1); Y = np.clip((q[:, 1]+oy).astype(int), 0, sm-1); s += d-bias > Z[Y, X]
    return 1-s/9
IMG = np.tile(LT.CLEAR, (W*H, 1)); DEP = np.full(W*H, np.inf); KIND = np.zeros(W*H, int); step = lambda e, f, x: (lambda t: t*t*(3-2*t))(np.clip((x-e)/(f-e), 0, 1))
for it, (l, v, n, glow, gain, _) in enumerate(ITEMS):
    xy, d = CAM.project(v); tr = l.tris; ok = (d[tr] > .3).all(1);                  # huge outer ground quads reach behind the camera; they only show the clear colour
    xy2, tr2 = xy, tr[ok]; T, B, z = R.raster(xy2, d, tr2, W, H, np.zeros(len(tr2), bool)); hit = np.nonzero((T >= 0) & (z < DEP))[0]
    if not len(hit): continue
    DEP[hit] = z[hit]; tri = tr2[T[hit]]; b = B[hit][..., None]; P = (v[tri]*b).sum(1); nn = (n[tri]*b).sum(1); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); uv = (l.uv[tri]*b).sum(1); mid = l.mat[ok][T[hit]]; fn = os.path.basename(l.m.path); flat = fn in ('board.glb', 'garden.glb'); tow = pool(P)[:, None]*TC
    e1, e2 = v[tri[:, 1]]-v[tri[:, 0]], v[tri[:, 2]]-v[tri[:, 0]]; d1, d2 = l.uv[tri[:, 1]]-l.uv[tri[:, 0]], l.uv[tri[:, 2]]-l.uv[tri[:, 0]]; det = d1[:, 0]*d2[:, 1]-d2[:, 0]*d1[:, 1]; det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    for i, m in enumerate(l.mats):
        k = np.nonzero(mid == i)[0]
        if not len(k): continue
        size = m['base'].shape[0]; sk = d[tri[k]].mean(1); texel = np.sqrt(np.abs(det[k, 0])/np.maximum(np.linalg.norm(np.cross(e1[k], e2[k]), axis=1), 1e-12))*size; want = texel*np.median(sk)/(CAM.f*H/2); lv = int(np.clip(np.median(want), 1, 16)); mp = 2**int(np.floor(np.log2(max(lv, 1)))); g = lambda x: R._samp(R._mip(x, mp), uv[k]); paint = g(m['base'])
        if flat:
            sh = shadow(P[k], .03) if fn == 'board.glb' else np.ones(len(k)); c = paint*(LT.SKY+LT.MOON_C*LT.MOON[1]*(.18+.82*sh)[:, None]+LT.FILL_C*.5+tow[k]*1.7*(fn == 'board.glb')); KIND[hit[k]] = 1 if fn == 'board.glb' else 2
        else:
            N0 = nn[k]; tg = (e1[k]*d2[k, 1:2]-e2[k]*d1[k, 1:2])/det[k]; bt = -(e2[k]*d1[k, :1]-e1[k]*d2[k, :1])/det[k]; tg -= N0*(tg*N0).sum(1, keepdims=True); tg /= np.maximum(np.linalg.norm(tg, axis=1, keepdims=True), 1e-9); bs = np.cross(N0, tg); bs *= np.where((bs*bt).sum(1, keepdims=True) < 0, -1, 1); q = g(m['nm'])*2-1 if m['nm'] is not None else np.tile([0., 0, 1], (len(k), 1)); N = tg*q[:, :1]+bs*q[:, 1:2]+N0*q[:, 2:3]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            o = g(m['mr']); ao, rough, metal = o[:, 0], o[:, 1], o[:, 2]; vd = CAM.eye-P[k]; vd /= np.linalg.norm(vd, axis=1, keepdims=True); sh = shadow(P[k]+N0*.03, .03); mo = np.clip(N @ LT.MOON*.72+.28, 0, 1)*(.30+.70*sh); fi = np.clip(N @ LT.FILL*.6+.4, 0, 1); amb = (LT.EARTH+(LT.SKY-LT.EARTH)*(N[:, 1:2]*.5+.5))*ao[:, None]; li = amb+LT.MOON_C*mo[:, None]+LT.FILL_C*(fi*(.6+.4*ao))[:, None]+tow[k]*(np.clip(N[:, 1:2]*.5+.45, 0, 1)*.85); gg = 1-rough
            def sp(D, e, s0, s1): h = D+vd; h /= np.linalg.norm(h, axis=1, keepdims=True); return np.maximum((N*h).sum(1), 0)**(6+e*gg*gg)*(s0+s1*gg*gg)
            shine = 1+(paint*2.2-1)*metal[:, None]; rim = (1-np.clip((N*vd).sum(1), 0, 1))**3.5*ao*(.35+.65*np.clip(N @ LT.MOON+.6, 0, 1)); c = paint*li*(1-.25*metal)[:, None]; s1 = sp(LT.MOON[None], 120, .05, .75)*sh; c = c+(LT.MOON_C*s1[:, None]+LT.FILL_C*sp(LT.FILL[None], 60, .02, .35)[:, None]+tow[k]*s1[:, None]*.6)*shine+rim[:, None]*(LT.MOON_C*.42+tow[k]*.55); ov = np.maximum(c-.62, 0); c = np.minimum(c, .62)+.38*ov/(ov+.38); c = c+(g(m['em'])*glow if m['em'] is not None else 0); KIND[hit[k]] = 3 if fn[:5] == 'tower' else 4
        IMG[hit[k]] = c
if a.stats:
    X = LT.Lstar(IMG)
    for k, nm in ((1, 'ground'), (2, 'garden'), (3, 'towers'), (4, 'units')):
        if (KIND == k).any(): print(nm, 'L* p5 %.0f  median %.0f  p95 %.0f  max %.0f   %.0f%% of the picture' % (*np.percentile(X[KIND == k], [5, 50, 95]), X[KIND == k].max(), 100*(KIND == k).mean()))
    print('uncovered pixels', int((KIND == 0).sum()))
if a.gray: IMG = np.repeat((IMG @ [.2126, .7152, .0722])[:, None], 3, 1)
im = R.to_srgb(IMG).reshape(H, W, 3)
if a.ss > 1: im = im.reshape(H//a.ss, a.ss, W//a.ss, a.ss, 3).mean((1, 3))
Image.fromarray((im*255+.5).astype(np.uint8)).save(a.out); print(a.out)
