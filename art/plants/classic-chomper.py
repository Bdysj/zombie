"""classic-chomper / Chomper: a pitcher plant that is all belly and mouth. Who goes in shows as a bump in his side.
blender --background --factory-startup --python art/plants/classic-chomper.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from parts import *
from common import *
t0 = time.time()

# ------------------------------------------------------------------ layout: +Z forward, the camera sees the -X side
R0 = Roots(5, .26, .058, turn=.5, c=(0, 0, -.04)); BC = V(0, .325, -.045)
def pouch(P):
    d = G.ellipsoid(P, BC, (.262, .262, .255)); d = G.smin(d, G.ellipsoid(P, V(0, .24, .03), (.225, .175, .225)), .08); d = G.smin(d, G.capsule(P, V(0, .52, -.10), V(0, .62, -.13), .105, .085), .07); return R0.sdf(P, d)
body = G.sculpt('body', pouch, (-.40, -.05, -.42), (.40, .72, .38), tris=2300, vox=.010, density=1.1)
LOOK = U(V(-.60, .06, 1)); Q = qfromto((0, 0, 1), LOOK); H0 = V(0, .800, -.075)                      # hinge of the mouth
hp = lambda x, y, z: H0+qrot(Q, V(x, y, z)); hd = lambda x, y, z: qrot(Q, V(x, y, z)); loc = lambda P: qrot(qinv(Q), P-H0)
NECK = [V(0, .53, -.10), V(.012, .62, -.150), V(.012, .71, -.150), H0+V(0, -.02, .0), hp(0, -.01, .05)]; neck = G.tube('neck', NECK, [(0, .115), (.3, .088), (.7, .080), (1, .088)], 14, 24, density=1.0)

# the two halves of the mouth in the coordinates of the head. big: the maw of five stars, the same thing blown up around the place between his eyes
E0 = V(0, .165, .20); BIG = 1.52
def upper(p): d = G.ellipsoid(p, V(0, 0, .165), (.198, .200, .240)); d = G.smin(d, G.ellipsoid(p, V(0, .13, .13), (.125, .075, .10)), .05); d = G.smax(d, .006-p[:, 1], .014); return G.smax(d, -G.ellipsoid(p, V(0, -.02, .175), (.158, .160, .200)), .016)
def lower(p): d = G.ellipsoid(p, V(0, 0, .155), (.186, .165, .226)); d = G.smax(d, .006+p[:, 1], .014); return G.smax(d, -G.ellipsoid(p, V(0, .02, .165), (.146, .140, .186)), .016)
grow = lambda f: lambda p: f(E0+(p-E0)/BIG)*BIG
def half(name, f, part, tris, vox, dens): s = G.sculpt(name, lambda P: f(loc(P)), H0-V(.62, .62, .62), H0+V(.75, .50, .75), tris=tris, vox=vox, density=dens); s.part = part; return s
def rim(name, up, k, part, r=.026, n=30):
    pts = [sc(V(np.sin(a)*(.190 if up else .178), .010 if up else -.012, (.165 if up else .155)+np.cos(a)*(.231 if up else .217)), k) for a in np.radians(np.linspace(-140, 140, 15))]; return G.tube(name, pts, [(0, .006), (.10, r*k**.8), (.9, r*k**.8), (1, .006)], 8, n, up=(0, 1, 0), part=part)
def sc(p, k): return hp(*(E0+(p-E0)*k)) if k != 1 else hp(*p)
def teeth(name, up, angles, k, part, L=.072, r=.030):
    out = []
    for i, a in enumerate(angles):
        a = np.radians(a); o = V(np.sin(a), 0, np.cos(a)); m = V(0, 0, .165)+o*([.188, 0, .228] if up else [.160, 0, .200]); s = -1 if up else 1; l = L*(1 if i % 2 else .8); out.append(G.tube(f'{name}{i}', [sc(m+V(0, -s*.010, 0), k), sc(m+V(0, s*l*.55, 0)+o*.004, k), sc(m+V(0, s*l, 0)-o*.016, k)], [(0, r*k), (.5, r*k*.72), (.9, r*k*.26), (1, .004)], 7, 6, part=part))
    return out
P1 = 'star1to4'; UPA = (-88, -56, -26, 4, 34, 64, 92); LOA = (-72, -40, -10, 20, 50, 78)
maw1 = [half('upper', upper, P1, 1300, .008, 1.2), rim('lipU', True, 1, P1), *teeth('toothU', True, UPA, 1, P1)]; jaw1 = [half('lower', lower, P1, 1100, .008, 1.0), rim('lipD', False, 1, P1), *teeth('toothD', False, LOA, 1, P1, .060, .026)]
maw5 = [half('gupper', grow(upper), 'star5', 1300, .012, 1.0), rim('glipU', True, BIG, 'star5', .027, 28), *teeth('gtoothU', True, UPA, BIG, 'star5', .080, .029)]; jaw5 = [half('glower', grow(lower), 'star5', 1050, .012, .8), rim('glipD', False, BIG, 'star5', .027, 28), *teeth('gtoothD', False, LOA, BIG, 'star5', .066, .026)]
def tongue(name, k, part): s = leaf(name, sc(V(0, -.060, .02), k), hd(0, -.04, 1), .30*k, .080*k, V(0, 1, 0), -.35, 'petal', thick=.05*k, cup=-.18, nu=5, nv=8); s.part = part; return s
ton1, ton5 = tongue('tongue', 1, P1), tongue('gtongue', BIG, 'star5')
CK = {n: V(k*.128, -.030, .100) for n, k in (('R', -1), ('L', 1))}; cheek = [G.ball('cheek'+n, hp(*p), (.066, .070, .078), 14, 10, axis=hd(*(p*[1, 0, .3])), density=.7, part=P1) for n, p in CK.items()]; gcheek = [G.ball('gcheek'+n, sc(p, BIG), (.108, .112, .125), 16, 11, axis=hd(*(p*[1, 0, .3])), density=.7, part='star5') for n, p in CK.items()]
EY = []
for n, k in (('R', -1), ('L', 1)): EY.append(FC.eye(n, hp(k*.098, .176, .215), hd(k*.42, .42, .86), .112, .128, .062, 2.4, True))
eyes = EY[0].shapes+EY[1].shapes

# ------------------------------------------------------------------ belly: whoever is inside pokes out here and there
POKE = {'A': (U(V(-.88, .12, .50)), .085), 'B': (U(V(-.45, -.15, .95)), .075), 'C': (U(V(-.72, .55, -.30)), .070)}
pokes = [G.ball('poke'+n, BC+d*(.245-r*.9), (r, r, r), 14, 10, axis=d, density=.8) for n, (d, r) in POKE.items()]
base = [leaf(f'base{i}', V(np.sin(a)*.12, .07, np.cos(a)*.12-.04), V(np.sin(a), .36, np.cos(a)), l, .088, V(0, 1, 0), .8, 'blade') for i, (a, l) in enumerate(((.55, .27), (-.75, .28), (-2.3, .27), (2.4, .27)))]
frill = [leaf(f'frill{i}', V(np.sin(a)*.085, .575, np.cos(a)*.085-.12), V(np.sin(a), -.18, np.cos(a)), .185, .070, V(0, 1, 0), .55, 'blade') for i, a in enumerate(np.arange(6)*2*np.pi/6-.35)]
AR = Limb('R', V(-.205, .455, .03), V(-.270, .335, .165), V(-.10, -.02, -.02), r=.036, size=1.05); AL = Limb('L', V(.205, .455, .02), V(.270, .345, .150), V(.10, -.02, -.02), r=.036, size=1.05)

# ------------------------------------------------------------------ stars. 2: long lashes like a flytrap, 3: two more little stomachs on shoots behind him, 4: a crown with a bone in it, 5: a maw as big as himself in a flower
star = []
def part(s, p): s.part = p; star.append(s); return s
def lash(i, up, a, k, p, L, w): a = np.radians(a); o = V(np.sin(a), 0, np.cos(a)); m = V(0, .012 if up else -.012, .165)+o*([.196, 0, .238] if up else [.184, 0, .224]); d = hd(*(o*1.0+V(0, .62 if up else -.50, 0))); return part(leaf(f'{"lashU" if up else "lashD"}{p[4]}{i}', sc(m, k), d, L, w, hd(0, 1, 0) if up else hd(0, -1, 0), -.55, 'lance', nu=4, nv=7, thick=.040, cup=.05), p)
UPL, LOL = (-104, -70, -36, 0, 36, 70, 104), (-86, -50, -14, 22, 58)
for i, a in enumerate(UPL): lash(i, True, a, 1, 'star2to4', .235, .032)
for i, a in enumerate(LOL): lash(i, False, a, 1, 'star2to4', .185, .029)
for i, a in enumerate(UPL): lash(i, True, a, BIG, 'star5', .215, .044)
for i, a in enumerate(LOL): lash(i, False, a, BIG, 'star5', .165, .038)
POD = {}
for n, s in (('L', 1), ('R', -1)):
    p = [V(s*.10, .34, -.24), V(s*.17, .47, -.35), V(s*.25, .72, -.41), V(s*.31, .92, -.34), V(s*.325, .905, -.25)]; POD[n] = p; c = p[-1]+V(0, -.10, .01)
    part(G.tube('shoot'+n, p, [(0, .042), (.6, .032), (1, .028)], 8, 18), 'star3')
    part(G.lathe('pod'+n, [(0, -.150), (.055, -.140), (.092, -.095), (.100, -.040), (.078, .020), (.070, .055), (.092, .078), (.084, .090), (.058, .070), (.050, .02), (0, -.02)], c, (0, 1, 0), 18, split=7, density=.9), 'star3'); part(leaf('podlid'+n, c+V(0, .085, -.075), V(0, .75, .9), .185, .085, V(0, 1, -.6), .5, 'petal', nu=4, nv=7), 'star3')
CR = V(0, .172, .055); CU = U(V(0, 1, -.38))                                                       # crown: spikes round a bone that stands on his head
for i, (x, l) in enumerate(((-1.0, .20), (-.52, .25), (.52, .25), (1.0, .20))): part(leaf(f'crown{i}', hp(*(CR+V(x*.105, -.02-.035*abs(x), -.012))), hd(*(CU+V(x*.62, 0, 0))), l, .058, hd(0, .35, 1), -.35, 'blade', nu=4, nv=8, thick=.044, cup=.06), 'star4')
B0, B1 = CR+CU*-.02, CR+CU*.25; part(G.tube('boneS', [hp(*B0), hp(*((B0+B1)/2)), hp(*B1)], [(0, .040), (.5, .029), (1, .040)], 9, 6), 'star4')
for i, x in enumerate((-1, 1)): part(G.ball(f'boneK{i}', hp(*(B1+V(x*.040, .020, 0))), (.050, .050, .050), 12, 8, density=.8), 'star4')
bloom = []
for i, a in enumerate(np.radians((-118, -78, -40, 0, 40, 78, 118))):
    o = V(np.sin(a), np.cos(a), 0); s = leaf(f'bloom{i}', hp(*(V(0, -.01, -.03)+o*.10)), hd(*(o+V(0, 0, -.22))), .56-.25*abs(np.sin(a)), .160-.035*abs(np.sin(a)), hd(0, 0, 1), -.35, 'petal', nu=4, nv=8, thick=.036, cup=.20); s.part = 'star5'; bloom.append(s)
shapes = [body, neck, *maw1, *jaw1, ton1, *maw5, *jaw5, ton5, *cheek, *gcheek, *eyes, *pokes, *base, *frill, *AR.shapes, *AL.shapes, *star, *bloom]
print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')
for n, k, off in ((1, 1., ('star2', 'star3', 'star4', 'star5')), (4, 1.42, ('star5',)), (5, 1.7, ('star1to4', 'star2to4'))):
    P = np.concatenate([s.v for s in shapes if not s.part.startswith(off)])*k; print(f'[size] {n} stars: {np.ptp(P, 0).round(2)} m')

# ------------------------------------------------------------------ joints and weights
J = [K.joint('root'), K.joint('aim', 'root', V(0, .05, -.04)), K.joint('hips', 'aim', V(0, .10, -.04)), K.joint('waist', 'hips', V(0, .24, -.04)), K.joint('chest', 'waist', V(0, .42, -.06), tip=NECK[1]), K.joint('neck1', 'chest', V(0, .55, -.115), tip=NECK[2]), K.joint('neck2', 'neck1', V(.012, .68, -.152), tip=H0), K.joint('head', 'neck2', H0, tip=hp(0, .1, .2)),
     K.joint('maw', 'head', H0, dir=LOOK), K.joint('jaw', 'head', H0, dir=LOOK), K.joint('tongue', 'jaw', sc(V(0, -.06, .02), 1), dir=LOOK, tip=sc(V(0, -.06, .30), 1))]
J += [K.joint('cheek'+n, 'jaw', hp(*p), dir=hd(*(p*[1, 0, .3]))) for n, p in CK.items()]+[K.joint('gcheek'+n, 'jaw', sc(p, BIG), dir=hd(*(p*[1, 0, .3]))) for n, p in CK.items()]+[K.joint('poke'+n, 'waist', BC+d*(.245-r*.9), dir=d) for n, (d, r) in POKE.items()]
for e in EY: J += e.joints('maw')
J += leaf_joints(base, 'root')+leaf_joints(frill, 'chest')+leaf_joints(bloom, 'head')+AR.joints()+AL.joints()+[K.joint('pod'+n, 'hips', p[0], tip=p[2]) for n, p in POD.items()]+[K.joint('urn'+n, 'pod'+n, p[-1], tip=p[-1]+V(0, -.2, 0)) for n, p in POD.items()]; print(f'[rig] {len(J)} joints')
K.segments(body, dict(hips=(V(0, .08, -.04), V(0, .18, -.04), .26), waist=(V(0, .26, -.04), V(0, .36, -.05), .26), chest=(V(0, .46, -.08), V(0, .62, -.13), .17)), 5)
f = K.smooth(.13, .04, body.v[:, 1]); body.W = {k: body.W.get(k, 0)*(1-f)+(f if k == 'root' else 0)*np.ones(len(body.v)) for k in {*body.W, 'root'}}
K.along(neck, ['chest', 'neck1', 'neck2', 'head'], [0, .16, .48, .84], .16)
for s in maw1+maw5: K.rigid(s, 'maw')
for s in jaw1+jaw5: K.rigid(s, 'jaw')
for s in (ton1, ton5): K.rigid(s, 'tongue')
for s in cheek+gcheek+pokes: K.rigid(s, s.name)
FC.weights(*EY); AR.weights(); AL.weights()
for s in star: n = s.name; K.rigid(s, 'maw' if n.startswith(('lashU', 'crown', 'bone')) else 'jaw' if n.startswith('lashD') else 'pod'+n[-1] if n.startswith('shoot') else 'urn'+n[-1])

# ------------------------------------------------------------------ paint: warm green belly with coral freckles, coral head, cream lips and teeth, dark red throat
G.atlas(shapes); G.occlusion(shapes, 48, .32, [['upper', 'lipU'], ['toothU?'], ['lower', 'lipD', 'cheek?'], ['toothD?'], ['tongue'], ['gupper', 'glipU'], ['gtoothU?'], ['glower', 'glipD', 'gcheek?'], ['gtoothD?'], ['gtongue'], ['poke?'], ['lash*'], ['crown?', 'bone*'], ['bloom?'], ['shoot?', 'pod?', 'podlid?'], ['arm?', 'hand?'], ['lid?', 'low?'], ['frill?'], ['base?']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
def skin(m):
    """belly: seams from top to bottom, freckles that grow denser towards the neck"""
    P = m.P-BC; h = m.P[:, 1]; ang = np.arctan2(P[:, 0], P[:, 2]); g = C.ramp(h, [(0, '#5b4a2e'), (.07, '#6d7a38'), (.16, '#4f9440'), (.32, '#7cc052'), (.46, '#a9d160'), (.58, '#e8a860'), (.66, '#ee7f5c')])
    seam = C.step(.10, .03, np.abs(np.sin(ang*3.5)))*C.step(.09, .18, h)*C.step(.62, .50, h); n = C.fbm(m.P*[1, .72, 1], 17, 2, 5); fr = C.step(.61, .67, n+.10*C.step(.2, .55, h))*C.step(.12, .22, h); lit = np.exp(-(np.linalg.norm((m.P-V(-.17, .40, .13))*[1, 1, 1], axis=1)/.16)**2)
    g = C.mix(g, C.lin('#d6ec8c'), .42*lit); g = C.mix(g, C.lin('#dff09a'), .62*seam); g = C.mix(g, C.lin('#e0573f'), .85*fr*(1-seam)); m.height = -.0022*seam+.0010*fr; m.rough = .40+.32*C.step(.13, .04, h); m.glow = C.lin('#dff58a')*(.55*seam)[:, None]; return g
m = c.sel('body'); m.col = tint_ao(skin(m), m.ao, .9); m.put(); m = c.sel('poke?'); m.col = tint_ao(C.mix(skin(m), C.lin('#d6ec8c'), .25), m.ao, .6); m.put()
m = c.sel('neck'); ring = C.step(.5, .9, np.abs(np.sin(m.t*np.pi*8))); g = C.ramp(m.t, [(0, '#ea7a58'), (.5, '#f08a62'), (1, '#e0604a')]); m.col = tint_ao(C.mix(g, C.lin('#ffc890'), .35*ring), m.ao, .9); m.height = .003*ring; m.rough = .44; m.put()
def flesh(pat, k, f, up):
    m = c.sel(pat); p = loc(m.P); p = E0+(p-E0)/k; q = p-V(0, 0, .16); ins = (C.step(-.012, -.026, G.ellipsoid(p, V(0, 0, .165 if up else .155), (.198, .200, .240) if up else (.186, .165, .226))))*(np.abs(p[:, 1]) < .19); y = np.abs(p[:, 1])
    n = C.fbm(m.P/k, 15, 2, 7); sp = C.step(.60, .66, n)*C.step(.03, .06, y); ridge = C.step(.13, .03, np.abs(np.sin(np.arctan2(q[:, 0], q[:, 1]*(1 if up else -1)+.02)*3.5)))*C.step(.02, .06, y)
    g = C.ramp(y, [(0, '#d8503f'), (.05, '#ee6a50'), (.13, '#f78a66'), (.20, '#ffa67c')]) if up else C.ramp(y, [(0, '#e0604a'), (.06, '#f28a62'), (.16, '#eac07a')]); g = C.mix(g, C.lin('#ffd9a0') if up else C.lin('#e8694e'), .80*sp); g = C.mix(g, C.lin('#c23f38'), .40*ridge*(1-sp))
    thr = C.ramp(p[:, 2], [(-.02, '#2a0c16'), (.10, '#5a1626'), (.30, '#a83040')]); g = C.mix(g, thr, ins); m.col = tint_ao(g, m.ao, .8); m.height = -.0012*ridge*(1-ins); m.rough = .38-.12*ins
    m.glow = C.lin('#ff9a6a')*((.42 if k == 1 else .55)*ridge*(1-ins)*(1-sp))[:, None]+C.lin('#ff5a3a')*((.0 if k == 1 else .30)*ins*C.step(.16, .0, p[:, 2]))[:, None]; m.put()
flesh('upper', 1, upper, True); flesh('lower', 1, lower, False); flesh('gupper', BIG, upper, True); flesh('glower', BIG, lower, False)
m = c.sel('cheek?', 'gcheek?'); m.col = tint_ao(C.mix(C.lin('#f28a62'), C.lin('#ffb48a'), C.step(.35, 0, m.polar)), m.ao, .5); m.rough = .38; m.put()
m = c.sel('lipU', 'lipD'); m.col = tint_ao(C.ramp(m.N[:, 1]*.5+.5, [(0, '#d99a4c'), (.6, '#ffd488'), (1, '#fff0c0')]), m.ao, .7); m.rough = .34; m.put()
m = c.sel('glipU', 'glipD'); m.col = tint_ao(C.ramp(m.N[:, 1]*.5+.5, [(0, '#c4741c'), (.6, '#f6b83a'), (1, '#ffe48a')]), m.ao, .7); m.rough = .28; m.glow = C.lin('#ffcf66')*np.full(m.n, .28)[:, None]; m.put()
m = c.sel('toothU?', 'toothD?', 'gtoothU?', 'gtoothD?'); m.col = tint_ao(C.ramp(m.t, [(0, '#e2c084'), (.35, '#fbeccb'), (1, '#fffaf0')]), m.ao, .6); m.rough = .26; m.put()
m = c.sel('tongue', 'gtongue'); mid = C.step(.16, .03, np.abs(m.s)); m.col = tint_ao(C.mix(C.ramp(m.t, [(0, '#9a2c44'), (.5, '#e0607a'), (1, '#f58a98')]), C.lin('#a83a54'), .6*mid), m.ao, .8); m.height = -.003*mid; m.rough = .24; m.put()
paint_leaf(c, 'base?', '#2a6238', '#468f42', '#a5d565'); paint_leaf(c, 'frill?', '#2a6238', '#5aa548', '#c9e67c', 3)
m = c.sel('lash*'); big = np.array([s.name[5:6] == '5' for s in shapes])[m._c.sid[m._i]]; mid = C.step(.22, .04, np.abs(m.s)); g = C.ramp(m.t, [(0, '#d8503f'), (.3, '#f0885a'), (.65, '#ffcf86'), (1, '#fff2c8')]); g = np.where(big[:, None], C.ramp(m.t, [(0, '#c4741c'), (.35, '#f6b83a'), (1, '#fff0b8')]), g); m.col = tint_ao(g, m.ao, .8); m.rough = .36; m.height = .0012*mid; m.glow = C.lin('#ffce7a')*(.45*mid*C.step(.15, .5, m.t))[:, None]; m.put()
m = c.sel('shoot?'); m.col = tint_ao(C.ramp(m.t, [(0, '#4a7a36'), (.6, '#8cb84a'), (1, '#e8a860')]), m.ao); m.rough = .46; m.put()
m = c.sel('podL', 'podR'); y = np.abs(m.k); n = C.fbm(m.P, 24, 2, 3); g = C.ramp(m.k, [(0, '#5a9a42'), (.22, '#a9d160'), (.42, '#f08a5e'), (.60, '#ffd488'), (.68, '#ffe6a8'), (.72, '#7a1f30'), (1, '#2a0c16')]); m.col = tint_ao(C.mix(g, C.lin('#e0573f'), .75*C.step(.60, .66, n)*(m.k < .45)), m.ao, .8); m.rough = .36; m.put()
paint_leaf(c, 'podlid?', '#b8402f', '#ee6a50', '#ffc890', 3, glow='#ffb070')
m = c.sel('bone*'); n = C.fbm(m.P, 30, 2, 4); m.col = tint_ao(C.mix(C.lin('#f8ecd0'), C.lin('#cdb48a'), .55*C.step(.5, .7, n)), m.ao, .9); m.rough = .52; m.glow = C.lin('#ffe6b0')*np.full(m.n, .10)[:, None]; m.put()
m = c.sel('crown?'); mid = C.step(.20, .04, np.abs(m.s)); g = C.ramp(m.t, [(0, '#5a9a42'), (.25, '#b7cc5a'), (.55, '#f6b04c'), (1, '#ffe6a0')]); m.col = tint_ao(C.mix(g, C.lin('#fff0b8'), .4*C.step(.55, 1, np.abs(m.s))), m.ao); m.height = -.0015*mid; m.rough = .40; m.glow = C.lin('#ffcf66')*(.42*mid*C.step(.2, .6, m.t))[:, None]; m.put()
m = c.sel('bloom?'); v = C.veins(m.s, m.t, 5, width=.06)*np.where(m.side > .5, 1, .5); n = C.fbm(m.P, 13, 2, 8); g = C.ramp(m.t, [(0, '#8a2434'), (.30, '#d8483c'), (.70, '#f4745a'), (1, '#ffb070')]); g = C.mix(g, C.lin('#ffe0b0'), .70*C.step(.62, .68, n)*C.step(.95, .8, m.t)); g = C.mix(g, C.lin('#ffd070'), .55*C.step(.80, 1, np.abs(m.s))); m.col = tint_ao(g, m.ao); m.height = -.0018*v; m.rough = .42; m.glow = C.lin('#ffb45a')*(.42*v*C.step(0, .2, m.t))[:, None]; m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', light=(-.24, .32, .27)); FC.paint_lids(c, 'R', 'L', skin='#f07a5a'); AR.paint(c, '#5a9a42', '#9ccb58', '#c9e67c'); AL.paint(c, '#5a9a42', '#9ccb58', '#c9e67c')
TEX = os.path.join(tex_dir(), 'classic-chomper'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

import chomper_moves as mv
MZ = hp(0, .0, .40)
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'classic-chomper.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')],
          mv.clips(J), dict(muzzle=('head', MZ), muzzle_star5=('head', hp(0, -.10, .58)), hand=('handR', AR.rest), head=('maw', hp(0, .30, .14)), center=('waist', V(0, .36, 0)), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
