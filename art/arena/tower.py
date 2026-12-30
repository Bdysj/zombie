"""Crystal towers: carved stone, gold edges, floating crystal, no face. One file per side, 3.0 m high; side towers use it at 0.77.
blender --background --factory-startup --python art/arena/tower.py -- plants|zombies"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), os.path.join(ROOT, 'art', 'plants'), HERE]
import numpy as np
from artkit import geo as G, paint as C, glb
from artkit.glb import qrot, qaxis, qfromto
from common import tint_ao, tex_dir
from solids import *
SIDE = sys.argv[-1]; PL = SIDE == 'plants'; t0 = time.time(); BREAK = 1.12; CY = 2.40; rng = np.random.default_rng(7 if PL else 11)
pol = lambda a, r, y: V(np.cos(np.radians(a))*r, y, np.sin(np.radians(a))*r)                            # 90 = towards the camera
FRONT = 1                                                                                               # face index that looks at the camera


def lean(s, a, k):
    """tilts a standing piece towards the axis"""
    s.v = s.v-pol(a, 1, 0)*(np.maximum(s.v[:, 1:2]-.12, 0)*k); s.n = flat_normals(s.v, s.t); return s


def jag(y0, depth):
    def f(v):
        v = v.copy(); k = v[:, 1] > y0-.012; a = np.arctan2(v[:, 2], v[:, 0]); r = np.hypot(v[:, 0], v[:, 2]); v[k, 1] -= depth*(.5+.5*np.sin(a[k]*3+1.)*np.cos(a[k]*2+.4))*np.clip(r[k]/.2, 0, 1); return v
    return f


base, top, crack0, crack1, halo, crystal, shards = [], [], [], [], [], [], []
if PL:
    P0 = [(.80, 0), (.80, .11), (.71, .13), (.71, .24), (.61, .26), (.61, .36), (.52, .40), (.455, .60), (.40, .88), (.375, BREAK)]; P1 = [(.385, 1.02), (.355, 1.30), (.35, 1.44), (.43, 1.58), (.53, 1.66), (.53, 1.77), (.44, 1.79), (.40, 1.73)]
    base += [prism('stone0', chamfer(P0, .016), warp=jag(BREAK, .10)), prism('gold0', chamfer([(.60, .335), (.628, .335), (.628, .385), (.56, .40)], .01), cap=False)]
    top += [prism('stone1', chamfer(P1, .014)), prism('gold1', chamfer([(.37, .99), (.425, .99), (.415, 1.07), (.36, 1.09)], .012), cap=False), prism('gold2', chamfer([(.35, 1.40), (.392, 1.41), (.392, 1.46), (.35, 1.48)], .01), cap=False), prism('gold3', chamfer([(.50, 1.685), (.556, 1.69), (.556, 1.745), (.50, 1.75)], .01), cap=False)]
    for i in range(6):
        a = i*60; p = pol(a, .565, .13); base += [lean(q, a, .22) for q in (block(f'butt{i}', (.22, .52, .15), p, -a, .02, top=.70), block(f'goldcap{i}', (.175, .055, .13), p+V(0, .52, 0), -a, .014))]
        q = [pol(a+30, r, y) for r, y in ((.36, 1.74), (.60, 1.93), (.685, 2.20), (.60, 2.50), (.475, 2.74))]; o = pol(a+30, 1, 0); top.append(G.leaf(f'petal{i}', q, G.petal_width(.205, .55, .40), up=o+V(0, .1, 0), nu=4, nv=8, thick=.045, cup=-.34, tip=1.9, edge=6., tipthick=.6))
        q = [pol(a, r, y) for r, y in ((.42, 1.72), (.60, 1.80), (.68, 1.96), (.70, 2.12))]; top.append(G.leaf(f'inner{i}', q, G.petal_width(.115, .55, .45), up=pol(a, 1, .2), nu=2, nv=5, thick=.035, cup=-.3, tip=1.4, edge=6., tipthick=.6))
    vine = [pol(150-u*330, .80-.40*u**.75, .10+.92*u**1.15) for u in np.linspace(0, 1, 9)]; base.append(G.tube('vine', vine, [(0, .058), (.5, .040), (1, .014)], 5, 22))
    for i, u in enumerate((.16, .36, .52, .70, .9)): a = 150-u*330; b = pol(a, .80-.40*u**.75+.02, .12+.92*u**1.15); d = pol(a-30*(-1)**i, .8, .55); base.append(G.leaf(f'vleaf{i}', [b, b+d*.09, b+d*.17, b+d*.21-V(0, .02, 0)], [(0, .02), (.35, .058), (.7, .044), (1, .008)], up=pol(a, .8, .6), nu=2, nv=4, thick=.016, cup=.2))
    halo.append(ring('goldhalo', (0, 2.33, 0), .80, .027, U((.10, 1, .16)), 30, 5)); beads = 3
    big = gem('crystal', 8, [(.150, -.27, 0), (.270, .02, .5), (.185, .31, 0)], (0, .60, 0), (0, -.47, 0), (0, CY, 0), .02, 3)
else:
    P0 = [(.80, 0), (.76, .13), (.67, .14), (.63, .27), (.55, .28), (.52, .40), (.46, .44), (.415, .62), (.36, .88), (.335, BREAK)]; P1 = [(.345, 1.02), (.315, 1.28), (.325, 1.42), (.44, 1.60), (.52, 1.70), (.52, 1.80), (.42, 1.81), (.37, 1.74)]
    base += [prism('stone0', chamfer(P0, .012), warp=jag(BREAK, .11)), prism('gold0', chamfer([(.50, .385), (.545, .39), (.535, .43), (.45, .445)], .01), cap=False)]
    top += [prism('stone1', chamfer(P1, .011)), prism('gold1', chamfer([(.33, .99), (.385, .99), (.372, 1.07), (.32, 1.09)], .012), cap=False), prism('gold2', chamfer([(.31, 1.39), (.362, 1.40), (.368, 1.45), (.32, 1.47)], .01), cap=False), prism('gold3', chamfer([(.49, 1.715), (.545, 1.72), (.545, 1.765), (.49, 1.77)], .01), cap=False)]
    for i in range(6):
        a = i*60; q = [pol(a, r, y) for r, y in ((.60, .10), (.72, .20), (.735, .36), (.68, .55))]; base.append(G.tube(f'spike{i}', q, [(0, .075), (.45, .058), (1, .004)], 5, 6)); p = pol(a, .52, .14); base += [lean(q, a, .20) for q in (block(f'butt{i}', (.21, .66, .12), p, -a, .014, top=.52), block(f'goldcap{i}', (.13, .045, .09), p+V(0, .66, 0), -a, .012))]
        if i % 2: top.append(block(f'merlon{i}', (.14, .17, .20), pol(a+30, .42, 1.78), -a-30, .014, top=.8))
        q = [pol(a, r, y) for r, y in ((.43, 1.70), (.66, 1.95), (.735, 2.30), (.61, 2.66), (.40, 2.90))]; top.append(G.tube(f'claw{i}', q, [(0, .098), (.22, .082), (.6, .058), (.9, .022), (1, .003)], 6, 8)); top.append(ring(f'goldcuff{i}', pol(a, .60, 1.875), .082, .020, U(pol(a, .7, .8)), 8, 4))
    halo += [ring('goldhalo0', (0, 2.36, 0), .84, .034, U((.12, 1, .2)), 16, 5, a0=.35, a1=2.75, taper=True), ring('goldhalo1', (0, 2.36, 0), .84, .034, U((.12, 1, .2)), 16, 5, a0=.35+np.pi, a1=2.75+np.pi, taper=True)]; beads = 2
    big = gem('crystal', 7, [(.120, -.30, 0), (.262, -.03, .5), (.190, .28, 0)], (.03, .60, 0), (0, -.50, 0), (0, CY, 0), .07, 5)
crystal.append(big)
for i in range(3): a = i*120+20; crystal.append(gem(f'crystal_s{i}', 4, [(.052, 0, 0)], (0, .125, 0), (0, -.085, 0), pol(a, .385, CY-.10+.13*i), .05, 20+i))
for i in range(beads): a = i*360/beads+90; q = qfromto((0, 1, 0), U((.10, 1, .16) if PL else (.12, 1, .2))); halo.append(gem(f'crystal_h{i}', 4, [(.062, 0, 0)], (0, .10, 0), (0, -.10, 0), V(0, 2.33 if PL else 2.36, 0)+qrot(q, pol(a if PL else a+0, .80 if PL else .84, 0)), 0, 40+i))
for i in range(5): shards.append(gem(f'shard{i}', 5, [(.13, -.05, 0), (.115, .06, .0)], (.01, .10, 0), (0, -.09, .01), pol(i*72+30, .27, 1.30+.10*i), .22, 60+i))
for i in range(3): shards.append(gem(f'crystal_x{i}', 4, [(.075, -.02, 0)], (.02, .20, 0), (0, -.13, 0), pol(i*120+80, .12, CY-.15+.16*i), .18, 80+i))
NP = lambda prof, y: np.interp(y, [q[1] for q in prof], [q[0] for q in prof])
def crack(name, prof, face, pts, w):
    """strip lying on a face, a bit above the stone"""
    m = np.radians(face*60+30); o, s = V(np.cos(m), 0, np.sin(m)), V(-np.sin(m), 0, np.cos(m)); n = len(pts); P, UVs = [], []
    for i, (u, y) in enumerate(pts):
        a, b = np.array(pts[max(i-1, 0)]), np.array(pts[min(i+1, n-1)]); d = U(np.array([*(b-a), 0])); wd = w*np.sin(np.pi*(i+.45)/(n-.1))**.7
        for k in (-1, 1): q = np.array([u, y])+np.array([-d[1], d[0]])*k*wd; P.append(o*(NP(prof, q[1])*np.cos(np.pi/6)+.007)+s*q[0]+V(0, q[1], 0)); UVs.append((k*w*2, i*.05))
    t = []; [t.extend([(2*i, 2*i+1, 2*i+3), (2*i, 2*i+3, 2*i+2)]) for i in range(n-1)]; v = np.array(P); t = np.array(t)
    if (np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]) @ o).sum() < 0: t = t[:, ::-1]
    return G.Shape(name, v, t, np.repeat(o[None], len(v), 0), np.array(UVs), dict(c=np.tile([-1., 1.], n)))
crack0 += [crack('crack_a', P0, 1, [(.05, 1.0), (-.03, .92), (.045, .82), (-.02, .73), (.07, .62), (.03, .52)], .022), crack('crack_b', P0, 1, [(.045, .82), (.11, .77), (.13, .69)], .014), crack('crack_c', P0, 0, [(-.04, .98), (.03, .86), (-.05, .75), (.0, .62)], .018), crack('crack_d', P0, 2, [(.03, .9), (-.05, .8), (.02, .68), (-.06, .56)], .018)]
crack1 += [crack('crack_e', P1, 1, [(-.02, 1.55), (.05, 1.42), (-.03, 1.31), (.04, 1.20), (.0, 1.10)], .020), crack('crack_f', P1, 0, [(.02, 1.40), (-.05, 1.28), (.03, 1.15)], .015), crack('crack_g', P1, 2, [(-.03, 1.45), (.03, 1.30), (-.02, 1.16)], .015)]
for g in (crystal, halo, shards):
    for s in g: s.mat = 1 if s.name.startswith('crystal') else 0
ALL = base+top+crack0+crack1+halo+crystal+shards
for s in ALL: s.density = {'crystal': 1.6}.get(s.name, 1.3 if s.name.startswith('stone') else .8 if not s.name.startswith(('shard', 'crack')) else .5)
print('[geo]', {k: sum(len(s.t) for s in g) for k, g in dict(base=base, top=top, crack=crack0+crack1, halo=halo, crystal=crystal, shards=shards).items()}, sum(len(s.t) for s in ALL))
G.atlas(ALL, .003); G.occlusion(ALL, 48, .5, [['crack*'], ['goldhalo*'], ['crystal*'], ['shard*']]); print(f'[ao] {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ paint
c = C.Canvas(ALL, 1024); H = lambda *a: np.modf(np.abs(np.sin(sum(np.asarray(x, float)*k for x, k in zip(a, (12.9898, 78.233, 37.719))))*43758.5453))[0]
STONE = dict(plants=('#565648', '#8f8c78', '#b7b29a', '#d9d4ba', '#3c4236'), zombies=('#26222f', '#474256', '#5d566e', '#857c9a', '#15121c'))[SIDE]; GOLD = dict(plants=('#8a5a1c', '#d59a34', '#ffdf8a'), zombies=('#5c3520', '#b0713a', '#f0b878'))[SIDE]; GLOW = C.lin('#38f0a0' if PL else '#a45cff'); HOT = C.lin('#d8ffe6' if PL else '#eedcff'); GROW = ('#1f6b48', '#3fae6c', '#bdf0a8')


def stone(name, prof, y0, y1):
    m = c.sel(name); f, u, d = facing(m.P); y = m.P[:, 1]; half = d*np.tan(np.pi/6); wall = C.step(.55, .30, np.abs(m.N[:, 1])); h = .148; row = np.floor(y/h); w = .30+.0*d; off = (row % 2)*.15+.03*np.sin(row*2.1); q = (u+off)/w; col = np.floor(q)
    n = C.fbm(m.P+3, 7, 3, 2); jy = np.minimum(y-row*h, (row+1)*h-y); jx = np.minimum(q-col, col+1-q)*w; nearc = half-np.abs(u); jx = np.where(nearc < .05, 9, jx); j = np.minimum(jy, jx)+.006*(n-.5); joint = C.step(.0115, .003, j)*wall
    tone = (H(row, col, f)-.5)*.34*wall; ledge = C.step(.35, .7, m.N[:, 1]); g = C.ramp(np.clip((y-y0)/(y1-y0), 0, 1)*.55+.22+tone+.30*(n-.5), [(0, STONE[0]), (.35, STONE[1]), (.7, STONE[2]), (1, STONE[3])])
    rho = d/np.cos(np.pi/6); e = np.min([np.hypot(rho-r, y-yy) for r, yy in prof[1:-1]], 0); wear = np.maximum(C.step(.030, .006, nearc+.012*(n-.5))*wall, C.step(.030, .006, e+.012*(n-.5))); g = C.mix(g, C.lin(STONE[3]), .55*wear); g = C.mix(g, C.lin(STONE[4]), .80*joint)
    dirt = C.step(.62, .40, n+.35*np.clip(m.ao-.4, 0, 1)); g = C.mix(g, C.lin(STONE[0]), .35*dirt); grime = C.step(.34, .02, y); g = C.mix(g, C.lin('#4a5a34' if PL else '#1b1824'), .62*grime*C.step(.35, .6, C.fbm(m.P+9, 9, 3, 7)+.25))
    if PL: moss = C.step(.52, .62, C.fbm(m.P+1, 6, 3, 17)+.16*ledge-.20*C.step(.1, .9, y)); g = C.mix(g, C.ramp(C.fbm(m.P, 22, 2, 5), [(.3, '#3f6e34'), (.7, '#7da84a')]), moss*.9*(ledge*.8+.35))
    else: g = C.mix(g, C.lin('#6a4aa0'), .22*C.step(.55, .75, C.fbm(m.P+4, 5, 3, 23)))
    m.height = -.010*joint+.0025*(n-.5)+.004*(H(row, col, f+3)-.5)*wall*(1-joint); m.glow = np.zeros((m.n, 3)); m.metal = np.zeros(m.n)
    return m, g, f, u, y, n, wall


def niche(g, m, u, y, w, lo, hi, on):
    """carved lancet with a gold frame and a leaf or flame of light in it"""
    t = np.clip((y-lo)/(hi-lo), 0, 1); spring = .62; ww = np.where(t < spring, w, w*np.sqrt(np.clip(1-((t-spring)/(1-spring))**2, 0, 1))**(1. if PL else 1.7)); d = np.where((y > lo) & (y < hi), ww-np.abs(u), -1.); d = np.minimum(d, np.minimum(y-lo, hi-y)); ins = C.step(.0, .006, d)*on; fr = C.step(-.026, -.020, d)*(1-C.step(-.004, .002, d))*on*(np.abs(u) < w+.03)*(y > lo-.026)*(y < hi+.026)
    g = C.mix(g, C.lin('#1c2a22' if PL else '#0f0c16'), .92*ins); mid = (lo+hi)/2-.01; r = (hi-lo)*.36; k = np.clip((y-mid)/r, -1, 1); leaf = w*(.56 if PL else .30)*np.sqrt(np.clip(1-k*k, 0, 1))*(1-.28*k); q = C.step(.004, -.006, np.abs(u)-leaf)*(np.abs(y-mid) < r)*on; g = C.mix(g, C.mix(GLOW*.55, HOT, .5*C.step(.6, 0, np.abs(u)/np.maximum(leaf, .005))), q)
    m.height = m.height-.022*ins+.010*fr+.012*q; m.glow = m.glow+GLOW*(.95*q+.10*ins)[:, None]; return g, fr
def finish(m, g, gold=0, rough=.80):
    if np.any(gold): g = C.mix(g, C.lin(GOLD[1]), gold)
    m.col = tint_ao(g, m.ao, .95); m.rough = rough-.42*gold; m.metal = .55*gold*np.ones(m.n); m.put()


m, g, f, u, y, n, wall = stone('stone0', P0, 0, 2.0); on = (f == FRONT)*wall; g, fr = niche(g, m, u, y, .098, .53, .90, on); line = (np.abs(u) < .010)*(y > .56)*(y < .92)*wall*(f != FRONT); finish(m, g, np.maximum(fr, .9*line)); print('stone0')
m, g, f, u, y, n, wall = stone('stone1', P1, .2, 2.0); on = (f == FRONT)*wall*(y < 1.45); k = (y-1.24)/.085; q = on*C.step(.004, -.004, np.abs(u)-.040*np.sqrt(np.clip(1-k*k, 0, 1))*(1-.3*k)); g = C.mix(g, C.mix(GLOW*.5, HOT, .35), q); m.glow = m.glow+GLOW*(.9*q)[:, None]; inside = C.step(.41, .38, np.hypot(m.P[:, 0], m.P[:, 2]))*(m.P[:, 1] > 1.70); g = C.mix(g, C.lin('#1d3a2e' if PL else '#1a1028'), .8*inside); m.glow = m.glow+GLOW*(.22*inside)[:, None]; finish(m, g)
for q in ['butt*']+([] if PL else ['merlon*']):
    m = c.sel(q); n = C.fbm(m.P+2, 9, 3, 3); g = C.ramp(m.P[:, 1]*.55+.25+.5*(n-.5)+.25*C.step(.3, .8, m.N[:, 1]), [(0, STONE[0]), (.35, STONE[1]), (.75, STONE[2]), (1, STONE[3])]); m.height = .003*n; finish(m, g)
m = c.sel('gold*'); n = C.fbm(m.P+5, 11, 3, 9); up = np.clip(m.N[:, 1]*.5+.5, 0, 1); g = C.ramp(.25+.55*up+.5*(n-.5), [(0, GOLD[0]), (.5, GOLD[1]), (1, GOLD[2])]); m.col = tint_ao(g, m.ao, .8); m.rough = .34+.18*(1-n); m.metal = np.full(m.n, .55); m.height = .0015*n; m.put()
if PL:
    m = c.sel('petal*', 'inner*'); s, t = m.s, m.t; out = m.side > .5; g = C.ramp(t, [(0, '#0f4a38'), (.45, '#1f7d55'), (.85, '#4fb77c'), (1, '#7fd99a')]); mid = C.step(.13, .02, np.abs(s))*C.step(1, .8, t); v = C.veins(s, t, 5, width=.06)*out; g = C.mix(g, C.lin('#c9f7c0'), .42*v); g = np.where(out[:, None], g, C.mix(g, C.lin('#6fd0a0'), .35)); rim = C.step(.80, .90, np.abs(s))+C.step(.955, .975, t); rim = np.clip(rim, 0, 1); g = C.mix(g, C.lin(GOLD[1]), rim); m.col = tint_ao(g, m.ao, .9); m.height = .004*rim+.0022*v; m.rough = .36-.02*rim; m.metal = .5*rim; m.glow = GLOW*(.40*v*(1-rim)+.10*(~out)*(1-rim))[:, None]; m.put()
    m = c.sel('vine'); g = C.ramp(m.t, [(0, '#5a4a2c'), (.4, '#5f7a38'), (1, '#86b84c')]); tw = np.abs(np.sin(np.pi*(m.s*3+m.t*16))); m.col = tint_ao(C.mix(g, C.lin('#3a3a20'), .35*C.step(.3, .05, tw)), m.ao); m.height = .004*tw; m.rough = .7; m.put()
    m = c.sel('vleaf*'); m.col = tint_ao(C.mix(C.ramp(m.t, [(0, '#3f8a40'), (1, '#8fcc56')]), C.lin('#d6ec96'), .5*C.step(.16, .03, np.abs(m.s))), m.ao); m.rough = .45; m.put()
else:
    m = c.sel('spike*', 'claw*'); g = C.ramp(m.t, [(0, '#2a2534'), (.4, '#3c3549'), (.85, '#6d6284'), (1, '#b9a8d6')]); n = C.fbm(m.P+6, 12, 3, 8); r = np.abs(np.sin(m.t*26+3*n)); m.col = tint_ao(C.mix(C.mix(g, C.lin('#17131f'), .30*C.step(.35, .1, r)), C.lin('#8d7cb4'), .25*C.step(.6, .8, n)), m.ao); m.height = .004*r; m.rough = .46; m.put()
for k, w in (('crystal*', 1.),):
    m = c.sel(k); P = m.P; n = C.fbm(P*[1, .55, 1]+2, 6, 3, 31); up = np.clip(m.N[:, 1]*.5+.5, 0, 1); f = m.facet; deep, mid, lite = (('#03382f', '#0fa374', '#8ff5c0') if PL else ('#22095c', '#7a32dc', '#cfa8ff')); x = -.02+.52*f+.34*up+.50*(n-.5); g = C.ramp(np.clip(x, 0, 1), [(0, deep), (.5, mid), (1, lite)])
    vein = C.step(.045, .005, np.abs(np.modf(np.abs(P[:, 1]*3.1+P[:, 0]*2.2-P[:, 2]*1.4+.6*n+f*3))[0]-.5))
    g = C.mix(g, C.lin(lite), .55*vein); m.col = g; m.rough = np.full(m.n, .10); m.glow = C.mix(g, HOT, .25*vein)*(.34+.50*vein)[:, None]; m.put()
m = c.sel('shard*'); n = C.fbm(m.P+2, 9, 3, 3); m.col = C.ramp(.3+.5*m.facet+.4*(n-.5), [(0, STONE[0]), (.5, STONE[1]), (1, STONE[3])]); m.rough = .82; m.height = .003*n; m.put()
m = c.sel('crack*'); k = np.abs(m.c); m.col = C.mix(C.lin('#0c0a10'), GLOW, C.step(.62, .25, k)); m.glow = C.mix(GLOW, HOT, .5*C.step(.3, 0, k))*(1.0*C.step(.60, .25, k))[:, None]; m.rough = .7; m.put()
TEX = os.path.join(tex_dir(), 'tower-'+SIDE); c.save(TEX, .9); print(f'[paint] {time.time()-t0:.0f}s')
M = lambda n: glb.Material(n, TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')
nodes = [dict(name='base', shapes=base), dict(name='crack_0', parent='base', shapes=crack0), dict(name='top', pos=(0, BREAK, 0), shapes=top), dict(name='crack_1', parent='top', pos=(0, BREAK, 0), shapes=crack1), dict(name='halo', pos=(0, 2.33 if PL else 2.36, 0), shapes=halo), dict(name='crystal', pos=(0, CY, 0), shapes=crystal), dict(name='light', pos=(0, CY, 0))]
nodes += [dict(name=f'shard_{i}', pos=tuple(s.v.mean(0)), shapes=[s]) for i, s in enumerate(shards)]
glb.write_static(os.path.join(ROOT, 'art', 'out', 'arena', f'tower-{SIDE}.glb'), nodes, [M('stone'), M('crystal')]); print(f'[done] {time.time()-t0:.0f}s')
