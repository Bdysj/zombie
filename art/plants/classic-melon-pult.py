"""classic-melon-pult / Melon Thrower: a pot-bellied sprout in a melon-rind cap; a thick vine on his back is the throwing arm and the melon in its cup nearly pulls him over.
blender --background --factory-startup --python art/plants/classic-melon-pult.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from parts import *
from common import *
t0 = time.time()

# ------------------------------------------------------------------ layout: +Z forward, the camera sees the -X side
H = Head(V(-.05, .495, .035), (-1, .16, .95), .155, gap=.50, eye=(.60, .74), eye_y=-.10)
stem = G.Spine([V(0, .02, -.02), V(.005, .14, -.03), V(0, .27, -.03), V(-.03, .39, -.01)], [(0, .125), (.35, .168), (.70, .140), (1, .095)], 24); R = Roots(5, .27, .058, turn=.5, c=(0, 0, -.02))
body = G.sculpt('body', lambda P: R.sdf(P, G.smin(stem.dist(P)[0], H.sdf(P), .045)), (-.34, -.05, -.34), (.34, .74, .34), tris=2700, vox=.009, density=1.1)
CAX = U(H.d(.10, 1, -.34)); CC = H.p(0, .012, 0)
cap = G.lathe('cap', [(0, .222), (.06, .214), (.115, .184), (.158, .136), (.186, .078), (.196, .030), (.190, .012), (.172, .014), (.160, .05), (.12, .11), (0, .155)], CC, CAX, 32, split=6, density=1.1)
CT = CC+CAX*.215; curl = G.tube('curl', [CT-CAX*.02, CT+CAX*.055, CT+CAX*.10+H.d(-.03, 0, .02), CT+CAX*.115+H.d(-.085, 0, .02), CT+CAX*.075+H.d(-.115, 0, .02), CT+CAX*.045+H.d(-.085, 0, .02)], [(0, .030), (.4, .020), (.9, .015), (1, .004)], 8, 16)
base = [leaf(f'base{i}', V(np.sin(a)*.10, .08, np.cos(a)*.10-.02), V(np.sin(a), .34, np.cos(a)), l, .088, V(0, 1, 0), .8, 'blade') for i, (a, l) in enumerate(((.45, .27), (-.85, .29), (-2.4, .27), (2.3, .27)))]
frill = [leaf(f'frill{i}', V(np.sin(a)*.085, .375, np.cos(a)*.085-.005), V(np.sin(a)*.9, -.50, np.cos(a)*.9), .165, .062, V(np.sin(a), .8, np.cos(a)), .6, 'blade') for i, a in enumerate(np.arange(5)*2*np.pi/5-.5)]
AR = Limb('R', V(-.105, .335, .02), V(-.155, .255, .190), V(-.10, -.05, -.04)); AL = Limb('L', V(.095, .335, .01), V(.165, .270, .165), V(.11, -.05, -.04))

# ------------------------------------------------------------------ throwing arms: (vine, cup of leaves, melon); star parts as in CONTRACT.md 13 and ART.md 5
# 2: a second, lower arm, 3: a cart on slices of melon with an axle frame, 4: a third arm straight up and a crown of slices, 5: the three give way to one arm with a melon bigger than himself
arms, ARM, star = [], {}, []
def melon(name, c, r, seg, rings, axis, dens, part):
    s = G.ball(name, c, (r, r, r*1.12), seg, rings, axis=axis, density=dens, part=part); d = s.v-np.asarray(c); s.v = np.asarray(c)+d*(1+.030*np.cos(8*s.a['ang'])*np.sin(s.a['polar']*np.pi))[:, None]; s.n = G.normals(s.v, s.t); return s
def thrower(k, pts, r, mr, part, seg=22, rings=12, cups=4, sides=9, cuts=18, cup=.9, ax=(-.55, .35, .75), dens=1.0, mid=(0, .36, .68)):
    pts = [V(*p) for p in pts]; top = pts[-1]; d = U(top-pts[-2]); c = top+d*mr*.90; sp = G.Spine(pts, [(0, r), (.45, r*.86), (.86, r*.66), (.95, r*1.05), (1, r*1.15)], 40)
    sh = [G.tube(k+'arm', pts, [(0, r), (.45, r*.86), (.86, r*.66), (.95, r*1.05), (1, r*1.15)], sides, cuts, part=part), G.tube(k+'wrap', [sp.at(np.array([t]))[0]+qrot(qaxis(sp.dir(np.array([t]))[0], t*900), U(np.cross(sp.dir(np.array([t]))[0], V(0, .2, 1))))*sp.r(np.array([t]))[0]*1.0 for t in np.linspace(.04, .84, 15)], [(0, r*.42), (.6, r*.34), (1, .006)], 5, 30, part=part)]
    e1 = U(np.cross(d, V(0, .3, 1))); e2 = np.cross(d, e1)
    for i in range(cups): a = i*2*np.pi/cups+.5; o = e1*np.cos(a)+e2*np.sin(a); s = leaf(f'{k}cup{i}', top+o*r*.4-d*r*.3, o*.92+d*.55, mr*1.32*cup, mr*.52*cup, d-o*.35, -.85, 'blade', nu=4, nv=8); s.part = part; sh.append(s)
    m = melon(k+'mel', c, mr, seg, rings, ax, dens, part); arms.append((k, sh, m)); ARM[k] = (pts[0], sp.at(np.array([mid[1]]))[0], sp.at(np.array([mid[2]]))[0], top, c); return c
MA = thrower('a', [(.02, .20, -.10), (.055, .40, -.30), (.065, .66, -.44), (.055, .90, -.485), (.045, 1.03, -.47)], .072, .182, 'star1to4', 24, 14)
MB = thrower('b', [(-.02, .20, -.13), (-.045, .30, -.36), (-.05, .46, -.60), (-.045, .60, -.70)], .056, .150, 'star2to4', 18, 10, 3, 7, 13, dens=.8)
MC = thrower('c', [(.0, .24, -.09), (.03, .60, -.20), (.02, 1.00, -.17), (0, 1.22, -.08)], .056, .152, 'star4to4', 18, 10, 3, 7, 14, dens=.8)
MG = thrower('g', [(.0, .18, -.12), (.03, .32, -.42), (.04, .54, -.64), (.04, .74, -.61)], .105, .355, 'star5', 40, 22, 6, 12, 22, cup=1.0, dens=1.5)
def part(s, p): s.part = p; star.append(s); return s
for n, x in (('L', .215), ('R', -.215)):
    part(G.tube('rail'+n, [V(x, .185, -.56), V(x, .175, -.30), V(x, .170, .10), V(x, .185, .38), V(x, .265, .50), V(x, .345, .47), V(x, .335, .41)], [(0, .046), (.7, .050), (.92, .034), (1, .010)], 7, 18), 'star3')
    part(G.tube('post'+n, [V(x, .18, -.02), V(x*.92, .42, -.16), V(x*.80, .70, -.30)], [(0, .042), (1, .034)], 7, 7), 'star3'); part(G.tube('brace'+n, [V(x, .18, -.46), V(x*.90, .44, -.38), V(x*.80, .70, -.30)], [(0, .038), (1, .032)], 7, 7), 'star3')
part(G.tube('axle', [V(-.25, .68, -.30), V(0, .68, -.30), V(.25, .68, -.30)], [(0, .040), (1, .040)], 7, 4), 'star3'); part(G.tube('beam', [V(-.24, .19, .33), V(0, .19, .33), V(.24, .19, .33)], [(0, .036), (1, .036)], 7, 4), 'star3')
WH = {}
for n, x, z in (('0', -.285, .24), ('1', .285, .24), ('2', -.285, -.36), ('3', .285, -.36)):
    c = V(x, .175, z); WH[n] = c; part(G.lathe('wheel'+n, [(0, .040), (.05, .040), (.118, .032), (.150, .026), (.172, .012), (.176, -.012), (.150, -.030), (0, -.030)], c, (np.sign(x), 0, 0), 26, split=4, density=.9), 'star3')
crown = []
for i, (a, L) in enumerate(((-62, .20), (-31, .25), (0, .29), (31, .25), (62, .20))):
    a = np.radians(a); d = H.d(np.sin(a), np.cos(a), -.30); s = leaf(f'crown{i}', CC+d*.165, d, L, .070, H.d(0, .2, 1), -.12, 'blade', nu=4, nv=8, thick=.042, cup=.05); s.part = 'star4'; crown.append(s)
ammo = [melon(f'ammo{i}', V(x, y, z), r, 14, 8, (-.6, .4, .7), .7, 'star5') for i, (x, y, z, r) in enumerate(((-.120, .310, .40, .098), (.095, .305, .40, .092), (-.02, .315, .52, .080)))]
shapes = [body, cap, curl, *H.eyes, *base, *frill, *AR.shapes, *AL.shapes, *[x for k, sh, m in arms for x in (*sh, m)], *star, *crown, *ammo]
print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ joints and weights
J = [K.joint('root'), K.joint('aim', 'root', V(0, .08, -.02)), K.joint('hips', 'aim', V(0, .12, -.03)), K.joint('waist', 'hips', V(0, .22, -.03)), K.joint('chest', 'waist', V(-.01, .31, -.02), tip=H.c), K.joint('head', 'chest', V(-.03, .39, 0), tip=H.p(0, .15, 0)), K.joint('curl', 'head', CT, tip=CT+CAX*.12)]
for k, (p0, p1, p2, top, c) in ARM.items(): J += [K.joint(k+'1', 'hips', p0, tip=p1), K.joint(k+'2', k+'1', p1, tip=p2), K.joint(k+'3', k+'2', p2, tip=top), K.joint(k+'mel', k+'3', c, tip=c+V(0, .1, 0))]
J += H.joints()+leaf_joints(base, 'root')+leaf_joints(frill, 'chest')+leaf_joints(crown, 'head')+AR.joints()+AL.joints()+[K.joint('cart', 'aim', V(0, .175, -.05), tip=V(0, .4, -.05))]+[K.joint('wheel'+n, 'cart', c) for n, c in WH.items()]; print(f'[rig] {len(J)} joints')
K.segments(body, dict(hips=(V(0, .10, -.02), V(0, .18, -.03), .15), waist=(V(0, .22, -.03), V(0, .28, -.03), .15), chest=(V(-.01, .33, -.02), V(-.02, .37, -.01), .11), head=(H.c+V(0, -.02, 0), H.c+V(0, .06, 0), .15)), 5)
f = K.smooth(.17, .05, body.v[:, 1]); body.W = {k: body.W.get(k, 0)*(1-f)+(f if k == 'root' else 0)*np.ones(len(body.v)) for k in {*body.W, 'root'}}
K.rigid(cap, 'head'); K.along(curl, ['head', 'curl'], [0, .2], .12); H.weights(); AR.weights(); AL.weights()
for k, sh, m in arms:
    for s in sh[:2]: K.along(s, ['hips', k+'1', k+'2', k+'3'], [0, .06, .36, .68], .08)
    for s in sh[2:]: K.rigid(s, k+'3')
    K.rigid(m, k+'mel')
for s in star: K.rigid(s, s.name if s.name.startswith('wheel') else 'cart')
for s in ammo: K.rigid(s, 'cart')

# ------------------------------------------------------------------ paint: deep leaf, striped rind, coral flesh
G.atlas(shapes); G.occlusion(shapes, 48, .32, [['cap', 'curl', 'crown?'], ['aarm', 'awrap', 'acup?', 'amel'], ['barm', 'bwrap', 'bcup?', 'bmel'], ['carm', 'cwrap', 'ccup?', 'cmel'], ['garm', 'gwrap', 'gcup?', 'gmel'], ['rail?', 'post?', 'brace?', 'axle', 'beam', 'wheel?'], ['ammo?'], ['arm?', 'hand?'], ['lid?', 'low?'], ['frill?'], ['base?']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
RIND = dict(dark='#174a2c', light='#8cc455', pale='#c9e07e')
def stripes(ang, pol, P, n=8):
    """zigzag stripes from pole to pole: 0 light, 1 dark"""
    w = ang*n/(2*np.pi)+.10*np.sin(pol*np.pi*11+ang*3)+.05*np.sin(pol*np.pi*23); d = np.abs(w-np.round(w)); return C.step(.27, .20, d), C.step(.33, .28, d)*C.step(.22, .27, d)
m = c.sel('body'); h = m.P[:, 1]; g = C.ramp(h, [(0, '#5b4a2e'), (.07, '#6d6236'), (.15, '#2f6d3a'), (.28, '#43903f'), (.40, '#6cb24c')]); belly = C.step(.16, .05, np.linalg.norm((m.P-V(-.10, .22, .12))*[1, .8, 1], axis=1)); g = C.mix(g, C.lin('#a9d26a'), .50*belly)
g, fm = H.paint_face(m, g, ('#dccb8c', '#f1dfae', '#f9ecc4'), '#8cc058'); fx, fy, fz = H.loc(m.P).T/H.R; br = np.max([stroke(fx, fy, (k*.18, .34), (k*.74, .50), .070, .045) for k in (-1, 1)], 0)*(fz > 0); g = C.mix(g, C.lin('#3f6a2c'), .92*br)
m.col = tint_ao(g, m.ao, .9); m.rough = .44+.30*C.step(.14, .04, h)+.08*fm; m.put()
def rind(pat, glow=.35, n=8):
    m = c.sel(pat); s, e = stripes(m.ang, m.polar, m.P, n); g = C.mix(C.ramp(m.N[:, 1], [(-1, '#5f9c42'), (.2, RIND['light']), (1, '#b5dc72')]), C.lin(RIND['pale']), .75*e); g = C.mix(g, C.ramp(m.N[:, 1], [(-1, '#103a24'), (1, '#256a38')]), s); tipc = C.step(.10, .04, np.minimum(m.polar, 1-m.polar)); g = C.mix(g, C.lin('#e2c765'), .8*tipc)
    m.col = tint_ao(g, m.ao, .9); m.height = -.0016*s; m.rough = .30; m.glow = C.lin('#e6f58c')*(glow*e)[:, None]; m.put()
rind('amel'); rind('bmel'); rind('cmel'); rind('ammo?')
m = c.sel('gmel'); s, e = stripes(m.ang, m.polar, m.P, 10); g = C.mix(C.ramp(m.N[:, 1], [(-1, '#5f9c42'), (.2, '#94cb58'), (1, '#c2e27c')]), C.ramp(m.N[:, 1], [(-1, '#103a24'), (1, '#256a38')]), s)
ck = np.abs(np.sin(m.ang*5/2+.9*np.sin(m.polar*9)+.35*np.sin(m.polar*31+m.ang*4))); crack = C.step(.055, .018, ck)*C.step(.10, .22, m.polar)*C.step(.94, .78, m.polar); lipc = C.step(.12, .06, ck)*(1-crack)*C.step(.10, .22, m.polar)*C.step(.94, .78, m.polar)
g = C.mix(C.mix(g, C.lin('#f3efc0'), .85*lipc), C.lin('#ff6a4e'), crack); m.col = tint_ao(g, m.ao, .9); m.height = -.004*crack+.0015*lipc; m.rough = .30; m.glow = C.lin('#ff6a3c')*(1.0*crack)[:, None]+C.lin('#e6f58c')*(.25*e*(1-crack))[:, None]; m.put()
m = c.sel('cap'); r = m.r; ins = m.front < .5; k = (m.P-CC) @ CAX; s, e = stripes(m.ang, np.clip(r/.2, 0, 1)*.5, m.P, 9); g = C.mix(C.ramp(k, [(.05, '#6fae48'), (.22, '#b0da6c')]), C.lin(RIND['pale']), .7*e); g = C.mix(g, C.ramp(k, [(.05, '#174a2c'), (.22, '#2c7440')]), s); white = C.step(.070, .060, k); red = C.step(.050, .043, k)
g = C.mix(C.mix(g, C.lin('#f4f0c8'), white), C.lin('#f4604c'), red); g = np.where(ins[:, None], C.lin('#e8503f'), g); m.col = tint_ao(g, m.ao); m.height = -.0014*s*(1-white); m.rough = .36; m.glow = C.lin('#e6f58c')*(.35*e*(1-white)*(1-ins))[:, None]; m.put()
m = c.sel('curl'); m.col = tint_ao(C.ramp(m.t, [(0, '#5f8a3a'), (.6, '#93b350'), (1, '#d8c65c')]), m.ao); m.rough = .48; m.put()
for pat, k in (('?arm', 1.), ('?wrap', 0.)):
    m = c.sel(*[x+pat[1:] for x in 'abcg']); vn = C.step(.10, .03, np.abs(np.modf(m.s+m.t*1.6)[0]-.5))*C.step(.03, .15, m.t)*k; g = C.ramp(m.t, [(0, '#4a5a2e'), (.15, '#2f6d3a'), (.6, '#3f8a42'), (1, '#74b650')]) if k else C.ramp(m.t, [(0, '#6d6236'), (.3, '#7fae46'), (1, '#b7d667')]); m.col = tint_ao(C.mix(g, C.lin('#c4e27a'), .45*vn), m.ao); m.height = .0016*vn; m.rough = .44; m.glow = C.lin('#dff58a')*(.6*vn+.12*(1-k))[:, None]; m.put()
for k in 'abc': paint_leaf(c, k+'cup?', '#2f6b3c', '#58a548', '#c4e27a', 3)
m = c.sel('gcup?'); mid = C.step(.14, .02, np.abs(m.s))*C.step(1, .75, m.t); g = C.ramp(m.t, [(0, '#7f9a36'), (.35, '#eea52a'), (1, '#ffe07a')]); m.col = tint_ao(C.mix(C.mix(g, C.lin('#c9781c'), .4*mid), C.lin('#fff0b8'), .5*C.step(.6, 1, np.abs(m.s))), m.ao); m.height = -.002*mid; m.rough = .42; m.glow = C.lin('#ffcf66')*(.45*mid)[:, None]; m.put()
paint_leaf(c, 'base?', '#2a6238', '#468f42', '#a5d565'); paint_leaf(c, 'frill?', '#2a6238', '#4f9c44', '#bfe070', 3)
m = c.sel('crown?'); sd = np.maximum.reduce([C.step(1, .72, np.hypot((m.s-a)/.17, (m.t-b)/.055)) for a, b in ((-.42, .42), (.42, .42), (0, .58), (0, .34))]); g = C.ramp(m.t, [(0, '#256a38'), (.13, '#8cc455'), (.20, '#f4f0c8'), (.27, '#ff8a6c'), (.36, '#f4604c'), (1, '#ff7a5c')]); m.col = tint_ao(C.mix(g, C.lin('#3a1716'), .95*sd), m.ao); m.rough = .34; m.glow = C.lin('#ff6a4e')*(.22*C.step(.25, .5, m.t)*(1-sd))[:, None]; m.put()
m = c.sel('wheel?'); r = m.r; a = m.ang*10/(2*np.pi); da = (a-np.round(a))*2*np.pi/10*r; sd = np.maximum(C.step(1, .7, np.hypot(da/.0085, (r-.098)/.018)), 0)*(m.front > .5); g = C.ramp(r, [(0, '#c23a30'), (.03, '#ee5546'), (.115, '#ff7a62'), (.130, '#f4f0c8'), (.147, '#d9e8a0'), (.155, '#4f9a45'), (.17, '#1f5b33')]); hub = C.step(.036, .030, r); m.col = tint_ao(C.mix(C.mix(g, C.lin('#3a1716'), .95*sd), C.lin('#8a6a3c'), hub), m.ao); m.height = -.002*sd+.004*hub; m.rough = .36+.3*hub; m.put()
paint_bark(c, 'rail?', 'post?', 'brace?', 'axle', 'beam')
paint_seed_eyes(c, 'eyeR', 'eyeL', skin='#f3e2b4', light=(-.26, .10, .25), shape=lambda o, y: .62-.30*o-y); FC.paint_lids(c, 'R', 'L', skin='#efdca8'); AR.paint(c, '#3f8a42', '#74b650', '#b4da72'); AL.paint(c, '#3f8a42', '#74b650', '#b4da72')
TEX = os.path.join(tex_dir(), 'classic-melon-pult'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

import melon_moves as mv
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'classic-melon-pult.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')],
          mv.clips(J), dict(muzzle=('amel', MA), muzzle2=('bmel', MB), muzzle3=('cmel', MC), muzzle_star5=('gmel', MG), hand=('handR', AR.rest), head=('head', H.p(0, .30, 0)), center=('waist', V(0, .40, 0)), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
