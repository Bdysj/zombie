"""frost / Frostbell: a shy lily of the valley. Her neck arches over her head and carries a bell as big as herself; she holds its cord so that it stays quiet.
blender --background --factory-startup --python art/plants/frost.py -- [--sketch out.glb]"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb, sketch
from parts import *
from common import *
t0 = time.time(); SK = sys.argv[sys.argv.index('--sketch')+1] if '--sketch' in sys.argv else None

# ------------------------------------------------------------------ layout: +Z forward, the camera sees the -X side
H = Head(V(-.05, .475, .0), (-1, .16, .85), .148, gap=.56, eye=(.56, .78), eye_y=-.05)
ARCH = [V(.015, .40, -.10), V(.035, .62, -.235), V(.03, .90, -.285), V(.015, 1.13, -.16), V(0, 1.205, .05), V(-.01, 1.15, .235), V(-.015, 1.045, .315)]
arch = G.Spine(ARCH, [(0, .062), (.3, .050), (.6, .042), (.85, .038), (1, .034)], 48); BT = ARCH[-1]; BH, BR = .43, .235
stem = G.Spine([V(0, .02, -.02), V(0, .13, -.02), V(-.005, .25, -.03), V(-.02, .36, -.045)], [(0, .12), (.35, .135), (.75, .098), (1, .080)], 24); R = Roots(5, .26, .056, turn=.6, c=(0, 0, -.02))
def body_sdf(P): return R.sdf(P, G.smin(G.smin(stem.dist(P)[0], H.sdf(P), .045), arch.dist(P)[0], .035))
body = G.sculpt('body', body_sdf, (-.34, -.05, -.42), (.34, 1.30, .42), tris=3300, vox=.009, density=1.1)
big = bell('bell', BT, BH, BR, rings=28); knob = G.ball('clapper', BT+V(0, -BH*.93, 0), .052, 14, 10, axis=(0, -1, 0))
CORD = [BT+V(0, -BH*.80, 0), BT+V(0, -BH*1.10, 0), V(-.035, .47, .270), V(-.055, .37, .250), V(-.06, .27, .262), V(-.045, .235, .305), V(-.05, .275, .335)]
cord = G.tube('cord', CORD, [(0, .022), (.6, .025), (.9, .027), (.97, .024), (1, .004)], 8, 22)
minis = []
for i, (t, s, off) in enumerate(((.60, .56, V(.0, -.012, -.055)), (.40, .44, V(.0, -.010, -.060)))):                                      # two little bells on the back of the arch
    p = arch.at(np.array([t]))[0]+off*V(1, 1, 1); q = p+V(0, -.045, -.055); minis.append(G.tube(f'stalk{i}', [p-off*.6, p+V(0, .01, -.03), q], [(0, .020), (1, .018)], 7, 6)); minis.append(bell(f'mini{i}', q, .185*s/.5, .088*s/.5, seg=24, rings=14, density=.7))
cloak = [leaf('cloakR', V(-.085, .10, -.06), V(-.62, .80, -.34), .60, .135, V(.55, .45, .35), -.10, 'lance', 2, nu=8, nv=16, cup=.40, thick=.046), leaf('cloakL', V(.085, .10, -.07), V(.66, .84, -.30), .64, .140, V(-.55, .45, .35), -.10, 'lance', 2, nu=8, nv=16, cup=.40, thick=.046)]
base = [leaf(f'base{i}', V(np.sin(a)*.09, .09, np.cos(a)*.09-.02), V(np.sin(a), .30, np.cos(a)), l, .080, V(0, 1, 0), .8, 'blade') for i, (a, l) in enumerate(((.55, .23), (-.75, .25), (-2.5, .23), (2.4, .23)))]
frill = [leaf(f'frill{i}', V(np.sin(a)*.070, .315, np.cos(a)*.070-.038), V(np.sin(a)*.86, -.55, np.cos(a)*.86), .165, .066, V(np.sin(a), .8, np.cos(a)), .7, 'petal') for i, a in enumerate(np.arange(6)*np.pi/3+.25)]
bang = [leaf('bangR', H.p(-.01, .140, .04), H.d(-1, .02, .55), .150, .048, H.d(-.1, 1, .5), 1.2), leaf('bangL', H.p(.01, .140, .04), H.d(1, .02, .55), .135, .046, H.d(.1, 1, .5), 1.2)]
AR = Limb('R', V(-.085, .30, .015), V(-.075, .385, .245), V(-.13, -.10, -.03)); AL = Limb('L', V(.070, .30, .015), V(-.030, .315, .262), V(.15, -.09, .0))
# ------------------------------------------------------------------ star parts (CONTRACT.md 13, ART.md 5): one bell becomes a chandelier of ice
# 2: a second stem bent the other way with a second big bell (outline of an M), 3: icicles and a ring of ice at the feet, 4: third bell and a snowflake behind the head, 5: everything gives way to one giant bell over her head
star = []
def part(s, p): s.part = p; star.append(s); return s
def icicle(n, p, d, L, r, pt, sides=5): d = U(d); return part(G.tube(n, [p-d*.02, p+d*L*.5, p+d*L], [(0, r), (.35, r*.9), (.75, r*.55), (1, .004)], sides, 4), pt)
for s in minis: s.part = 'star1to1'
B2 = V(.0, .985, -.50); part(G.tube('neck2', [V(.015, .42, -.13), V(.03, .62, -.27), V(.02, .90, -.345), V(.005, 1.075, -.42), V(0, 1.06, -.485), B2], [(0, .050), (.4, .044), (1, .032)], 8, 16), 'star2to4'); part(bell('bell2', B2, .37, .200, seg=42, rings=20), 'star2to4'); part(G.ball('clapper2', B2+V(0, -.345, 0), .044, 10, 8, axis=(0, -1, 0)), 'star2to4')
for i, (t, L) in enumerate(((.36, .13), (.45, .19), (.54, .15), (.63, .22), (.73, .16), (.83, .12))): icicle(f'icicle{i}', arch.at(np.array([t]))[0]+V(0, -.030, 0), (0, -1, 0), L, .027, 'star3to4')
for i in range(9): a = i*2*np.pi/9+.2; o = V(np.sin(a), 0, np.cos(a)); icicle(f'shard{i}', o*V(.235, 0, .27)+V(0, -.02, -.02), o*V(.40, 0, .62)+V(0, 1, 0), .23+.15*abs(np.cos(a))+.05*(i % 2), .056, 'star3', 6)
B3 = V(0, 1.625, .055); part(G.tube('neck3', [arch.at(np.array([.50]))[0], V(.02, 1.34, -.24), V(.01, 1.60, -.19), V(0, 1.715, -.06), V(0, 1.70, .035), B3], [(0, .042), (.5, .034), (1, .026)], 7, 12), 'star4to4'); part(bell('bell3', B3, .31, .165, seg=36, rings=16), 'star4to4'); part(G.ball('clapper3', B3+V(0, -.29, 0), .038, 8, 6, axis=(0, -1, 0)), 'star4to4')
FC0 = H.p(0, .075, -.135); fx_, fy_ = H.d(1, 0, 0), H.d(0, 1, 0)
for i in range(6):
    a = np.radians(60*i+30); u = fx_*np.cos(a)+fy_*np.sin(a); part(G.tube(f'flake{i}', [FC0+u*.06, FC0+u*.18, FC0+u*.325], [(0, .030), (.75, .026), (1, .006)], 4, 3), 'star4')
    for k in (-1, 1): b = np.radians(60*i+30+k*52); w = fx_*np.cos(b)+fy_*np.sin(b); part(G.tube(f'flakeb{i}{k+1}', [FC0+u*.185, FC0+u*.185+w*.05, FC0+u*.185+w*.105], [(0, .022), (1, .005)], 4, 2), 'star4')
BG = V(0, 1.405, .035); GH, GR = .565, .325; N5 = [V(.01, .40, -.11), V(.03, .62, -.30), V(.03, .95, -.43), V(.02, 1.25, -.40), V(.01, 1.455, -.22), V(0, 1.49, -.04), BG]
part(G.tube('neck5', N5, [(0, .075), (.25, .066), (.6, .056), (1, .044)], 10, 24), 'star5'); part(bell('bellG', BG, GH, GR, seg=60, rings=26), 'star5'); part(G.ball('clapperG', BG+V(0, -GH*.93, 0), .070, 14, 10, axis=(0, -1, 0)), 'star5')
part(G.tube('cordG', [BG+V(0, -GH*.85, 0), BG+V(-.02, -GH*1.10, .04), (BG+V(0, -GH, 0)+AR.rest)/2+V(-.02, -.03, .07), AR.rest+V(0, .07, .0), AR.rest+V(.01, -.06, .01), AR.rest+V(.02, -.13, .05)], [(0, .026), (.9, .028), (.97, .025), (1, .004)], 7, 16), 'star5')
from solids_ring import ring_tube
RC = BG+V(0, -.135, 0); RR = .375; part(ring_tube('ringG', RC, RR, .026, 30, 5), 'star5')
for i in range(6):
    a = i*np.pi/3+.26; o = V(np.sin(a), 0, np.cos(a)); q = RC+o*RR; icicle(f'candle{i}', q, o*.18+V(0, 1, 0), .20 if i % 2 else .155, .040, 'star5', 6); part(G.tube(f'spoke{i}', [BG+V(0, -.02, 0)+o*.05, BG+V(0, .0, 0)+o*.22, q], [(0, .018), (1, .018)], 4, 4), 'star5'); part(bell(f'bellc{i}', q+V(0, -.015, 0), .165, .082, seg=20, rings=9, density=.6), 'star5')
big.part = knob.part = cord.part = 'star1to4'
shapes = [body, big, knob, cord, *minis, *cloak, *base, *frill, *bang, *H.eyes, *AR.shapes, *AL.shapes, *star]; print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ joints and weights
at = lambda t: arch.at(np.array([t]))[0]; AT = (.06, .30, .52, .74); J = [K.joint('root'), K.joint('aim', 'root', V(0, .08, -.02)), K.joint('hips', 'aim', V(0, .12, -.02)), K.joint('waist', 'hips', V(0, .20, -.025)), K.joint('chest', 'waist', V(-.005, .28, -.035), tip=H.c), K.joint('head', 'chest', V(-.02, .37, -.03), tip=H.p(0, .15, 0))]
for i, t in enumerate(AT): J.append(K.joint(f'arch{i+1}', f'arch{i}' if i else 'chest', at(t), tip=at((*AT, 1)[i+1])))
J += [K.joint('bell', 'arch4', BT, tip=BT+V(0, -BH, 0)), K.joint('clapper', 'bell', BT+V(0, -.12, 0), tip=BT+V(0, -BH*.95, 0)), K.joint('cord1', 'clapper', BT+V(0, -BH*1.08, 0), tip=CORD[3]), K.joint('cord2', 'cord1', CORD[3]+V(.01, .05, .0), tip=CORD[4])]
for i in range(2): s = minis[i*2+1]; p = s.v[s.v[:, 1].argmax()]; J.append(K.joint(f'mini{i}', ('arch3', 'arch2')[i], p, tip=p+V(0, -.18, 0))); K.rigid(s, f'mini{i}'); K.rigid(minis[i*2], ('arch3', 'arch2')[i])
J += [K.joint('neck2', 'chest', V(.015, .44, -.14), tip=V(.02, .9, -.34)), K.joint('bell2', 'neck2', B2, tip=B2+V(0, -.37, 0)), K.joint('clap2', 'bell2', B2+V(0, -.10, 0), tip=B2+V(0, -.36, 0)), K.joint('neck3', 'arch3', arch.at(np.array([.52]))[0], tip=B3), K.joint('bell3', 'neck3', B3, tip=B3+V(0, -.31, 0)),
      K.joint('neck5', 'chest', V(.01, .42, -.12), tip=V(.02, 1.25, -.4)), K.joint('lust', 'neck5', BG+V(0, .06, 0), tip=RC), K.joint('bellG', 'neck5', BG, tip=BG+V(0, -GH, 0)), K.joint('clapG', 'bellG', BG+V(0, -.15, 0), tip=BG+V(0, -GH, 0))]
J += H.joints()+leaf_joints(cloak, 'hips')+leaf_joints(base, 'root')+leaf_joints(frill, 'chest')+leaf_joints(bang, 'head')+AR.joints()+AL.joints(); print(f'[rig] {len(J)} joints')
d_arch, ta = arch.dist(body.v); on = np.clip(K.smooth(.05, .012, d_arch)*K.smooth(.05, .14, ta)*(body.v[:, 2] < H.c[2]+.5)*np.where(body.v[:, 1] > .72, 1, K.smooth(-.10, -.15, body.v[:, 2]-.0)), 0, 1)
K.segments(body, dict(hips=(V(0, .10, -.02), V(0, .16, -.02), .13), waist=(V(0, .21, -.025), V(0, .25, -.03), .11), chest=(V(0, .29, -.035), V(0, .33, -.04), .095), head=(H.c+V(0, -.04, 0), H.c+V(0, .05, 0), .15)), 5); W0 = body.W; body.W = {}
K.along(body, ['chest', 'arch1', 'arch2', 'arch3', 'arch4'], [0, .08, .30, .52, .74], .07, ta); W1 = body.W; f = K.smooth(.17, .05, body.v[:, 1])*(body.v[:, 1] < .3)
body.W = {k: ((W0.get(k, 0)*(1-on)+W1.get(k, 0)*on)*(1-f)+(f if k == 'root' else 0))*np.ones(len(body.v)) for k in {*W0, *W1, 'root'}}
K.rigid(big, 'bell'); K.rigid(knob, 'clapper'); K.along(cord, ['clapper', 'cord1', 'cord2'], [0, .22, .52], .10); H.weights(); AR.weights(); AL.weights()

AN = ['arch1', 'arch2', 'arch3', 'arch4']
for s in star:
    n = s.name
    if n in ('neck2', 'neck5'): K.along(s, ['chest', n], [0, .10], .08)
    elif n == 'neck3': K.along(s, ['arch3', 'neck3'], [0, .12], .10)
    elif n == 'cordG': K.along(s, ['clapG', 'handR'], [0, .52], .34)
    elif n.startswith('icicle'): K.rigid(s, AN[int(np.searchsorted([.30, .52, .74], (.36, .45, .54, .63, .73, .83)[int(n[-1])]))])
    else: K.rigid(s, {'bell2': 'bell2', 'clapper2': 'clap2', 'bell3': 'bell3', 'clapper3': 'bell3', 'bellG': 'bellG', 'clapperG': 'clapG'}.get(n) or ('root' if n.startswith('shard') else 'head' if n.startswith('flake') else 'lust'))
def split(s, mask, name, pt):
    """moves the triangles in mask to a new shape, so that a star level can hide them"""
    import copy
    o = copy.copy(s); o.name, o.part = name, pt
    for q, t in ((o, s.t[mask]), (s, s.t[~mask])): u, inv = np.unique(t, return_inverse=True); q.t = inv.reshape(-1, 3); W, A = q.W, q.a; q.v, q.n, q.uv = q.v[u], q.n[u], q.uv[u]; q.W = {k: w[u] for k, w in W.items()}; q.a = {k: w[u] for k, w in A.items()}
    return o
neckS = split(body, (on[body.t].min(1) > .6) & (ta[body.t].min(1) > .15), 'bodyN', 'star1to4'); shapes.insert(1, neckS)

import frost_moves as mv
NECK = [np.array(j.pos) for j in J if j.name in ('arch1', 'arch2', 'arch3', 'arch4', 'bell')]
if SK:
    hl = []
    for e in H.E:
        for x, y, r in ((-.28, .42, .017), (.36, -.34, .008)): hl.append(G.ball('hl'+e.side+str(len(hl)), e.c+qrot(qfromto((0, 0, 1), e.dir), V(x*e.h*.40, y*e.h*.5, 0))+e.dir*e.h*.40, r, 10, 8)); K.rigid(hl[-1], 'eye'+e.side)
    CO = {'body': ('#fbf4d4', '#6fa85a'), 'bell': ('#fdf6dc', '#8FE9FF'), 'clapper': '#f2b93b', 'cord': ('#dfe6b8', '#7fae6a'), 'mini*': ('#fbf6df', '#c9f1fb'), 'stalk*': '#cfdba4', 'cloak*': ('#a7cf7c', '#3b7a48'), 'base*': ('#6fae58', '#3b7a48'), 'frill*': ('#fbf6df', '#d5e8b0'), 'bang*': ('#b9dc8a', '#6fae58'), 'eye*': '#1c1016', 'lid*': '#f7f1d2', 'low?': '#f7f1d2', 'hl*': '#fff6dc', 'arm*': '#dfe6b0', 'hand*': '#f7f1d2'}
    sketch.save(SK, shapes+hl, CO, J, mv.clips(J, AR, AL, NECK))
    sys.exit()

# ------------------------------------------------------------------ paint: cream and green, ice only at the mouths of the bells
G.atlas(shapes); G.occlusion(shapes, 48, .30, [['bell', 'clapper'], ['mini0'], ['mini1'], ['cord'], ['arm?', 'hand?'], ['lid?', 'lowR', 'lowL'], ['cloak?'], ['frill?'], ['base?'], ['bell2', 'clapper2'], ['bell3', 'clapper3'], ['bellG', 'clapperG'], ['bellc?', 'ringG', 'candle?', 'spoke?'], ['neck2', 'neck3'], ['neck5'], ['icicle?', 'shard?'], ['flake*'], ['cordG']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
m = c.sel('body', 'bodyN'); h = m.P[:, 1]; da, ta = arch.dist(m.P); g = C.ramp(h, [(0, '#5b4a2e'), (.07, '#6d6236'), (.16, '#4f8a4a'), (.30, '#86b566'), (.40, '#a9c97c')]); neck = C.step(.025, .004, da)*C.step(.07, .17, ta); g = C.mix(g, C.ramp(ta, [(0, '#86b566'), (.30, '#a7c57e'), (.62, '#d3cf9c'), (.88, '#cfd09a'), (1, '#93b86c')]), neck)
q = m.P-arch.at(ta); T = arch.dir(ta); side = np.cross(T, V(1, 0, 0)); ang = np.arctan2(q[:, 0], (q*side).sum(1)); tw = np.abs(np.sin(ang+ta*11)); vn = C.step(.20, .05, tw)*neck*C.step(.10, .24, ta)*C.step(.985, .90, ta); g = C.mix(g, C.lin('#eef0b4'), .45*vn)
g, fm = H.paint_face(m, g, ('#d9cd92', '#ecdfae', '#f3e9bf'), '#bcd488'); fx, fy, fz = H.loc(m.P).T/H.R; br = np.max([stroke(fx, fy, (k*.36, .545), (k*.68, .555), .052, .036) for k in (-1, 1)], 0)*(fz > 0); g = C.mix(g, C.lin('#8a9a50'), .85*br); m.col = tint_ao(g, m.ao, .9); m.height = .0016*vn; m.rough = .44+.30*C.step(.14, .04, h)+.08*fm; m.glow = C.lin('#dff2b8')*(.6*vn)[:, None]; m.put()
def paint_bell(pat, k=1.0):
    m = c.sel(pat); lo, r = m.rim, m.r; th = m.ang; o = (m.front > .5)*1.; rib = C.step(.16, .04, np.abs(np.sin(3*th+np.pi/2))); fine = C.step(.13, .04, np.abs(np.sin(6*th)))*C.step(.10, .5, lo)
    out = C.ramp(lo, [(0, '#d9d7a2'), (.03, '#d8dcae'), (.16, '#c6dfc0'), (.38, '#98d3d2'), (.68, '#7bd3ea'), (1, '#8adcee')]); top = C.step(.42, .02, m.k)*o; out = C.mix(out, C.lin('#9dc06c'), .80*top); out = C.mix(out, C.lin('#efeec2'), .35*rib*C.step(.55, .2, lo)); out = C.mix(out, C.lin('#b4e9f4'), .45*np.maximum(rib, fine*.7)*C.step(.35, .7, lo))
    inn = C.ramp(lo, [(0, '#35545a'), (.35, '#477a84'), (.75, '#6fc3d6'), (1, '#a4e6f5')]); g = np.where(o[:, None] > .5, out, inn); v = np.maximum(rib, fine)*o*C.step(.06, .22, m.k); m.col = tint_ao(g, m.ao, .9); m.height = (.0032*rib+.0014*fine)*o*k; m.rough = .40-.12*C.step(.4, .8, lo); m.glow = C.lin('#a8efff')*(.55*v*C.step(.0, .6, lo)+.05*C.step(.75, 1, lo)*o)[:, None]; m.put()
paint_bell('bell'); paint_bell('mini?', .5); paint_bell('bell2'); paint_bell('bell3', .8); paint_bell('bellG', 1.3); paint_bell('bellc?', .4)
m = c.sel('neck2', 'neck3', 'neck5'); vn = C.step(.10, .03, np.abs(np.modf(m.s+m.t*2.1)[0]-.5))*C.step(.03, .15, m.t); g = C.ramp(m.t, [(0, '#86b566'), (.30, '#a7c57e'), (.62, '#d3cf9c'), (.88, '#cfd09a'), (1, '#93b86c')]); m.col = tint_ao(C.mix(g, C.lin('#eef0b4'), .45*vn), m.ao); m.height = .0016*vn; m.rough = .44; m.glow = C.lin('#dff2b8')*(.6*vn)[:, None]; m.put()
m = c.sel('icicle?', 'shard?', 'candle?', 'flake*'); fa = C.step(.16, .02, np.abs(np.modf(m.s*5)[0]-.5)); g = C.ramp(m.t, [(0, '#3f8fae'), (.35, '#5fbcd8'), (.8, '#8fe0f2'), (1, '#bdeef8')]); m.col = tint_ao(C.mix(g, C.lin('#c4f1fa'), .45*fa), m.ao, .8); m.rough = .18; m.glow = C.lin('#8fe6fb')*(.30*fa+.10*m.t)[:, None]; m.put()
m = c.sel('ringG', 'spoke?'); m.col = tint_ao(C.ramp(m.N[:, 1]*.5+.5, [(0, '#4f8f9e'), (.6, '#86cfdc'), (1, '#b6e9f0')]), m.ao); m.rough = .26; m.glow = np.tile(C.lin('#8fe6fb')*.10, (m.n, 1)); m.put()
m = c.sel('clapper*'); m.col = tint_ao(C.ramp(m.N[:, 1], [(-1, '#ffd163'), (.2, '#eda72c'), (1, '#b8741c')]), m.ao); m.rough = .32; m.glow = C.lin('#ffc95a')*.25; m.put()
m = c.sel('cord', 'cordG'); tw = C.step(.30, .08, np.abs(np.sin(np.pi*(m.s+m.t*7)))); m.col = tint_ao(C.mix(C.ramp(m.t, [(0, '#cfc77e'), (.35, '#9cbd6a'), (.8, '#74a858'), (1, '#b8d27e')]), C.lin('#e4e2a4'), .35*tw), m.ao); m.height = .0014*tw; m.rough = .46; m.put()
m = c.sel('stalk?'); m.col = tint_ao(C.ramp(m.t, [(0, '#a7c57e'), (1, '#93b86c')]), m.ao); m.rough = .44; m.put()
paint_leaf(c, 'cloak?', '#2f6b3c', '#579a50', '#c3d88a', 6, long=True); paint_leaf(c, 'base?', '#2f6b3c', '#4f9148', '#b5d07c', 4, long=True); paint_leaf(c, 'bang?', '#5b9a4c', '#8fc062', '#d2dc94', 3)
m = c.sel('frill?'); mid = C.step(.16, .03, np.abs(m.s))*C.step(1, .7, m.t); m.col = tint_ao(C.mix(C.ramp(m.t, [(0, '#9cbd6a'), (.35, '#cfc893'), (1, '#e0d6aa')]), C.lin('#a9c274'), .4*mid), m.ao); m.height = -.0014*mid; m.rough = .46; m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', skin='#f3e9bf', light=(-.20, .02, .24), shape=lambda o, y: np.where(y < 0, 9., (1-np.clip(y, 0, 1)**1.35)*.98-np.abs(o))); FC.paint_lids(c, 'R', 'L', skin='#efe4b6'); AR.paint(c, '#86b566', '#c6d191', '#e6dcb0'); AL.paint(c, '#86b566', '#c6d191', '#e6dcb0')
TEX = os.path.join(tex_dir(), 'frost'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'frost.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')], mv.clips(J, AR, AL, NECK),
          dict(muzzle=('bell', BT+V(0, -BH*1.02, 0)), muzzle2=('bell2', B2+V(0, -.38, 0)), muzzle3=('bell3', B3+V(0, -.32, 0)), muzzle_star5=('bellG', BG+V(0, -GH*1.02, 0)), hand=('handR', AR.rest), head=('chest', V(0, 1.32, 0)), center=('waist', V(0, .5, 0)), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
