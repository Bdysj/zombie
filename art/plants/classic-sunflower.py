"""classic-sunflower / Spotlight Sunflower: a calm lamp keeper. The flower disc is a concave mirror behind her head, petals are its shutters,
the seed eyes sit on the neck of the stem.   blender --background --factory-startup --python art/plants/classic-sunflower.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from artkit.glb import qrot, qaxis, qmul, qeuler, qfromto
from common import *
from solids_ring import ring_tube
t0 = time.time(); V = lambda *a: np.array(a, float); U = lambda v: np.asarray(v, float)/np.linalg.norm(v)

HEAD = V(-.075, .555, .085); FACE = U((-1.0, .14, .95)); Hq = qfromto((0, 0, 1), FACE); hp = lambda *p: HEAD+qrot(Hq, V(*p)); hd = lambda *p: qrot(Hq, V(*p))
DC = V(.105, .850, -.100); AX = U((-.86, .30, .44)); DX = U(np.cross((0, 1, 0), AX)); DY = np.cross(AX, DX)                     # dish centre, axis, right, up
dp = lambda r, a, z=0.: DC+DX*r*np.cos(a)+DY*r*np.sin(a)+AX*z

# ------------------------------------------------------------------ stem with the head bulge, face
stem = G.Spine([V(0, .02, 0), V(0, .16, 0), V(0, .32, -.005), V(-.005, .44, .005), V(.015, .55, -.05), V(.075, .70, -.125), DC-AX*.075], [(0, .11), (.14, .125), (.34, .078), (.50, .070), (.62, .060), (.82, .046), (1, .058)], 40)
roots = [G.Spine([V(0, .10, 0), V(.10*np.cos(a), .085, .10*np.sin(a)), V(l*.75*np.cos(a+.18), .045, l*.75*np.sin(a+.18)), V(l*np.cos(a+.42), -.012, l*np.sin(a+.42))], [(0, .06), (.35, .052), (.7, .040), (1, .024)], 18) for a, l in ((.2, .27), (1.45, .26), (2.7, .28), (3.95, .26), (5.2, .27))]
def loc(P): return qrot(glb.qinv(Hq), P-HEAD)
def body_sdf(P):
    d = stem.dist(P)[0]
    for r in roots: d = G.smin(d, r.dist(P)[0], .04)
    p = loc(P); h = G.ellipsoid(p, (0, .012, 0), (.132, .128, .122)); h = G.smin(h, G.ellipsoid(p, (0, -.055, .035), (.088, .058, .072)), .06)           # head: soft drop with a small chin
    for s in (-1, 1): h = G.smax(h, -G.sphere(p, (s*.066, -.006, .140), .034), .028)
    h = G.smin(h, G.sphere(p, (0, -.030, .124), .010), .026); return G.smax(G.smin(d, h, .035), -.022-P[:, 1], .02)
body = G.sculpt('body', body_sdf, (-.36, -.05, -.34), (.36, .98, .34), tris=3000, vox=.0085, density=1.1); p = loc(body.v); body.a['fx'], body.a['fy'], body.a['fz'] = p.T
EYE = [hp(s*.064, -.004, .080) for s in (-1, 1)]; ED = [hd(s*.34, .02, 1) for s in (-1, 1)]
def front(s): k = s.a['polar']; s.t = s.t[(k[s.t] < .62).all(1)]; return G._compact(s)
E = [FC.eye(n, c+U(d)*.022, d, .096, .108, .031, 2.6) for n, c, d in zip('RL', EYE, ED)]; eyes = E[0].shapes+E[1].shapes

# ------------------------------------------------------------------ the mirror dish, lamp and petals
dish = G.lathe('dish', [(0, .004), (.05, .006), (.10, .014), (.15, .030), (.195, .055), (.228, .084), (.243, .101), (.256, .104), (.264, .094), (.258, .070), (.225, .030), (.165, -.020), (.095, -.058), (.045, -.075), (0, -.080)], DC, AX, 44, density=1.5)
lamp = G.lathe('lamp', [(0, .016), (.024, .018), (.048, .026), (.068, .042), (.080, .060), (.089, .068), (.098, .064), (.101, .050), (.094, .020), (.070, -.004), (0, -.010)], DC, AX, 32, density=1.5)   # the light sits inside a second, smaller bowl
def lf(name, base, d, L, w, up, curl=.3, wid=None, **kw):
    d = U(d); b = np.asarray(base, float); up = np.asarray(up, float); n = U(up-d*(up @ d)); pts = [b, b+d*L*.35+n*L*.10*curl, b+d*L*.72+n*L*.02*curl, b+d*L-n*L*.42*curl]
    return G.leaf(name, pts, wid(w) if wid else [(q, x*w) for q, x in ((0, .32), (.12, .62), (.42, 1), (.7, .80), (.9, .36), (1, .03))], up=n, **{**dict(nu=4, nv=9, thick=.022, cup=.28, bulge=.05), **kw}), b, d
PW = G.petal_width; petals, inner, sep, LJ, NP = [], [], [], [], 12
for i in range(NP):
    a = np.pi/2+i*2*np.pi/NP; r = dp(1, a)-DC; q = qaxis(r, 11); up = qrot(q, AX); s, b, d = lf(f'petal{i:02d}', dp(.236, a, .066), r+AX*.20, .200 if i % 2 else .215, .074, up, -.30, PW, nv=8, cup=.20, tip=1.8, density=.9); petals.append(s); LJ.append((f'petal{i:02d}', 'dish', b, d, .21, up))
    a2 = a+np.pi/NP; r = dp(1, a2)-DC; s, b, d = lf(f'inner{i:02d}', dp(.232, a2, .088), r+AX*.50, .135, .052, qrot(qaxis(r, 11), AX), -.25, PW, nv=7, cup=.20, tip=1.8, density=.8); inner.append(s); LJ.append((f'inner{i:02d}', 'dish', b, d, .14, qrot(qaxis(r, 11), AX)))
for i in range(7): a = i*2*np.pi/7+.2; r = dp(1, a)-DC; s, b, d = lf(f'sepal{i}', dp(.11, a, -.062), r+AX*.42, .215, .062, -AX, -.25, nv=6, thick=.02, density=.6); sep.append(s)

# ------------------------------------------------------------------ dress: long green leaves below, golden petals above; fringe on the brow
dress, fringe = [], []
for i in range(6):
    a = i*np.pi/3+.35; o = V(np.sin(a), 0, np.cos(a)); s, b, d = lf(f'skirt{i}', V(0, .315, -.003)+o*.060, o*.62+V(0, -.80, 0), .315, .098, o+V(0, .5, 0), .95, nv=10, cup=.16); dress.append(s); LJ.append((f'skirt{i}', 'hips', b, d, .30, None))
for i in range(6):
    a = i*np.pi/3+.35+np.pi/6; o = V(np.sin(a), 0, np.cos(a)); s, b, d = lf(f'frill{i}', V(0, .352, -.003)+o*.058, o*.80+V(0, -.60, 0), .185, .070, o+V(0, .7, 0), .8, PW, nv=8, cup=.18, tip=1.7); dress.append(s); LJ.append((f'frill{i}', 'waist', b, d, .18, None))
for n, k, L in (('fringeR', -1, .150), ('fringeL', 1, .130)): s, b, d = lf(n, hp(k*.006, .128, .035), hd(k*1.0, .10, .52), L, .046, hd(k*.1, 1, .5), 1.2, nv=8, cup=.2); fringe.append(s); LJ.append((n, 'head', b, d, L, None))
tuft = G.tube('tuft', [hp(0, .115, .01), hp(0, .165, .0), hp(0, .205, .035), hp(0, .200, .080), hp(0, .165, .080)], [(0, .030), (.4, .026), (.85, .026), (.97, .022), (1, .004)], 8, 14)

# ------------------------------------------------------------------ arms, hands together in front of the chest
SH = {'R': V(-.062, .425, .015), 'L': V(.060, .43, .02)}; REST = {'R': V(-.125, .385, .185), 'L': V(-.015, .385, .215)}; EL, arms, hands = {}, [], []
for s, k in (('R', -1), ('L', 1)):
    a, c = SH[s], REST[s]; m = (a+c)/2+(V(-.115, -.085, -.05) if s == 'R' else V(.150, -.075, .0)); EL[s] = m
    arms.append(G.tube('arm'+s, [a-(m-a)*.25, a, a+(m-a)*.55, m, m+(c-m)*.5, c], [(0, .034), (.2, .036), (.55, .030), (.85, .031), (1, .033)], 9, 14))
    def hs(P, c=c, k=k):
        d = G.ellipsoid(P, c, (.036, .046, .046))
        for y in (-.026, .004, .032): d = G.smin(d, G.capsule(P, c+V(0, y, .02), c+V(-k*.018, y*1.25+.012, .070), .023, .018), .014)
        return G.smin(d, G.capsule(P, c+V(0, .03, -.005), c+V(-k*.02, .074, .018), .021, .017), .016)
    hands.append(G.sculpt('hand'+s, hs, c-.12, c+.13, tris=360, vox=.0055, density=.8))

# ------------------------------------------------------------------ star parts (CONTRACT.md 13, ART.md 5): a lamp keeper grows into the sun itself
# 2: a focusing lens on a tendril in front of her, 3: two small flowers that lean against her, 4: a cape of long petals and a halo of rays around the mirror, 5: the halo becomes a sunflower as big as herself over her head
star = []
def part(s, p): s.part = p; star.append(s); return s
def flower(n, c, ax, R, L, w, k, pt, seg, long=1.0, nv=5):
    """disc with k petals looking along ax; every second petal is `long` times as long"""
    ax = U(ax); r_ = U(np.cross((0, 1, 0), ax)); u_ = np.cross(ax, r_); part(G.lathe(n+'D', [(0, R*.16), (R*.45, R*.20), (R*.80, R*.16), (R, 0), (R*.82, -R*.22), (0, -R*.42)], c, ax, seg, density=.7), pt)
    for i in range(k): a = np.pi/2+i*2*np.pi/k; o = r_*np.cos(a)+u_*np.sin(a); part(lf(f'{n}P{i:02d}', c+o*R*.86, o+ax*.16, L*(long if i % 2 else 1), w, ax, -.25, PW, nu=2, nv=nv, cup=.16, thick=.026, tip=1.7, density=.55)[0], pt)
    return r_, u_
LC, LA = V(-.05, .715, .455), U((-.90, .16, .42)); lr = U(np.cross((0, 1, 0), LA)); lu = np.cross(LA, lr); LQ = qfromto((0, 1, 0), LA)
part(G.tube('lensarm', [V(.05, .30, .02), V(.085, .25, .20), V(.02, .30, .37), V(-.03, .43, .455), LC-lu*.150], [(0, .034), (.5, .028), (1, .022)], 7, 12, density=.7), 'star2')
lr_ = ring_tube('lensring', (0, 0, 0), .150, .024, 26, 6, density=.8); lr_.v = LC+qrot(LQ, lr_.v); lr_.n = qrot(LQ, lr_.n) if lr_.n is not None else None; part(lr_, 'star2')
part(G.lathe('lens', [(0, .030), (.045, .024), (.078, .0), (.045, -.024), (0, -.030)], LC, LA, 16, density=.8), 'star2')
for i in range(3): a = np.pi/2+i*2*np.pi/3; o = lr*np.cos(a)+lu*np.sin(a); part(G.tube(f'lspoke{i}', [LC+o*.066, LC+o*.145], [(0, .013), (1, .013)], 4, 2, density=.4), 'star2')
for i, a in enumerate((np.pi/2-.62, np.pi/2, np.pi/2+.62)): o = lr*np.cos(a)+lu*np.sin(a); part(lf(f'lcrown{i}', LC+o*.155, o, .100 if i == 1 else .075, .034, LA, -.1, nu=2, nv=5, thick=.026, density=.5)[0], 'star2')
PAL = [(V(-.02, .640, -.480), U((-1, .10, .30))), (V(-.17, .300, .455), U((-1, .30, .62)))]; PB = [V(.0, .05, -.10), V(-.04, .05, .10)]; PF = []
for i, (pc, pa) in enumerate(PAL):
    m_ = [V(.03, .20, -.36), V(.03, .46, -.53)] if i == 0 else [V(-.10, .07, .30), V(-.135, .17, .47)]; part(G.tube(f'pals{i}', [PB[i], *m_, pc-pa*.03], [(0, .036), (.6, .026), (1, .024)], 6, 9, density=.6), 'star3'); PF.append(flower(f'pal{i}', pc, pa, .088, .088, .042, 9, 'star3', 14))
    part(lf(f'pall{i}', m_[0], (m_[1]-m_[0])*.4+V(-.10, .02, -.10 if i == 0 else .12), .125, .042, V(0, 1, 0), .6, nu=2, nv=5, density=.5)[0], 'star3')
CAPE = []
for i, a in enumerate((np.pi, np.pi-.72, np.pi+.72, np.pi-1.42, np.pi+1.42)): o = V(np.sin(a), 0, np.cos(a)); s, b, d = lf(f'cape{i}', V(0, .455, -.015)+o*.055, o*.80+V(0, -.66, 0), (.62, .60, .60, .50, .50)[i], .150, o+V(0, .6, 0), -.55, PW, nv=9, cup=.22, thick=.030, tip=1.7, density=.8); part(s, 'star4'); CAPE.append((s.name, 'chest', b, d, .55, None))
HO = DC-AX*.035; HQ = qfromto((0, 1, 0), AX); hr = ring_tube('haloring', (0, 0, 0), .462, .021, 36, 4, density=.5); hr.v = HO+qrot(HQ, hr.v); hr.n = qrot(HQ, hr.n) if hr.n is not None else None; part(hr, 'star4to4')
for i in range(12): a = np.pi/2+(i+.5)*np.pi/6; o = DX*np.cos(a)+DY*np.sin(a); part(G.tube(f'ray{i:02d}', [HO+o*.440, HO+o*.49, HO+o*(.62 if i % 2 else .56)], [(0, .016), (.4, .040), (1, .004)], 4, 3, density=.4), 'star4to4')
SC, SA = V(.255, 1.215, -.050), U((-.92, -.02, .36)); SB = V(.05, .43, -.09)
part(G.tube('sunstem', [SB, V(.19, .64, -.24), V(.33, .92, -.20), SC-SA*.09], [(0, .058), (.5, .046), (1, .050)], 7, 12, density=.6), 'star5'); flower('sun', SC, SA, .285, .205, .092, 14, 'star5', 30, 1.14, 6)

shapes = [body, *eyes, dish, lamp, *petals, *inner, *sep, *dress, *fringe, tuft, *arms, *hands, *star]; print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ joints and weights
at = lambda t: stem.at(np.array([t]))[0]
J = [K.joint('root'), K.joint('aim', 'root', V(0, .09, 0)), K.joint('hips', 'aim', V(0, .13, 0)), K.joint('waist', 'hips', V(0, .30, 0)), K.joint('chest', 'waist', V(0, .40, 0), tip=V(0, .5, 0)), K.joint('head', 'chest', V(-.02, .475, .01), tip=HEAD+V(0, .1, 0)),
     K.joint('stalk', 'chest', V(.012, .545, -.045), tip=DC), K.joint('dish', 'stalk', DC-AX*.075, dir=AX, tip=DC+DY*.35), K.joint('lamp', 'dish', DC+AX*.02, dir=AX)]
J += E[0].joints('head')+E[1].joints('head')
J += [K.joint('lens', 'chest', V(.05, .30, .02), tip=LC), K.joint('bigstem', 'chest', SB, tip=SC), K.joint('bigsun', 'bigstem', SC-SA*.09, dir=SA, tip=SC+V(0, .4, 0))]
for i, (pc, pa) in enumerate(PAL): J.append(K.joint(f'pal{i}', 'root', PB[i], tip=pc))
# 64 joints at most: the cape moves in two halves
for n, par, b, d, L, up in LJ+CAPE[1:3]: J.append(K.joint(n, par, b, dir=d, tip=b+d*L*.7, up=(0, 1, 0) if up is None else up))
for s in 'RL': J += [K.joint('arm1'+s, 'chest', SH[s], tip=EL[s]), K.joint('arm2'+s, 'arm1'+s, EL[s], tip=REST[s]), K.joint('hand'+s, 'arm2'+s, REST[s])]
print(f'[rig] {len(J)} joints')
K.segments(body, dict(hips=(V(0, .10, 0), V(0, .24, 0), .12), waist=(V(0, .31, 0), V(0, .36, 0), .08), chest=(V(0, .41, 0), V(0, .47, 0), .075), head=(HEAD+V(0, -.03, 0), HEAD+V(0, .05, 0), .13), stalk=(at(.66), at(.90), .05), dish=(DC-AX*.085, DC-AX*.05, .07)), power=5)
y = body.v[:, 1]; f = K.smooth(.18, .05, y); body.W = {k: w*(1-f) for k, w in body.W.items()}; body.W['root'] = f
FC.weights(*E)
for x in [dish, lamp]: K.rigid(x, x.name)
for x in sep: K.rigid(x, 'dish')
for x in petals+inner: K.rigid(x, x.name)
for x in dress+fringe: K.along(x, [[l[1] for l in LJ if l[0] == x.name][0], x.name], [0, .10], .10)
K.rigid(tuft, 'head')
for x in star:
    n = x.name
    if n == 'lensarm': K.along(x, ['chest', 'lens'], [0, .06], .12)
    elif n == 'sunstem': K.along(x, ['chest', 'bigstem', 'bigsun'], [0, .06, .90], .12)
    elif n.startswith('pals'): K.along(x, ['root', 'pal'+n[-1]], [0, .10], .20)
    elif n.startswith('cape'): K.along(x, ['chest', 'cape2' if n[-1] in '24' else 'cape1'], [0, .08], .10)
    else: K.rigid(x, 'lens' if n[0] == 'l' else 'bigsun' if n.startswith('sun') else 'dish' if n[0] in 'hr' else 'pal'+n[-1] if n.startswith('pall') else 'pal'+n[3])
for a, h, s in zip(arms, hands, 'RL'): K.along(a, ['chest', 'arm1'+s, 'arm2'+s, 'hand'+s], [0, .13, .56, .97], .07); K.rigid(h, 'hand'+s)

# ------------------------------------------------------------------ paint
G.atlas(shapes); G.occlusion(shapes, 48, .30, [['dish', 'lamp', 'inner*', 'petal*', 'sepal?'], ['skirt?'], ['frill?'], ['arm?', 'hand?'], ['lid?', 'low?'], ['lens*', 'lspoke?', 'lcrown?'], ['pal0*', 'pals0', 'pall0'], ['pal1*', 'pals1', 'pall1'], ['cape?'], ['haloring', 'ray*'], ['sun*']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
m = c.sel('body'); h = m.P[:, 1]; g = C.ramp(h, [(0, '#5b4a2e'), (.09, '#6d6236'), (.20, '#4a8c40'), (.40, '#74b850'), (.50, '#9ccf66'), (.70, '#7fc255'), (.86, '#5aa347')]); hm = C.step(.03, -.012, G.ellipsoid(np.stack([m.fx, m.fy, m.fz], 1), (0, .012, 0), (.132, .128, .122)))*C.step(.0, .05, m.fz+.02)
face = C.ramp(m.fy, [(-.13, '#e3d58e'), (-.03, '#f5e7b4'), (.12, '#fdf3cf')]); fmask = C.step(1.06, .86, np.hypot(m.fx/.112, (m.fy+.006)/.112))*(m.fz > .02); g = C.mix(g, C.lin('#c4e08a'), .75*hm); g = C.mix(g, face, fmask)
ck = sum(np.exp(-(((m.fx-s*.088)/.026)**2+((m.fy+.050)/.017)**2)) for s in (-1, 1))*(m.fz > 0); g = C.mix(g, C.lin('#f2795a'), .60*ck); br = np.max([np.maximum(stroke(m.fx, m.fy, (s*.036, .095), (s*.064, .096), .0066), stroke(m.fx, m.fy, (s*.064, .096), (s*.100, .078), .0066, .004)) for s in (-1, 1)], 0)*(m.fz > 0); g = C.mix(g, C.lin('#a8823a'), .80*br); m.col = tint_ao(g, m.ao, .9); m.rough = .46+.30*C.step(.16, .05, h)+.06*fmask; m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', skin='#fbefc8', light=(-.24, .26, .24), shape=lambda o, y: y-(-.90+.36*(1-np.clip(np.abs(o+.05)/.95, 0, 1)**2))); FC.paint_lids(c, 'R', 'L', skin='#f8ebbd')
m = c.sel('dish'); r = m.r; nn = np.arange(74, 330); sr = .0127*np.sqrt(nn); sa = nn*np.pi*(3-5**.5); sx, sy = sr*np.cos(sa), sr*np.sin(sa); d2 = np.concatenate([((m.lx[j:j+4000, None]-sx)**2+(m.ly[j:j+4000, None]-sy)**2).min(1) for j in range(0, m.n, 4000)])   # real sunflower seed spiral
sd = C.step(.0118, .0068, np.sqrt(d2)); ring = C.step(.104, .116, r)*C.step(.238, .230, r)*(m.front > .5)
g = C.ramp(r, [(0, '#c07a28'), (.085, '#d08c30'), (.105, '#f3cf74'), (.125, '#e9b04a'), (.165, '#b8742a'), (.215, '#8a4e20'), (.236, '#c98a30'), (.25, '#f4c14a')]); g = C.mix(g, C.lin('#ffd97a'), .75*sd*ring*C.step(.245, .12, r)+.12*sd*ring); g = C.mix(g, C.lin('#5e3116'), .55*(1-sd)*ring)
g = np.where((m.front > .5)[:, None], g, C.ramp(r, [(0, '#5aa347'), (.16, '#6fb44c'), (.24, '#b9a63e'), (.262, '#f4c14a')])); m.col = tint_ao(g, m.ao, .8); m.height = .0045*sd*ring; m.rough = .30+.22*ring+.10*(m.front < .5); m.metal = .0; m.glow = C.lin('#ffd772')*(.75*sd*ring*C.step(.23, .13, r))[:, None]; m.put()
m = c.sel('lamp'); r = m.r; th = np.arctan2(m.ly, m.lx); fl = .5+.5*np.cos(12*th); ins = (m.front > .5)*C.step(.084, .076, r); g = C.ramp(r, [(0, '#fffbe6'), (.030, '#fff0b4'), (.058, '#ffd257'), (.078, '#f3a52c'), (.090, '#ffd45c'), (.101, '#e09a2a')]); g = C.mix(g, C.lin('#fff6cf'), .45*fl*ins*C.step(.02, .05, r))
m.col = tint_ao(g, m.ao, .35); m.height = .0030*fl*ins*C.step(.015, .05, r); m.rough = .24; m.glow = C.lin('#ffe39a')*(ins*(1.0-.55*C.step(.02, .08, r))+.10)[:, None]; m.put()
def petal(pat, a, b, e, back, glow=.0):
    m = c.sel(pat); s, t = m.s, m.t; g = C.ramp(t, [(0, a), (.32, b), (1, e)]); stripe = C.step(.35, .0, np.abs(np.abs(s)-.42)/.42)*C.step(1, .2, t)*(m.side > .5); mid = C.step(.14, .02, np.abs(s))*C.step(1, .75, t); g = C.mix(g, C.lin(a), .22*stripe+.35*mid); g = C.mix(g, C.lin(e), .55*C.step(.62, 1, np.abs(s)))
    m.col = tint_ao(np.where((m.side > .5)[:, None], g, C.mix(g, C.lin(back), .55)), m.ao); m.height = -.0018*mid+.0010*stripe; m.rough = .44; m.glow = C.lin('#ffcf66')*(.5*mid*C.step(0, .15, t)*(m.side > .5))[:, None]; m.put()
petal('petal*', '#dc7a1c', '#f4b32c', '#ffe07a', '#e0a53a'); petal('inner*', '#e58e22', '#f9c845', '#fff0b0', '#e6ae45'); petal('frill?', '#e08a22', '#f6bf45', '#fff0c0', '#c98a24')
paint_leaf(c, 'sepal?', '#3b8641', '#6fb44c', '#c4e27a'); paint_leaf(c, 'skirt?', '#2f6b3c', '#56a046', '#c0de78', 5); paint_leaf(c, 'fringe?', '#4c9a41', '#93d259', '#e3f0a0', 3)
m = c.sel('tuft'); m.col = tint_ao(C.ramp(m.t, [(0, '#6fb44c'), (.55, '#a9d667'), (1, '#f0cf58')]), m.ao); m.rough = .42; m.put()
m = c.sel('armR', 'armL'); m.col = tint_ao(C.ramp(m.t, [(0, '#5aa347'), (1, '#9ccf66')]), m.ao); m.rough = .44; m.put(); m = c.sel('handR', 'handL'); m.col = tint_ao(C.ramp(m.N[:, 1], [(-1, '#86c456'), (1, '#c4e08a')]), m.ao); m.rough = .44; m.put()
# ---- star parts
petal('sunP*', '#d9731a', '#f6b02a', '#ffe388', '#e0a53a', .1); petal('pal?P*', '#e58e22', '#fbd04e', '#fff3bd', '#e6ae45'); petal('cape?', '#e8952a', '#f9cf62', '#fff4cc', '#7fb24c')
paint_leaf(c, 'lcrown?', '#4c9a41', '#93d259', '#e3f0a0', 3); paint_leaf(c, 'pall?', '#3b8641', '#6fb44c', '#c4e27a', 3)
m = c.sel('lensarm', 'pals?', 'sunstem'); m.col = tint_ao(C.ramp(m.t, [(0, '#4a8c40'), (.6, '#7fc255'), (1, '#a9d667')]), m.ao); m.rough = .44; m.put()
m = c.sel('lensring', 'lspoke?', 'haloring', 'ray*'); m.col = tint_ao(C.ramp(m.N[:, 1]*.5+.5, [(0, '#c97a22'), (.5, '#f0b23a'), (1, '#ffe28a')]), m.ao); m.rough = .30; m.glow = np.tile(C.lin('#ffcf66')*.22, (m.n, 1)); m.put()
m = c.sel('lens'); r = np.linalg.norm(m.P-LC, axis=1)/.078; m.col = C.ramp(r, [(0, '#fffbe0'), (.5, '#e6f08a'), (1, '#9ccf4e')]); m.rough = .12; m.glow = C.lin('#e8f59a')*(.75-.45*np.clip(r, 0, 1))[:, None]; m.put()
m = c.sel('sunD'); q = m.P-SC; sr_ = U(np.cross((0, 1, 0), SA)); x, y = q @ sr_, q @ np.cross(SA, sr_); r = np.hypot(x, y)/.285; f = (m.front > .5)*1.; nn = np.arange(8, 210); a = nn*np.pi*(3-5**.5); sr = .285*.93*np.sqrt(nn/210); d2 = np.concatenate([((x[j:j+4000, None]-sr*np.cos(a))**2+(y[j:j+4000, None]-sr*np.sin(a))**2).min(1) for j in range(0, m.n, 4000)]) if m.n else r
sd = C.step(.0125, .0065, np.sqrt(d2))*f*C.step(.98, .90, r); g = C.ramp(r, [(0, '#ffe9a0'), (.30, '#f3b13c'), (.62, '#b06a24'), (.88, '#8a4e20'), (1, '#e0a038')]); g = C.mix(g, C.lin('#ffdf8a'), .7*sd); g = C.mix(g, C.lin('#5e3116'), .40*(1-sd)*f*C.step(.25, .5, r)*C.step(.98, .9, r)); g = np.where(f[:, None] > .5, g, C.lin('#6fb44c')); m.col = tint_ao(g, m.ao, .8); m.height = .004*sd; m.rough = .42; m.glow = C.lin('#ffd772')*((.6*sd+.55*C.step(.40, .0, r))*f)[:, None]; m.put()
for i, (pc, pa) in enumerate(PAL):                                                                        # small content faces: shut eyes and red cheeks
    m = c.sel(f'pal{i}D'); q = (m.P-pc)/.088; x, y = q @ PF[i][0], q @ PF[i][1]; f = (m.front > .5)*1.; g = C.ramp(np.hypot(x, y), [(0, '#f8e2a0'), (.7, '#edc266'), (1, '#c98636')])
    ey = np.max([np.maximum(stroke(x, y, (k*.18, .02), (k*.34, .16), .075), stroke(x, y, (k*.34, .16), (k*.50, .02), .075)) for k in (-1, 1)]+[np.maximum(stroke(x, y, (-.10, -.20), (0, -.27), .055), stroke(x, y, (0, -.27), (.10, -.20), .055))], 0)*f; ck = sum(np.exp(-(((x-k*.52)/.15)**2+((y+.17)/.11)**2)) for k in (-1, 1))*f
    g = C.mix(g, C.lin('#f2795a'), .6*ck); g = C.mix(g, C.lin('#3a1e14'), .95*ey); g = np.where(f[:, None] > .5, g, C.lin('#6fb44c')); m.col = tint_ao(g, m.ao, .7); m.rough = .46; m.put()
TEX = os.path.join(tex_dir(), 'classic-sunflower'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

import sunflower_moves as mv
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'classic-sunflower.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')],
          mv.clips(J, dict(rest=REST, rimR=dp(.268, np.radians(205), .085), rimL=dp(.268, np.radians(-25), .085), lamp=DC+AX*.052, ax=AX)), dict(muzzle=('lamp', DC+AX*.13), hand=('handR', REST['R']), head=('dish', DC+DY*.46), center=('waist', V(0, .5, 0)), muzzle_star5=('bigsun', SC+SA*.10), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
