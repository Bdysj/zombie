"""Everything that stands around the board: glasshouse wall, plants, graves, dead trees, fence. Moonlight is baked, nothing here is brighter than L* 20.
blender --background --factory-startup --python art/arena/garden.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), os.path.join(ROOT, 'art', 'plants'), HERE]
import copy
import numpy as np
from artkit import geo as G, paint as C, glb
from artkit.glb import qrot, qaxis
from common import tint_ao, tex_dir
from solids import *
from light import *
from trim import trim
t0 = time.time(); PROPS = {}


def leaf(name, b, a, L, w, rise, droop, nu=2, nv=5, thick=.03, petal=False, cup=.22):
    d = V(np.sin(a), 0, np.cos(a)); q = [b, b+d*L*.35+V(0, L*rise*.62, 0), b+d*L*.72+V(0, L*rise*.80-L*droop*.15, 0), b+d*L+V(0, L*rise*.55-L*droop*.55, 0)]; wd = G.petal_width(w) if petal else [(0, .20*w), (.18, .66*w), (.45, w), (.74, .78*w), (.93, .32*w), (1, .05*w)]
    return G.leaf(name, q, wd, up=V(0, 1, 0)-d*.2, nu=nu, nv=nv, thick=thick, cup=cup, tip=1.3)
def rosette(tag, n, L, w, rise, droop, seed, rings=2, **kw):
    r = np.random.default_rng(seed); out = []
    for j in range(rings):
        m = n-2*j
        for i in range(m): a = i*2*np.pi/m+j*.5+r.normal(0, .12); out.append(leaf(f'{tag}_leaf{j}{i}', V(np.sin(a)*.05, .02+.05*j, np.cos(a)*.05), a, L*(1-.30*j)*r.uniform(.88, 1.1), w*(1-.18*j), rise*(1+.75*j), droop*(1-.4*j), **kw))
    return out
PROPS['hosta'] = rosette('hosta', 8, .80, .23, .55, .55, 1)
PROPS['palm'] = rosette('palm', 7, 1.30, .17, .85, .95, 2, rings=2, nv=6)
PROPS['fern'] = rosette('fern', 8, .64, .095, .75, .9, 3, rings=1, thick=.02)
PROPS['big'] = rosette('big', 5, .95, .36, .95, .75, 4, rings=1, nu=4, nv=6, petal=True, thick=.04)
PROPS['hostaD'] = rosette('hostaD', 7, .66, .20, .50, .55, 11)                                              # D: the dark ones that stand behind a tower
PROPS['fernD'] = rosette('fernD', 8, .60, .095, .70, .9, 13, rings=1, thick=.02)
def bush(tag, seed):
    r = np.random.default_rng(seed); c = [(V(r.uniform(-.42, .42), r.uniform(.24, .5), r.uniform(-.25, .3)), r.uniform(.28, .42)) for _ in range(6)]
    def f(P):
        d = 9.
        for p, q in c: d = G.smin(d, G.sphere(P, p, q), .10)
        d = d-.045*np.sin(P[:, 0]*15+np.sin(P[:, 1]*13))*np.sin(P[:, 1]*15+.6)*np.sin(P[:, 2]*15+np.sin(P[:, 0]*11)); return G.smax(d, -P[:, 1], .03)
    o = [G.sculpt(tag+'_blob', f, (-1.1, -.05, -.95), (1.1, 1.15, .95), tris=230, vox=.03, density=.7)]
    for i in range(9): p, q = c[i % 6]; a = r.uniform(0, 6.28); d = V(np.sin(a)*.75, .65, np.cos(a)*.75); o.append(leaf(f'{tag}_leaf{i}', p+U(d)*q*.88, a, .30, .085, .7, .5, nv=4, thick=.02))
    return o
PROPS['bushA'], PROPS['bushB'] = bush('bushA', 5), bush('bushB', 9)
PROPS['pot'] = [prism('pot_clay', chamfer([(.20, 0), (.27, .30), (.31, .31), (.31, .40), (.25, .40), (.24, .34)], .010), 9, .0)]+[s for s in rosette('pot', 7, .55, .14, .9, .7, 6, rings=1, nv=4) for _ in [s.v.__iadd__([0, .34, 0])]]


def slab(name, pts, thick, y=0., b=.03):
    """gravestone: outline in x,y with cut edges, lying in the plane z = 0"""
    p = np.array(pts, float); c = p.mean(0); q = p+(c-p)/np.linalg.norm(c-p, axis=1, keepdims=True)*b; n = len(p); z = thick/2; v = np.concatenate([np.c_[q, np.full(n, z)], np.c_[p, np.full(n, z-b)], np.c_[p, np.full(n, -z+b)], np.c_[q, np.full(n, -z)]]); t = [(0, i, i+1) for i in range(1, n-1)]+[(3*n, 3*n+i+1, 3*n+i) for i in range(1, n-1)]
    for r in range(3):
        for i in range(n): j = (i+1) % n; t += [(r*n+i, (r+1)*n+i, (r+1)*n+j), (r*n+i, (r+1)*n+j, r*n+j)]
    uv = np.concatenate([q, p*1.0+(p-c)*.10, (p+(p-c)*.10)*[-1, 1]+[2.4, 0], q*[-1, 1]+[2.4, 0]]); t = np.array(t); v[:, 1] += y; cen = v.mean(0)
    f = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); bad = (f*(v[t].mean(1)-cen)).sum(1) < 0; t[bad] = t[bad][:, ::-1]
    S = [np.isin(t, np.arange(0, 2*n)).all(1), ~np.isin(t, np.arange(0, 2*n)).all(1)]; s = shape(name, v, t, uv); return s
arch = lambda w, h, n=7: [(-w, 0), (w, 0), (w, h-w)]+[(w*np.cos(a), h-w+w*.95*np.sin(a)) for a in np.linspace(0, np.pi, n)[1:-1]]+[(-w, h-w)]
PROPS['graveA'] = [block('stone_a0', (.95, .16, .42), (0, 0, 0), 0, .03), slab('stone_a1', arch(.36, 1.02), .20, .14)]
PROPS['graveB'] = [block('stone_b0', (.80, .20, .46), (0, 0, 0), 0, .03), block('stone_b1', (.54, .14, .32), (0, .20, 0), 0, .025), slab('stone_b2', [(-.10, 0), (.10, 0), (.10, .50), (.34, .50), (.34, .70), (.10, .70), (.10, .98), (-.10, .98), (-.10, .70), (-.34, .70), (-.34, .50), (-.10, .50)], .17, .33, .018)]
PROPS['graveC'] = [block('stone_c0', (.9, .13, .40), (0, 0, 0), 0, .03), slab('stone_c1', [(-.36, 0), (.36, 0), (.36, .46), (.20, .40), (.08, .58), (-.10, .52), (-.22, .74), (-.36, .66)], .20, .11), block('stone_c2', (.34, .16, .24), (.52, 0, .34), 35, .03, .02, 5)]
PROPS['pillar'] = [block('stone_p0', (.62, .16, .62), (0, 0, 0), 0, .03), prism('stone_p1', chamfer([(.25, .16), (.25, .22), (.20, .27), (.185, .95), (.185, 1.05)], .012), 8, .15, warp=lambda v: v-np.stack([0*v[:, 0], (v[:, 1] > 1.0)*(.16+.6*v[:, 0]), 0*v[:, 0]], 1))]
def tree(tag, seed):
    r = np.random.default_rng(seed); o = [G.tube(tag+'_wood0', [V(0, -.05, 0), V(.06, .55, .02), V(-.05, 1.2, .0), V(.10, 1.9, -.05), V(.05, 2.7, -.1)], [(0, .22), (.12, .15), (.6, .10), (1, .05)], 7, 9)]
    for i in range(4): a = i*2*np.pi/4+.6; o.append(G.tube(f'{tag}_wood_r{i}', [V(0, .14, 0), V(np.sin(a)*.26, .07, np.cos(a)*.26), V(np.sin(a+.4)*.50, -.03, np.cos(a+.4)*.50)], [(0, .10), (1, .025)], 5, 4))
    for i in range(6): a = r.uniform(0, 6.28); y = 1.0+.28*i; b = V(.0, y, 0); d = V(np.sin(a), .55, np.cos(a)); o.append(G.tube(f'{tag}_wood_b{i}', [b, b+d*.35, b+d*.62+V(r.uniform(-.2, .2), .1, r.uniform(-.2, .2)), b+d*.95+V(r.uniform(-.2, .2), .42, 0)], [(0, .065), (.6, .035), (1, .008)], 4, 5))
    return o
PROPS['tree'] = tree('tree', 3)
PROPS['wall'] = [block(f'brick_w{i}', ((1.18, .78)[i], .40, .30), ((-.41, .60)[i], 0, 0), 0, .02, .006, i) for i in range(2)]+[block('brick_cap', (2.02, .09, .40), (0, .415, 0), 0, .02)]
H = 3.1; PROPS['frame'] = [rod('iron_l', (-1, .49, 0), (-1, H, 0), .042), rod('iron_m', (0, .49, 0), (0, H, 0), .026)]+[rod(f'iron_h{i}', (-1, y, 0), (1, y, 0), .024) for i, y in enumerate((1.05, 1.62, 2.2))]+[rod('iron_foot', (-1, .52, 0), (1, .52, 0), .034)]
PROPS['fence'] = [rod(f'iron_f{i}', (-.8+.4*i, .03, 0), (-.8+.4*i, .98, 0), .020) for i in range(5)]+[gem(f'iron_t{i}', 4, [(.040, 0, 0)], (0, .13, 0), (0, -.02, 0), (-.8+.4*i, .98, 0)) for i in range(5)]+[rod(f'iron_g{i}', (-1, y, 0), (1, y, 0), .022) for i, y in enumerate((.25, .80))]
PROPS['stones'] = [block(f'stone_s{i}', (.30-.05*i, .16-.03*i, .24-.03*i), p, 40*i, .03, .02, 30+i) for i, p in enumerate(((0, 0, 0), (.30, 0, .10), (.08, 0, .30)))]
UNIQ = [s for p in PROPS.values() for s in p]
for s in UNIQ: s.density = .45 if s.name.startswith(('iron', 'tree')) else .8
G.atlas(UNIQ, .003)
from mathutils.bvhtree import BVHTree
from mathutils import Vector
for nm, p in PROPS.items():
    G.occlusion(p, 40, .5); off = 0; vs, ts = [], []
    for s in p: vs.append(s.v); ts.append(s.t+off); off += len(s.v)
    bv = BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(ts).tolist(), all_triangles=True); D = [Vector(U(MOON+e)) for e in ((0, 0, 0), (.06, 0, .05), (-.06, 0, .05), (.0, 0, -.07))]
    for s in p: s.a['sun'] = np.array([np.mean([bv.ray_cast(Vector(q+n_*.012), d)[0] is None for d in D]) for q, n_ in zip(s.v, s.n)])
print(f'[light] {time.time()-t0:.0f}s')
c = C.Canvas(UNIQ, 1024)
def done(m, g, k): m.col = np.minimum(baked(tint_ao(g, m.ao, .9)*k, m.N, m.ao, m.sun)*(.55+.45*C.step(0, .55, m.P[:, 1]))[:, None], 1); m.put()
m = c.sel('*_leaf*'); s_, t_ = m.s, m.t; v = C.veins(s_, t_, 4, width=.07)*(m.side > .5); hue = np.modf(np.abs(m.P[:, 0]*0+m._c.sid[m._i]*.618))[0]; g = C.ramp(t_, [(0, '#1d4a34'), (.5, '#33703f'), (1, '#5c9a4c')]); g = C.mix(g, C.lin('#2c6a5a'), .45*(hue > .6)); g = C.mix(g, C.lin('#a9cf7a'), .40*v+.35*C.step(.72, 1, np.abs(s_))); done(m, g, np.where(np.isin(m._c.sid[m._i], [i for i, s in enumerate(UNIQ) if s.name.split('_')[0].endswith('D')]), .085, .170)[:, None])
m = c.sel('*_blob'); n = C.fbm(m.P, 9, 3, 4); done(m, C.ramp(n, [(.25, '#183d2c'), (.5, '#2f6a3c'), (.75, '#57924a')]), .165)
m = c.sel('stone_*'); n = C.fbm(m.P+3, 6, 3, 8); n2 = C.fbm(m.P, 24, 2, 5); g = C.ramp(.45+.9*(n-.5)+.3*(n2-.5)+.18*(m.N[:, 1] > .7), [(0, '#3c3a4e'), (.5, '#6a6880'), (1, '#9895b0')]); g = C.mix(g, C.lin('#3f5a44'), .55*C.step(.58, .68, C.fbm(m.P+7, 5, 3, 3)))
y_, x_ = m.P[:, 1], m.P[:, 0]; carve = (m.N[:, 2] > .8)*(np.abs(x_) < .20)*(np.abs(np.modf(y_/.13+.2)[0]-.5) < .10)*(y_ > .45)*(y_ < .85); done(m, C.mix(g, C.lin('#1c1a28'), .6*carve), .160)
m = c.sel('*_wood*'); r = np.abs(np.sin(m.s*np.pi*7+3*C.fbm(m.P, 5, 2, 2))); done(m, C.ramp(r, [(0, '#2a2430'), (1, '#5d5262')]), .24)
m = c.sel('brick_*'); n = C.fbm(m.P+1, 8, 3, 6); done(m, C.ramp(n, [(.2, '#4a4438'), (.5, '#777060'), (.8, '#9c957e')]), .150)
m = c.sel('iron_*'); n = C.fbm(m.P+1, 6, 3, 6); done(m, C.ramp(n, [(.2, '#1f3a38'), (.6, '#3f6a60'), (.85, '#6b8f7c')]), .24)
m = c.sel('pot_clay'); n = C.fbm(m.P+1, 8, 3, 6); done(m, C.ramp(n, [(.2, '#6b3a28'), (.8, '#a8664a')]), .165)
print('L* median', {k: int(np.median(Lstar(c.sel(k).col if c.sel(k).col is not None else c.col[c.sel(k)._i]))) for k in ('*_leaf*', '*_blob', 'stone_*', 'brick_*', 'iron_*', '*_wood*')})
TEX = os.path.join(tex_dir(), 'garden_base.png'); C.png(TEX, C.srgb(c._full(c.col, 0)/GROUND))

# ------------------------------------------------------------------ planting plan: prop, x, z, turn, size. Plants on the left, graves on the right, low things in front
PLAN = [(k, -17+2*i, -7.15, 0, 1) for i in range(9) for k in ('wall', 'frame')]+[('wall', 1.15, -7.25, 4, .96), ('stones', 2.6, -7.0, 20, 1.3)]
PLAN += [('fence', 4.4+2*i, -7.6+.10*i, -2, 1.05) for i in range(5)]
PLAN += [('big', -10.3, -6.1, 0, 1.0), ('hostaD', -8.3, -5.9, 20, 1.0), ('fernD', -6.9, -5.6, 0, 1.0), ('palm', -5.5, -6.3, -15, .9), ('bushA', -4.2, -5.6, 0, .9), ('hosta', -3.0, -5.25, -25, .85), ('pot', -1.75, -5.1, 10, 1.05), ('fern', -.55, -5.55, 0, 1.1), ('bushB', -10.9, -4.2, 0, 1.1), ('hostaD', -9.2, -4.4, 40, .85)]
PLAN += [('hostaD', -9.9, -1.9, 15, .95), ('fernD', -9.7, 1.75, 0, 1.0), ('bushB', -10.4, .3, -10, 1.0), ('big', -9.5, 5.3, -10, .8), ('hosta', -7.4, 5.95, 10, .72), ('fern', -5.5, 5.6, 25, .8), ('bushA', -8.9, 6.9, 10, .8), ('fern', -1.6, 6.2, 0, .7)]
PLAN += [('graveA', 2.3, -5.3, 8, 1.0), ('graveB', 4.1, -5.7, -10, 1.05), ('graveC', 5.7, -5.05, 12, 1.0), ('graveA', 7.4, -6.0, -6, 1.12), ('graveB', 9.5, -5.2, -14, 1.0), ('tree', 3.2, -7.0, 0, 1.15), ('tree', 10.4, -6.4, 25, 1.0), ('pillar', 1.0, -5.0, 0, .95), ('fern', 6.6, -4.75, 10, .7), ('graveC', 9.7, -1.7, -12, .95), ('graveA', 9.75, 1.7, -8, .9), ('pillar', 10.6, .2, 20, 1.0), ('stones', 9.2, -.6, 0, .9)]
PLAN += [('graveC', 7.0, 6.1, -8, .72), ('stones', 5.2, 5.6, 40, 1.1), ('graveA', 9.4, 5.6, -10, .72), ('fern', 2.8, 6.1, 0, .7), ('stones', 1.0, 5.5, 100, .9), ('fern', 8.4, 6.9, 0, .8)]
# written for five rows; everything behind the board moved back by one cell, the strip in front is narrow and low now
FRONT = [('big', -10.4, 6.2, -10, .75), ('graveA', 10.4, 6.2, -10, .7)]      # only the corners: the strip in front of the board lies under the cards
PLAN = [(k, x, z-1.3 if z < -4.3 else z, yaw, s) for k, x, z, yaw, s in PLAN if z < 5]+FRONT
# Keep the glasshouse and the skyline intact; move side beds and foreground props
# out with the tower courts, without scaling or stretching any leaves or fence panels.
from layout import CELL, COLS
PLAN = [(k, x + np.sign(x)*(COLS-5)*CELL if z > -5 else x, z, yaw, s)
        for k, x, z, yaw, s in PLAN]
out = []
for i, (k, x, z, yaw, s) in enumerate(PLAN):
    q = qaxis((0, 1, 0), yaw)
    for p in PROPS[k]: o = copy.copy(p); o.v = qrot(q, p.v*s)+[x, 0, z]; o.n = qrot(q, p.n); o.a = {}; o.W = {}; out.append(o)
full = sum(len(o.t) for o in out); print(f'[trim] {full} -> {trim(out)} triangles'); glb.write_static(os.path.join(ROOT, 'art', 'out', 'arena', 'garden.glb'), [dict(name='garden', shapes=out)], [glb.Material('garden', TEX, rough=1., metal=0.)]); print(f'[done] {time.time()-t0:.0f}s')
