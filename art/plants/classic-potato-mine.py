"""classic-potato-mine / Potato Mine: a lumpy potato in a helmet of earth. In the ground only the helmet and the lamp on his fuse sprout look out.
blender --background --factory-startup --python art/plants/classic-potato-mine.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from parts import *
from common import *
t0 = time.time()

# ------------------------------------------------------------------ layout: +Z forward, the camera sees the -X side. Modelled standing on the ground; the clips let the joint pit down
H = Head(V(-.03, .415, .03), (-1, .13, .95), .235, gap=.40, eye=(.44, .56), eye_y=-.02)
R = Roots(4, .25, .062, turn=.6, y0=.12, c=(0, 0, -.01))
LUMPS = [((.20, .30, .13), .085), ((-.02, .22, -.22), .10), ((.17, .46, -.14), .09), ((-.23, .22, -.06), .08), ((.06, .15, .20), .08)]
def spud(P):
    d = G.smin(G.ellipsoid(P, (0, .275, -.01), (.285, .245, .27)), H.sdf(P), .09)
    for o, r in LUMPS: d = G.smin(d, G.sphere(P, V(*o), r), .06)
    for o, r in (((-.27, .33, -.03), .030), ((.02, .17, .285), .028), ((.28, .36, .02), .030), ((-.10, .14, .25), .024), ((.10, .35, -.27), .03)): d = G.smax(d, -G.sphere(P, V(*o), r), .03)
    return R.sdf(P, d)
body = G.sculpt('body', spud, (-.42, -.05, -.42), (.42, .80, .42), tris=2900, vox=.010, density=1.2)
CAX = U(H.d(.06, 1, -.26)); CC = H.p(0, .015, -.012); E1 = U(np.cross(CAX, V(0, .1, 1))); E2 = np.cross(CAX, E1)
cap = G.lathe('cap', [(0, .305), (.07, .300), (.135, .280), (.195, .240), (.240, .185), (.272, .120), (.292, .065), (.300, .035), (.288, .012), (.262, .022), (.245, .06), (.19, .16), (0, .235)], CC, CAX, 34, split=8, density=1.1)
q = cap.v-CC; k = q @ CAX; bump = (C.fbm(cap.v, 7.0, 3, 4)-.5)*.075+.018*np.abs(np.sin(np.arctan2(q @ E1, q @ E2)*4.5+k*9)); cap.v = cap.v+cap.n*(bump*np.clip(cap.a["front"]+.15, 0, 1))[:, None]; cap.n = G.normals(cap.v, cap.t)
grass = [leaf(f'grass{i}', CC+U(CAX+E1*np.cos(a)*b+E2*np.sin(a)*b)*.285, U(CAX+E1*np.cos(a)*1.1+E2*np.sin(a)*1.1), l, .034, CAX, .7, 'blade', nu=4, nv=6) for i, (a, b, l) in enumerate(((.6, .55, .13), (2.5, .60, .15), (4.4, .50, .12), (5.4, .75, .13)))]
AR = Limb('R', V(-.235, .325, .06), V(-.315, .235, .235), V(-.07, -.05, -.02), r=.040, size=1.05); AL = Limb('L', V(.235, .325, .05), V(.300, .235, .220), V(.07, -.05, -.02), r=.040, size=1.05)
clod = [G.ball(f'clod{n}', L.rest+V(0, .012, .058), (.050, .044, .050), 10, 7, density=.7) for n, L in (('R', AR), ('L', AL))]
soil = G.lathe('soil', [(0, -.012), (.20, -.006), (.275, .055), (.330, .100), (.385, .080), (.430, .025), (.455, -.025), (0, -.03)], (0, 0, 0), (0, 1, 0), 34, split=6, density=.9); soil.t = soil.t[(soil.a['front'][soil.t] > .5).all(1)]; G._compact(soil)      # nobody sees the underside
a = np.arctan2(soil.v[:, 0], soil.v[:, 2]); up = soil.v[:, 1] > -.004; soil.v[:, 1] += up*(.030*np.sin(a*5+.6)+.022*np.sin(a*8+2)+.05*(C.fbm(soil.v, 9., 2, 8)-.5))*C.step(.20, .30, np.hypot(soil.v[:, 0], soil.v[:, 2])); soil.n = G.normals(soil.v, soil.t)
lumps = [G.ball(f'lump{i}', V(np.sin(a)*r, .045+.02*(i % 2), np.cos(a)*r), (s, s*.8, s), 10, 7, density=.7) for i, (a, r, s) in enumerate(((-.5, .375, .062), (-1.7, .360, .072), (.6, .365, .066), (2.1, .370, .058), (3.3, .355, .070), (-2.6, .385, .050)))]

# ------------------------------------------------------------------ fuse sprouts: stalk, collar of leaves, lamp. 2: a second lamp, 3: two little ones on springy poles behind him,
# 4: a third lamp and a crown of coral shoots round the helmet, 5: the three give way to one lantern as big as his head in a cage of golden petals
fuses, FU, star = [], {}, []
def fuse(k, base, pts, r, lr, part, sides=8, seg=18, rings=12, leaves=4, dens=1.6):
    pts = [base+CAX*y+E1*x+E2*z for x, y, z in pts]; d = U(pts[-1]-pts[-2]); c = pts[-1]+d*lr*.80; e1 = U(np.cross(d, V(0, .3, 1))); e2 = np.cross(d, e1)
    sh = [G.tube(k+'stalk', pts, [(0, r*1.5), (.2, r), (.85, r*.9), (1, r*1.4)], sides, 14, part=part), G.ball(k+'lamp', c, (lr, lr, lr*1.14), seg, rings, axis=d, density=dens, part=part)]
    for i in range(leaves): t = i*2*np.pi/leaves+.4; o = e1*np.cos(t)+e2*np.sin(t); s = leaf(f'{k}col{i}', pts[-1]+o*r*.6, o*.85+d*.55, lr*1.25, lr*.50, d-o*.4, -.75, 'blade', nu=4, nv=6); s.part = part; sh.append(s)
    fuses.append((k, sh)); FU[k] = (pts[0], G.curve(pts, 21)[10], pts[-1], c); return c
LA = fuse('a', CC+CAX*.285, [(0, 0, 0), (.02, .07, .015), (-.015, .14, -.01), (.01, .20, .01)], .026, .078, 'star1to4')
LB = fuse('b', CC+CAX*.225+E1*.165, [(0, 0, 0), (.045, .06, .0), (.085, .13, .01), (.080, .20, .01)], .024, .066, 'star2to4', 7, 16, 10, dens=1.3)
LC = fuse('c', CC+CAX*.225-E1*.165, [(0, 0, 0), (-.045, .06, .0), (-.085, .13, -.01), (-.080, .20, -.01)], .024, .066, 'star4to4', 7, 16, 10, dens=1.3)
LG = fuse('g', CC+CAX*.275, [(0, 0, 0), (.03, .07, .01), (-.01, .14, -.01), (0, .19, 0)], .052, .200, 'star5', 11, 34, 22, 6, dens=1.9)
def part(s, p): s.part = p; star.append(s); return s
for i in range(6):                                                                                 # cage: golden petals that stand up round the lantern
    t = i*2*np.pi/6+.2; o = E1*np.cos(t)+E2*np.sin(t); b = CC+CAX*.44+o*.055; part(leaf(f'cage{i}', b, o*.95+CAX*.80, .40, .075, CAX-o*.9, -1.35, 'lance', nu=4, nv=10, thick=.036), 'star5')
RACK = {}
for n, s in (('L', 1), ('R', -1)):
    p = [V(s*.13, .26, -.22), V(s*.24, .42, -.34), V(s*.36, .62, -.30), V(s*.40, .79, -.20)]; RACK[n] = p; c = p[-1]+V(s*.01, .085, .02)
    part(G.tube('pole'+n, p, [(0, .040), (.6, .030), (1, .034)], 8, 14), 'star3'); m = part(G.ball('pup'+n, c, (.105, .105, .120), 18, 12, axis=(s*.25, 1, .1), density=1.0), 'star3'); m.v = m.v+m.n*((C.fbm(m.v, 11, 2, 3)-.5)*.03)[:, None]
    part(G.tube('pupstem'+n, [c+V(0, .10, 0), c+V(s*.015, .145, .01), c+V(0, .185, .01)], [(0, .020), (1, .017)], 6, 5), 'star3'); part(G.ball('puplamp'+n, c+V(0, .215, .01), (.044, .044, .050), 12, 8, axis=(0, 1, 0), density=1.2), 'star3')
part(G.tube('strap', [V(-.25, .30, -.20), V(-.12, .25, -.285), V(.02, .24, -.30), V(.14, .25, -.285), V(.26, .30, -.19)], [(0, .026), (.5, .036), (1, .026)], 7, 12), 'star3')
crown = []
for i in range(7):
    t = i*2*np.pi/7+.25; o = E1*np.cos(t)+E2*np.sin(t); s = leaf(f'crown{i}', CC+CAX*.075+o*.270, o*.80+CAX*.95, .235, .060, CAX-o*.7, -.45, 'blade', nu=4, nv=8, thick=.046, cup=.10); s.part = 'star4'; crown.append(s)
shapes = [body, cap, soil, *lumps, *H.eyes, *grass, *AR.shapes, *AL.shapes, *clod, *[x for k, sh in fuses for x in sh], *star, *crown]
print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ joints and weights
J = [K.joint('root'), K.joint('soil', 'root', V(0, 0, 0)), K.joint('aim', 'root', V(0, .05, 0)), K.joint('pit', 'aim', V(0, .02, 0)), K.joint('hips', 'pit', V(0, .10, -.01)), K.joint('waist', 'hips', V(0, .20, -.01)), K.joint('chest', 'waist', V(0, .28, 0), tip=H.c), K.joint('head', 'chest', V(-.02, .34, 0), tip=H.p(0, .2, 0))]
for k, (p0, p1, p2, c) in FU.items(): J += [K.joint(k+'1', 'head', p0, tip=p1), K.joint(k+'2', k+'1', p1, tip=p2), K.joint(k+'l', k+'2', c, tip=c+CAX*.1)]
J += H.joints()+leaf_joints(grass, 'head')+leaf_joints(crown, 'head')+AR.joints()+AL.joints()+[K.joint('rack'+n, 'chest', p[0], tip=p[-1]) for n, p in RACK.items()]; print(f'[rig] {len(J)} joints')
K.segments(body, dict(hips=(V(0, .06, -.01), V(0, .16, -.01), .24), waist=(V(0, .20, 0), V(0, .26, 0), .24), chest=(V(0, .30, 0), V(-.01, .34, 0), .22), head=(H.c+V(0, .02, 0), H.c+V(0, .10, 0), .22)), 5)
for s in (cap,): K.rigid(s, 'head')
for s in (soil, *lumps): K.rigid(s, 'soil')
H.weights(); AR.weights(); AL.weights()
for n, s in zip('RL', clod): K.rigid(s, 'hand'+n)
for k, sh in fuses:
    K.along(sh[0], ['head', k+'1', k+'2'], [0, .08, .5], .10); K.rigid(sh[1], k+'l')
    for s in sh[2:]: K.rigid(s, k+'2')
for s in star: K.rigid(s, 'g2' if s.name.startswith('cage') else 'chest' if s.name == 'strap' else 'rack'+s.name[-1])

# ------------------------------------------------------------------ paint: warm potato skin, dark earth with moss, coral lamps
G.atlas(shapes); G.occlusion(shapes, 48, .32, [['cap', 'grass?', 'crown?'], ['astalk', 'alamp', 'acol?'], ['bstalk', 'blamp', 'bcol?'], ['cstalk', 'clamp', 'ccol?'], ['gstalk', 'glamp', 'gcol?', 'cage?'], ['pole?', 'pup?', 'pupstem?', 'puplamp?', 'strap'], ['arm?', 'hand?', 'clod?'], ['lid?', 'low?'], ['soil', 'lump?']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
def skin(m, x): sp = C.step(.60, .72, C.fbm(m.P, 21, 2, 9)); g = C.ramp(x, [(0, '#7d5630'), (.18, '#a87840'), (.42, '#cc9c58'), (.75, '#e6c07c')]); g = C.mix(g, C.lin('#8a5c30'), .55*sp); m.height = -.0022*sp; m.rough = .62; return g
m = c.sel('body'); g = skin(m, m.P[:, 1]); g = C.mix(g, C.lin('#6a4527'), .7*C.step(.10, .0, m.P[:, 1])); g, fm = H.paint_face(m, g, ('#dcb574', '#efd096', '#f7e0ae'), '#e3b872', '#ee6d50', .75)
fx, fy, fz = H.loc(m.P).T/H.R; br = np.max([stroke(fx, fy, (k*.16, .40), (k*.66, .56), .062, .040) for k in (-1, 1)], 0)*(fz > 0); mo = np.maximum(stroke(fx, fy, (-.20, -.50), (0, -.56), .028, .034), stroke(fx, fy, (0, -.56), (.24, -.46), .034, .026))*(fz > 0); g = C.mix(C.mix(g, C.lin('#5b3a20'), .92*br), C.lin('#4a2416'), .95*mo); m.col = tint_ao(g, m.ao, .9); m.put()
def earth(*pat, moss=0.0):
    m = c.sel(*pat); n = C.fbm(m.P, 13, 3, 2); cr = C.step(.045, .015, np.abs(C.fbm(m.P, 9, 2, 6)-.5)); top = np.clip(m.N[:, 1], 0, 1); g = C.ramp(.15+.45*n+.40*top, [(0, '#4c3422'), (.45, '#74512f'), (1, '#a57c4c')]); g = C.mix(g, C.lin('#3b2718'), .55*cr)
    ms = moss*C.step(.50, .62, C.fbm(m.P, 6.5, 2, 12))*C.step(.1, .6, top); g = C.mix(g, C.ramp(n, [(.3, '#4c7a34'), (.7, '#8cb850')]), .9*ms); m.col = tint_ao(g, m.ao, .9); m.height = .003*n-.003*cr; m.rough = .84; return m, g
m, g = earth('cap', moss=1.0); band = C.step(.035, .012, np.abs((m.P-CC) @ CAX-.052)); m.col = tint_ao(C.mix(g, C.lin('#d9b06a'), .55*band*(m.front > .5)), m.ao, .9); m.put()
m, g = earth('soil', moss=.5); hole = C.step(.27, .20, np.hypot(m.P[:, 0], m.P[:, 2])); m.col = tint_ao(C.mix(g, C.lin('#2c1c12'), .8*hole), m.ao, .8); m.put()
m, g = earth('lump?', 'clod?', moss=.6); m.put()
for k in 'abcg':
    m = c.sel(k+'stalk'); m.col = tint_ao(C.ramp(m.t, [(0, '#6f8a3a'), (.6, '#a5c057'), (1, '#e8b26a')]), m.ao); m.rough = .46; m.put()
    m = c.sel(k+'lamp'); p = m.polar; rib = C.step(.16, .05, np.abs(np.sin(m.ang*(4 if k == 'g' else 3)/2)))*C.step(.02, .16, p); hot = C.step(.62, .10, p); hi = C.step(.30, .18, np.hypot(m.lx+.34, m.ly-.38))*(p < .5)
    g = C.ramp(p, [(0, '#ffd08a'), (.16, '#ff9a6c'), (.48, '#f4664a'), (1, '#b5382c')]); g = C.mix(C.mix(g, C.lin('#c23c2c'), .55*rib), C.lin('#fff0d0'), .85*hi); m.col = tint_ao(g, m.ao, .7); m.rough = .22; m.glow = C.lin('#ff6a3e')*((.55+.75*hot)*(1-.5*rib))[:, None]+C.lin('#ffd9a0')*(.5*hi)[:, None]; m.put()
    paint_leaf(c, k+'col?', '#5c7a30', '#8cb24a', '#dbe08a', 3) if k != 'g' else None
m = c.sel('gcol?', 'cage?'); mid = C.step(.16, .03, np.abs(m.s)); g = C.ramp(m.t, [(0, '#8c8a34'), (.30, '#eaa42c'), (1, '#ffe07a')]); m.col = tint_ao(C.mix(C.mix(g, C.lin('#c4741c'), .45*mid), C.lin('#fff0b8'), .5*C.step(.6, 1, np.abs(m.s))), m.ao); m.height = -.002*mid; m.rough = .40; m.glow = C.lin('#ffcf66')*(.45*mid)[:, None]; m.put()
m = c.sel('puplampL', 'puplampR'); m.col = C.ramp(m.polar, [(0, '#ffd08a'), (.3, '#ff8a60'), (1, '#c8452f')]); m.rough = .24; m.glow = C.lin('#ff6a3e')*(1.0*C.step(1, .2, m.polar))[:, None]; m.put()
m = c.sel('pupL', 'pupR'); g = skin(m, .25+.45*(m.N[:, 1]*.5+.5)); belt = C.step(.020, .012, np.abs(m.polar-.50)); g = C.mix(g, C.lin('#6b4526'), .85*belt)
m.col = tint_ao(g, m.ao, .9); m.put(); m = c.sel('pupstem?'); m.col = tint_ao(C.ramp(m.t, [(0, '#6f8a3a'), (1, '#b7cc66')]), m.ao); m.rough = .5; m.put()
paint_bark(c, 'pole?', 'strap'); paint_leaf(c, 'grass?', '#3a6a2c', '#6ea43e', '#c4e27a', 3)
m = c.sel('crown?'); mid = C.step(.20, .04, np.abs(m.s)); g = C.ramp(m.t, [(0, '#6f8a3a'), (.22, '#e08a4c'), (.5, '#f2795a'), (1, '#ffb48a')]); m.col = tint_ao(C.mix(g, C.lin('#ffe0b0'), .45*C.step(.55, 1, np.abs(m.s))), m.ao); m.height = -.0015*mid; m.rough = .40; m.glow = C.lin('#ff7a4e')*(.40*mid*C.step(.2, .6, m.t))[:, None]; m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', light=(-.26, .30, .27)); FC.paint_lids(c, 'R', 'L', skin='#dcb06e'); AR.paint(c, '#9a6c3a', '#c39452', '#e6c07c'); AL.paint(c, '#9a6c3a', '#c39452', '#e6c07c')
TEX = os.path.join(tex_dir(), 'classic-potato-mine'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

import mine_moves as mv
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'classic-potato-mine.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')],
          mv.clips(J), dict(muzzle=('al', LA), muzzle2=('bl', LB), muzzle3=('cl', LC), muzzle_star5=('gl', LG), hand=('handR', AR.rest), head=('head', H.p(0, .32, 0)), center=('waist', V(0, .34, 0)), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
