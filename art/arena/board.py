"""The whole ground in one draw: 14 x 7 cells of 1.3 m, water channel, kerb, guard line, plazas under the towers, garden soil fading into the night.
Plain Python (no Blender): python art/arena/board.py [--size 2048]     needs art/out/arena/garden.glb for the baked shadows (skipped when missing)
All light is in the base picture; the shader only multiplies it (see light.py) and adds the shadows of moving things."""
import argparse, copy, os, sys, time
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import paint as C, glb, render as R, geo as G
from solids import *
from light import *
from artkit.glb import qrot, qaxis, qmul
from trim import trim
ap = argparse.ArgumentParser(); ap.add_argument('--size', type=int, default=2048); ap.add_argument('--workers', type=int, default=8); a = ap.parse_args(); S = a.size; Q = S/2048; t0 = time.time()
from layout import CELL, COLS, ROWS, LINE, HX, HZ, MAIN_X, SIDE_X, UPPER_Z, LOWER_Z, TOWERS
# zones: name, world rectangle x0 z0 x1 z1, pixel rectangle
ZONES = dict(near=((-12.8, -5.4, 12.8, 6.7), (0, 0, 2048, 1210)), far=((-20, -14, 20, -5.4), (0, 1214, 2048, 1664)), west=((-20, -5.4, -12.8, 8.3), (0, 1668, 170, 2044)), east=((12.8, -5.4, 20, 8.3), (174, 1668, 344, 2044)), south=((-12.8, 6.7, 12.8, 8.3), (348, 1668, 1100, 1728))); BLOCKS = (348, 1736, 2044, 2042)
lin = C.lin; step = C.step


def nz(x, z, f, o=3, seed=0): return C.fbm(np.stack([x, 0*x+.37, z], -1), f, o, seed)
def h2(i, j, s=0): return C._h(np.stack([i.astype(np.int64), 0*i.astype(np.int64)+s, j.astype(np.int64)], -1), 5+s)
def worley(x, z, f, seed=0, j=.85):
    """distance to the nearest stone middle, distance to the joint between stones (metres), stone id"""
    X, Z = x*f, z*f; ix, iz = np.floor(X), np.floor(Z); d1 = np.full(x.shape, 9.); d2 = d1.copy(); cx = 0*x; cz = 0*x; bx = 0*x; bz = 0*x
    for a_ in (-1, 0, 1):
        for b_ in (-1, 0, 1):
            i, k = ix+a_, iz+b_; px = i+.5+(h2(i, k, seed)-.5)*j; pz = k+.5+(h2(i, k, seed+1)-.5)*j; d = np.hypot(px-X, pz-Z); n = d < d1; d2 = np.where(n, d1, np.minimum(d2, d)); bx, bz = np.where(n, cx, np.where(d == d2, px, bx)), np.where(n, cz, np.where(d == d2, pz, bz)); d1 = np.where(n, d, d1); cx, cz = np.where(n, px, cx), np.where(n, pz, cz)
    return d1/f, (d2-d1)*.5/f, h2(np.floor(cx), np.floor(cz), seed+2)
def rbox(x, z, hx, hz, r): qx, qz = np.abs(x)-hx+r, np.abs(z)-hz+r; return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0))+np.minimum(np.maximum(qx, qz), 0)-r
def crack_lines(x, z, f, seed): _, e, _ = worley(x+.10*(nz(x, z, 3.1, 2, seed)-.5), z+.10*(nz(x, z, 3.3, 2, seed+4)-.5), f, seed); return e
def col(*stops): return lambda t: C.ramp(np.clip(t, 0, 1), list(stops))


SLAB = col((0, '#343327'), (.5, '#4c4a39'), (1, '#625f49')); SOIL = col((0, '#27301b'), (.45, '#37482a'), (.8, '#475c30'), (1, '#5c7038')); GRAV = col((0, '#2f2e40'), (.5, '#444359'), (1, '#5b5a73')); DARK_P, DARK_Z = lin('#171b10'), lin('#16151f')


def ground(x, z, mpp):
    """final linear colour and height (metres) for world positions"""
    n1, n2, n3 = nz(x, z, .9, 3, 1), nz(x, z, 3.5, 3, 5), nz(x, z, 13., 2, 9); on = (np.abs(x) < HX) & (np.abs(z) < HZ); left = x < 0; h = np.zeros(x.shape)
    # ---- cells
    i, k = np.floor((x+HX)/CELL), np.floor((z+HZ)/CELL); u, w = x+HX-(i+.5)*CELL, z+HZ-(k+.5)*CELL; r1, r2 = h2(i, k, 11), h2(i, k, 12); yard = x < LINE; rough = np.where(yard, .010, np.where(left, .034, .022)); d = rbox(u, w, .628, .628, .085)+rough*(n2-.5)*2+.008*(n3-.5); tile = step(.006, -.012, d); bevel = step(-.065, -.004, d)
    split = (r1 < .30) & (yard | ~left); s = np.where(r2 < .5, u-.12*(r2-.25)*4+.02*(n2-.5), w-.12*(r2-.75)*4+.02*(n2-.5)); joint = np.where(split, step(.017, .007, np.abs(s)), 0); e = crack_lines(x, z, .85, 31); crk = step(.012, .003, e)*(h2(i, k, 13) < np.where(yard, .28, .50))*step(.42, .55, n1+.25*(n2-.5)+.08)*(yard | ~left)
    slab = SLAB(.42+.30*(r1-.5)+.55*(n1-.5)+.42*(n2-.5)+.16*(n3-.5)); grit, ge, gid = worley(x, z, 13., 41); grav = GRAV(.44+.26*(r1-.5)+.55*(n1-.5)+.40*(n2-.5)+.14*(n3-.5)); blades = .15+.9*nz(x, z, 4.2, 2, 25); tuft = step(.52, .66, nz(x, z, 2.6, 3, 23)); soil = SOIL(.40+.24*(r1-.5)+.75*(n1-.5)+.50*(n2-.5)+.34*tuft*(blades-.35))
    c = np.where((yard & left)[..., None], slab, np.where(left[..., None], soil, grav)); pebble = (~left)*step(.50, .62, nz(x, z, 1.7, 3, 51))*step(.030, .018, grit)*(gid > .35); c = C.mix(c, GRAV(.35+.75*gid), .85*pebble); h = tile*.030-bevel*.020-joint*.014-crk*.012+.007*(n2-.5)*np.where(left & ~yard, 1.8, 1.)+pebble*.010*(1-(grit/.03)**2)+np.where(left & ~yard, tuft*.012*blades, 0)
    moss = step(.55, .66, nz(x, z, 1.9, 3, 61)+.16*bevel)*(yard | (left & 0))*tile; c = C.mix(c, SOIL(.55+.7*(n2-.5)), .85*moss); h += moss*.006*n3; seam = np.clip(1-tile+.8*joint+.75*crk, 0, 1); sc = np.where(left[..., None], C.mix(DARK_P, lin('#2b3a1c'), .9*step(.45, .62, n2)), DARK_Z); c = C.mix(c, sc, seam)
    # the channel leaves the board at both ends as an old stream that wanders and parts the two gardens
    wander = step(0, 3., np.abs(z)-HZ)*(.50*np.sin(z*.95+.5)+.55*(nz(x*0, z, .55, 2, 131)-.5)); wx = x+.035*np.sin(z*2.1)+.05*(nz(x*0, z, 1.1, 2, 71)-.5)+wander
    # ---- outside the board
    o = rbox(x, z, HX, HZ, .02); lw = step(.75, -.75, wx+.9*(n1-.5)+.5*(n2-.5)); lh = wx+.25*(n2-.5) < 0; f1, fe, fid = worley(x+.12*(n2-.5), z+.12*(nz(x, z, 3.5, 2, 81)-.5), 1.15, 83, .8); f2, fe2, fid2 = worley(x, z, 2.3, 87, .8); keep = nz(x, z, .45, 2, 91)+.40*np.exp(-np.maximum(o, 0)/1.2)-.02*np.maximum(o, 0)
    e, idd = np.where(lh, fe, fe2), np.where(lh, fid, fid2); stone = step(.030, .048, e+.010*(n2-.5))*step(.50, .54, keep+.25*(idd-.5)); pave = C.mix(GRAV(.24+.55*(idd-.5)+.5*(n2-.5)), SLAB(.30+.55*(idd-.5)+.5*(n2-.5)), lw); pebble = step(.50, .62, nz(x, z, 1.7, 3, 51))*step(.030, .018, grit)*(gid > .35)*(1-lw); earth = C.mix(GRAV(.05+.6*(n1-.5)+.4*(n2-.5)+.35*pebble*gid), SOIL(.24+.8*(n1-.5)+.5*(n2-.5)+.25*tuft*(blades-.4)), lw); oc = C.mix(earth, pave, stone); oh = stone*.030+.012*(n2-.5)+.010*pebble; line = step(.012, .003, crack_lines(x, z, 1.4, 95))*stone*(1-lw)*step(.5, .6, n1); oc = C.mix(oc, DARK_Z, .7*line); m2 = lw*stone*step(.52, .62, nz(x, z, 1.6, 3, 97)); oc = C.mix(oc, SOIL(.38+.6*(n2-.5)), .8*m2); leaf, _, lid = worley(x, z, 3.3, 101, 1.); lf = step(.050, .038, leaf*(1+.7*np.abs(np.sin(np.arctan2(z*3.3 % 1-.5, x*3.3 % 1-.5)+lid*6))))*(lid > .72); oc = C.mix(oc, C.mix(C.ramp(lid*3 % 1, [(0, '#33263a'), (1, '#493650')]), C.ramp(lid*3 % 1, [(0, '#3c3a1c'), (1, '#554a22')]), lw), .75*lf)
    # paving that belongs to a tower: arcs of stone around the tower, exactly as long as the rows it answers for (3 / 1 / 3), dark gaps between
    ax = np.abs(x)-HX-.17; az = np.abs(z); mid = az < CELL/2; cz = np.where(mid, 0., np.where(z < 0, UPPER_Z, LOWER_Z)); cx_ = np.where(mid, MAIN_X, SIDE_X); rr = np.hypot(np.abs(x)-cx_, z-cz); wR = np.where(mid, .30, .34); kr = np.floor(rr/wR); aa = np.arctan2(z-cz, np.abs(x)-cx_)*np.maximum(kr+.5, 1)*wR/.44+.5*(kr % 2)+40; jn = np.minimum(np.minimum(rr % wR, wR-rr % wR), np.minimum(aa % 1, 1-aa % 1)*.44)
    inA = step(0, .02, ax)*step(1.02, .96, ax)*step(HZ+.04, HZ-.02, az)*step(.050, .075, np.abs(az-CELL/2)); sl = step(.007, .019, jn+.005*(n2-.5)); ida = h2(np.floor(aa), kr+np.where(mid, 0, 7*np.sign(z)), 141); ton = .62+.34*(ida-.5)+.34*(n2-.5)+.10*mid; ac = np.where(left[..., None], SLAB(ton), GRAV(ton)); gold = mid*step(.030, .020, np.abs(az-.36)); ac = C.mix(ac, np.where(left[..., None], lin('#8f6f34'), lin('#7d5a3c')), .8*gold); ac = C.mix(np.where(left[..., None], DARK_P, DARK_Z), ac, np.maximum(sl, gold)); gap = step(0, .02, ax)*step(1.02, .96, ax)*step(HZ+.04, HZ-.02, az)*(1-step(.050, .075, np.abs(az-CELL/2))); oc = C.mix(C.mix(oc, ac, inA*.95), np.where(left[..., None], DARK_P, DARK_Z), gap*.9); oh = np.where(inA > .5, sl*.03, oh)
    # plazas under the towers: two rings of cut stone
    for tx, tz, k_ in TOWERS:
        r = np.hypot(x-tx, z-tz)/k_; an = np.arctan2(z-tz, x-tx); rk = np.where(r < .92, 0, 1); nseg = np.where(rk == 0, 12, 18); q = an/(2*np.pi)*nseg+.5*rk+20; jj = np.minimum(np.abs(q % 1), 1-np.abs(q % 1))*2*np.pi*r/nseg*k_; ed = np.minimum.reduce([jj, np.abs(r-.92)*k_, np.abs(r-1.20)*k_]); st = step(.010, .022, ed+.006*(n2-.5))*(r < 1.20); idp = h2(np.floor(q) % nseg, rk+3*tz, 111); pc = C.mix(np.where(left[..., None], SLAB(.46+.5*(idp-.5)+.45*(n2-.5)), GRAV(.40+.5*(idp-.5)+.45*(n2-.5))), np.where(left[..., None], DARK_P, DARK_Z), 1-st); mm = step(1.235, 1.215, r+.03*(n2-.5)); pc = C.mix(pc, SOIL(.45+.5*(n2-.5)), .8*left*step(.56, .66, nz(x, z, 1.9, 3, 113))*(rk == 1)); oc = C.mix(oc, pc, mm); oh = np.where(mm > .5, st*.034+.008*(n2-.5), oh); oc = oc*(1-.62*step(.98, .70, r)*mm)[..., None]
    c = np.where(on[..., None], c, oc); h = np.where(on, h, oh)
    # ---- water channel
    g = np.abs(wx); lipk = np.floor((z+20)/.41+.3*np.sign(wx)); lipj = np.abs(((z+20)/.41+.3*np.sign(wx)) % 1-.5)*.41; gone = h2(lipk, np.sign(wx)+2, 73) < np.where(on, .22, .55); lip = step(.205, .190, g)*step(.098, .110, g)*step(.198, .188, lipj)*(~gone); inside = step(.115, .100, g); c = C.mix(c, C.mix(DARK_P, DARK_Z, (wx >= 0)*1.), step(.225, .20, g)*(1-lip)*.8); c = C.mix(c, C.ramp(.5+.5*(h2(lipk, np.sign(wx)+2, 74)-.5)+.5*(n2-.5), [(0, '#45443c'), (1, '#6d6b62')]), lip); wav = step(.62, .74, nz(x*2.2, z*.55, 5., 3, 77)); deep = step(.02, .085, wx+.02); c = C.mix(c, C.mix(lin('#0b1a22'), lin('#1d4250'), .75*deep), inside); c = C.mix(c, lin('#5f96a4'), .55*wav*inside*step(.10, .05, g)); h = h*(1-step(.225, .205, g))+lip*.035-inside*.03*step(.115, .10, g)
    c = c*(1-.55*np.exp(-np.maximum(o, 0)/.09)*(o > 0))[..., None]*(1-.42*step(-.13, .0, o)*on)[..., None]
    # contact of the guard line
    c = c*(1-.50*np.exp(-(np.abs(x-LINE)/.12)**2)*on)[..., None]
    return c, h, o, left


def shade(c, h, mpp):
    gx, gz = np.gradient(h, axis=1)/mpp[0], np.gradient(h, axis=0)/mpp[1]; n = np.stack([-gx, np.ones_like(h), -gz], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); return c*(.42+.58*np.clip(n @ MOON/MOON[1], 0, 1.9))[..., None]


def tower_shade(x, z):
    """wide soft shadow of the six towers, baked, so that it never looks like a marked cell. The towers themselves cast no live shadow"""
    s = np.zeros(x.shape); d = -MOON[[0, 2]]/MOON[1]
    for tx, tz, k in TOWERS:
        for h, r, w in ((.3, .62, .30), (.9, .50, .26), (1.5, .46, .22), (2.1, .62, .20), (2.6, .45, .12)): q = np.hypot(x-tx-d[0]*h*k, z-tz-d[1]*h*k)/(r*k); s = np.maximum(s, w*np.exp(-(q/1.15)**2))
    return 1-s


def lattice(x, z):
    """moonlight through the glass roof: panes of light on the ground of the left and back garden"""
    X, Z = x-1.93, z-1.34; b = np.minimum(np.abs((X/1.9) % 1-.5)*1.9, np.abs((Z/1.25) % 1-.5)*1.25); arch = step(.35, .60, nz(x, z, .22, 2, 121)+.18*step(-1., -6., x)-.25*step(1, 6, x)); return 1+arch*(-.30+.62*step(.03, .13, b))


def light_map():
    """depth picture of the garden seen from the moon"""
    f = os.path.join(ROOT, 'art', 'out', 'arena', 'garden.glb')
    if not os.path.exists(f): return None
    L = R.Look(f); v, _ = L.pose(); c = np.array([0, 0, -3.]); cam = R.Cam(c+MOON*30, c, ortho=18.); n = 3072; xy, d = cam.project(v, n, n); _, _, D = R.raster(xy, d, L.tris, n, n, np.ones(len(L.tris), bool)); return cam, D.reshape(n, n), n
LM = 0
def cast(x, z):
    global LM
    if isinstance(LM, int): LM = light_map()                      # once per process
    if LM is None: return np.ones(x.shape)
    cam, D, n = LM; P = np.stack([x, 0*x, z], -1).reshape(-1, 3); s = np.zeros(len(P))
    for ox, oy in ((-2, -1), (0, -2), (2, -1), (-2, 1), (0, 0), (2, 2), (-1, 3), (1, -3)): q, d = cam.project(P, n, n); X = np.clip((q[:, 0]+ox).astype(int), 0, n-1); Y = np.clip((q[:, 1]+oy).astype(int), 0, n-1); s += d-.04 > D[Y, X]
    return (1-s/8).reshape(x.shape)


def strip(job):
    """a few rows of one zone; one extra row above and below keeps the relief seamless"""
    name, r0, r1 = job; (x0, z0, x1, z1), px = ZONES[name]; p0, q0, p1, q1 = [int(round(v*Q)) for v in px]; W, H = p1-p0, q1-q0; m = (x1-x0)/W, (z1-z0)/H; a0, a1 = max(r0-1, 0), min(r1+1, H)
    x, z = np.meshgrid(x0+(np.arange(W)+.5)*m[0], z0+(np.arange(a0, a1)+.5)*m[1]); c, h, o, left = ground(x, z, m); c = shade(c, h, m); out = o > 0
    k = np.where(out, (1-.58*step(.2, 6.5, o))*.80, 1.); lt = np.where(out, lattice(x, z), 1.); c = c*(k*lt*(.34+.66*cast(x, z))*tower_shade(x, z))[..., None]*np.where(out[..., None], [.92, .97, 1.10], 1.)
    r = np.hypot(x*.63, z*np.where(z < 0, .88, .98)); fade = np.maximum(step(7.4, 12.4, r), step(7.0, 8.2, z))*out; c = c*(1-fade)[..., None]+CLEAR*fade[..., None]; s = slice(r0-a0, r0-a0+r1-r0); return name, r0, c[s].astype(np.float32), out[s]


def main():
    IMG = np.zeros((S, S, 3)); UVR = {}; seen = {k: [] for k in ZONES}; jobs = []
    for name, (_, px) in ZONES.items():
        p0, q0, p1, q1 = [int(round(v*Q)) for v in px]; UVR[name] = (p0/S, q0/S, p1/S, q1/S); jobs += [(name, r, min(r+70, q1-q0)) for r in range(0, q1-q0, 70)]
    with ProcessPoolExecutor(a.workers) as ex:
        for name, r0, c, out in ex.map(strip, jobs): p0, q0 = [int(round(v*Q)) for v in ZONES[name][1][:2]]; IMG[q0+r0:q0+r0+c.shape[0], p0:p0+c.shape[1]] = c; seen[name].append((Lstar(c)[~out], Lstar(c)[out]))
    for name, v in seen.items(): b_, g_ = (np.concatenate([q[i] for q in v]) for i in (0, 1)); print(name, f'L* board {np.median(b_) if len(b_) else 0:.0f} (5% {np.percentile(b_, 5) if len(b_) else 0:.0f}, 95% {np.percentile(b_, 95) if len(b_) else 0:.0f})  garden {np.median(g_) if len(g_) else 0:.0f}  {time.time()-t0:.0f}s')

    # ------------------------------------------------------------------ stones: kerb and guard line, each kind gets a strip of the picture, painted from its real position and light
    rng = np.random.default_rng(3); kerb, guard = [], [[] for _ in range(ROWS)]
    def run(p0, p1, n, w, hgt, lst, tag, seed0, gap=.022, jit=.006, drop=0.):
        p0, p1 = np.array(p0, float), np.array(p1, float); cut = np.r_[0, np.cumsum(rng.uniform(.75, 1.25, n))]; cut /= cut[-1]; d = p1-p0; L = np.linalg.norm(d); yaw = np.degrees(np.arctan2(-d[1], d[0]))
        for i in range(n):
            if rng.random() < drop: continue
            a_, b_ = cut[i]*L, cut[i+1]*L; mid = p0+d*(a_+b_)/2/L; o = rng.normal(0, jit, 2); lst.append(block(f'{tag}{i}', (b_-a_-gap, hgt*rng.uniform(.86, 1.12), w*rng.uniform(.93, 1.05)), (mid[0]+o[0], 0, mid[1]+o[1]), yaw+rng.normal(0, 1.2), .022, .006, seed0+i, .93))
    KW = .15; E = .085
    def rear(x, tag, seed0):
        """rear edge in three parts, so that one sees which rows belong to which tower: long slabs (rows 1-3), tall dressed stones with a metal inlay (row 4), short cobbles (rows 5-7); a post between the parts"""
        M = CELL/2; run((x, -HZ+.02), (x, -M-.13), 4, KW, .11, kerb, tag+'A', seed0, jit=.004); run((x, -M+.12), (x, M-.12), 3, KW*1.25, .16, kerb, tag+'B', seed0+10, gap=.014, jit=.002); run((x, M+.13), (x, HZ-.02), 11, KW*1.05, .12, kerb, tag+'C', seed0+20, gap=.030, jit=.010)
        for k, z in enumerate((-M, M)): kerb.append(block(f'{tag}P{k}', (.20, .27, .20), (x, 0, z), 0, .022, .004, seed0+50+k, .82))
    run((-HX-E, -HZ-E), (-.24, -HZ-E), 2*COLS-3, KW, .13, kerb, 'pn', 100); run((-HX-E, HZ+E), (-.24, HZ+E), 2*COLS-3, KW, .11, kerb, 'ps', 120); rear(-HX-E, 'p', 140)
    run((.24, -HZ-E), (HX+E, -HZ-E), 2*COLS-2, KW, .13, kerb, 'zn', 160, jit=.013, drop=.10); run((.24, HZ+E), (HX+E, HZ+E), 2*COLS-2, KW, .11, kerb, 'zs', 180, jit=.013, drop=.10); rear(HX+E, 'z', 200)
    for r in range(ROWS): z0 = -HZ+r*CELL; run((LINE, z0+.012), (LINE, z0+CELL-.012), 3, .17, .105, guard[r], f'g{r}_', 300+r*20, .020, .007)
    blocks = kerb+[s for g in guard for s in g]; bx0, by0, bx1, by1 = [int(round(v*Q)) for v in BLOCKS]
    def pack(dens):
        """rows of stone pictures; None when they do not fit at this density (pixels per metre)"""
        x, y, rowh, put = bx0, by0, 0, []
        for s in sorted(blocks, key=lambda s: -min(np.ptp(s.uv, axis=0))):
            q = s.uv-s.uv.min(0); w_, h_ = q.max(0)
            if h_ > w_: q = q[:, ::-1]; w_, h_ = h_, w_
            W, H = int(np.ceil(w_*dens))+2, int(np.ceil(h_*dens))+2
            if x+W > bx1: x = bx0; y += rowh+1; rowh = 0
            if y+H > by1: return None
            put.append((s, (q*dens+[x+1, y+1])/S)); x += W+1; rowh = max(rowh, H)
        return put
    dens, put = next((d, p) for d in range(130, 30, -4) for p in [pack(d*Q)] if p)
    for s, uv in put: s.uv = uv
    print(f'stones: {len(blocks)} at {dens} px per metre')
    cv = C.Canvas(blocks, S); m = cv.sel('*'); P, N = m.P, m.N; n = C.fbm(P, 9, 3, 7); n2 = C.fbm(P, 30, 2, 9); left = P[:, 0] < 0; ids = np.concatenate([np.full(len(s.t), i) for i, s in enumerate(blocks)]); tone = C._h(np.stack([np.arange(len(blocks)), np.full(len(blocks), 3), np.full(len(blocks), 7)], 1).astype(np.int64), 1)[cv.sid]; isg = np.array([s.name.startswith('g') for s in blocks])[cv.sid]; part = np.array([s.name[1] if s.name[0] in 'pz' and s.name[1] in 'ABCP' else ' ' for s in blocks])[cv.sid]
    alb = np.where(isg[:, None], C.ramp(np.clip(.5+.35*(tone-.5)+.6*(n-.5)+.25*(n2-.5), 0, 1), [(0, '#5e5a48'), (.5, '#807b64'), (1, '#a39d82')]), np.where(left[:, None], C.ramp(np.clip(.42+.4*(tone-.5)+.6*(n-.5)+.25*(n2-.5), 0, 1), [(0, '#3b3a2e'), (.5, '#56543f'), (1, '#74705a')]), C.ramp(np.clip(.42+.4*(tone-.5)+.6*(n-.5)+.25*(n2-.5), 0, 1), [(0, '#312f40'), (.5, '#4a4860'), (1, '#65637f')])))
    alb = np.where((part == 'A')[:, None], C.mix(alb, C.lin('#7d8068'), .45), np.where(np.isin(part, ['B', 'P'])[:, None], C.mix(alb, np.where(left[:, None], C.lin('#a69a78'), C.lin('#8d86ab')), .70), alb)); inl = (part == 'B')*(N[:, 1] > .7)*C.step(.030, .022, np.abs(np.abs(P[:, 0])-HX-E)); alb = C.mix(alb, np.where(left[:, None], C.lin('#c99a45'), C.lin('#b07a48')), .85*inl)
    mo = step(.54, .64, C.fbm(P+3, 5, 3, 15)+.12*(N[:, 1] > .6))*left*np.where(isg, .55, .9); alb = C.mix(alb, C.ramp(n2, [(0, '#33472a'), (1, '#59703a')]), mo); base_ao = .45+.55*step(0, .07, P[:, 1]); fin = baked(alb*.42, N, base_ao, np.ones(m.n)); m.col = fin; m.put(); full = cv._full(cv.col, 0)
    IMG[by0:by1, bx0:bx1] = full[by0:by1, bx0:bx1]; print('stones', len(blocks), f'L* kerb {np.median(Lstar(fin[~isg])):.0f} line {np.median(Lstar(fin[isg])):.0f}')

    # ------------------------------------------------------------------ picture and mesh
    IMG[-3:, :8] = CLEAR; TEX = os.path.join(os.environ.get('ART_TMP') or HERE, 'board_base.png'); dith = (np.random.default_rng(1).random(IMG.shape)-.5)/255; C.png(TEX, C.srgb(IMG/GROUND)+dith)
    def quad(x0, z0, x1, z1, uv, name='ground'):
        u0, v0, u1, v1 = uv; e = .5/S; v = np.array([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], float); return G.Shape(name, v, np.array([[0, 3, 2], [0, 2, 1]]), np.tile([0., 1, 0], (4, 1)), np.array([[u0+e, v0+e], [u1-e, v0+e], [u1-e, v1-e], [u0+e, v1-e]]))
    floor = [quad(*ZONES[k][0], UVR[k]) for k in ZONES]; dk = (2/S, (S-2)/S, 5/S, (S-1)/S)
    for r in ((-60, -60, 60, -14), (-60, 8.3, 60, 60), (-60, -14, -20, 8.3), (20, -14, 60, 8.3)): floor.append(quad(*r, dk))
    broken = []
    for r in range(ROWS):                                                                 # the same stones kicked over towards the yard
        bits = []
        for s in guard[r]:
            q = copy.copy(s); m = s.v.mean(0)*[1, 0, 1]; t = qmul(qaxis((0, 1, 0), rng.uniform(-48, 48)), qaxis((rng.uniform(-1, 1), 0, rng.uniform(-1, 1)), rng.uniform(5, 15))); q.v = qrot(t, s.v-m)*.96+m+[rng.uniform(-.30, .06), -.012, rng.uniform(-.09, .09)]; q.n = qrot(t, s.n); q.a = {}; bits.append(q)
        broken.append(bits)
    print('[trim] stones', trim(blocks), 'broken', trim([s for q in broken for s in q])); glb.write_static(os.path.join(ROOT, 'art', 'out', 'arena', 'board.glb'), [dict(name='ground', shapes=floor), dict(name='kerb', shapes=kerb)]+[dict(name=f'line_{r+1}', pos=(LINE, 0, -HZ+(r+.5)*CELL), shapes=guard[r]) for r in range(ROWS)]+[dict(name=f'line_{r+1}_broken', pos=(LINE, 0, -HZ+(r+.5)*CELL), shapes=broken[r]) for r in range(ROWS)], [glb.Material('ground', TEX, rough=1., metal=0.)]); print(f'[done] {time.time()-t0:.0f}s')


if __name__ == '__main__': main()
