"""pea / Pod Ballista: a small vine archer with a pea pod longer than itself on the shoulder.
blender --background --factory-startup --python art/plants/pea.py -- [--geo-only]"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from artkit.glb import qrot, qaxis, qmul, qeuler, qfromto
from common import *
t0 = time.time(); V = lambda *a: np.array(a, float); U = lambda v: np.asarray(v, float)/np.linalg.norm(v)

# ------------------------------------------------------------------ layout (metres, +Z forward, the camera sees the -X side)
HEAD = V(-.075, .775, .05); FACE_DIR = V(-.95, .16, 1); FACE_DIR = FACE_DIR/np.linalg.norm(FACE_DIR)
Hq = qfromto((0, 0, 1), FACE_DIR)                                   # the head is modelled looking at +Z and turned towards the camera
hp = lambda *p: HEAD+qrot(Hq, V(*p))
POD = [V(.155, .955, -.50), V(.165, .975, -.30), V(.17, 1.00, -.02), V(.165, 1.035, .28), V(.15, 1.095, .57)]
OPEN = V(-.62, .78, 0); OPEN = OPEN/np.linalg.norm(OPEN)            # side of the slit: up and towards the camera
pod_r = [(0, .034), (.05, .066), (.16, .114), (.32, .138), (.5, .145), (.68, .136), (.82, .106), (.91, .084), (1, .092)]
pod = G.Spine(POD, pod_r, 40)
PT = [.24, .375, .51, .645, .77]; PR = [.088, .098, .102, .097, .084]

# ------------------------------------------------------------------ sculpted bodies
stem = G.Spine([V(0, -.02, -.02), V(.03, .14, -.035), V(.035, .30, -.015), V(.0, .46, .0), V(-.03, .62, .01)], [(0, .085), (.15, .078), (.45, .078), (.75, .092), (.92, .075), (1, .055)], 30)
hel = np.linspace(0, 1, 26); hc = stem.at(hel*.86); wrap = G.Spine(hc+np.stack([np.cos(hel*9.2+.6), hel*0, np.sin(hel*9.2+.6)], 1)*(.075+.02*np.sin(hel*np.pi))[:, None], [(0, .055), (.5, .044), (1, .03)], 60)
roots = [G.Spine([V(0, .10, -.02), V(.10*np.cos(a), .085, .10*np.sin(a)-.02), V(l*.75*np.cos(a+.18), .045, l*.75*np.sin(a+.18)-.02), V(l*np.cos(a+.45), -.015, l*np.sin(a+.45)-.02)], [(0, .06), (.35, .052), (.7, .038), (1, .022)], 18) for a, l in ((.35, .27), (1.75, .24), (3.0, .28), (4.25, .25), (5.35, .24))]
def body_sdf(P):
    d = stem.dist(P)[0]; d = G.smin(d, wrap.dist(P)[0], .018)
    for r in roots: d = G.smin(d, r.dist(P)[0], .04)
    return G.smax(d, -.022-P[:, 1], .02)
body = G.sculpt('body', body_sdf, (-.36, -.05, -.36), (.36, .72, .34), tris=1900, vox=.009, density=.9)

def pod_parts(P):
    d, t = pod.near(P); r = pod.r(t); c = pod.at(t); q = P-c
    r = r*(1+.055*np.cos((t-.51)/.135*2*np.pi)*K.smooth(.12, .25, t)*K.smooth(.9, .78, t))      # swells over every pea
    return d-r, t, q, r
def pod_sdf(P):
    o, t, q, r = pod_parts(P); a = pod.dir(t); keel = q @ -OPEN; o = o-.012*np.exp(-((G._L(q-(q @ -OPEN)[:, None]*-OPEN))/.022)**2)*(keel > 0)*K.smooth(.03, .2, t)   # ridge along the back
    shell = np.maximum(o, -(o+.024)); w = G.interp(t, [(0, -.03), (.10, -.03), (.17, .030), (.30, .066), (.5, .074), (.7, .066), (.82, .030), (.88, -.02), (1, -.05)])
    x = q-(q @ OPEN)[:, None]*OPEN-(q*a).sum(1)[:, None]*a; cut = G._L(x)-w; cut = np.maximum(cut, -(q @ OPEN)+.01)
    end = (t-.985)*1.32+.25*(q @ OPEN); d = G.smax(shell, -cut, .012); d = G.smax(d, ((P-pod.p[-1]) @ pod.dir(np.array([1.]))[0])+.35*np.abs(q @ OPEN)-.012, .012)
    rim = np.where(np.abs(o+.012) < .05, G.lip(o+.010, cut, .0155), 1); return G.smin(d, rim, .012)
podm = G.sculpt('pod', pod_sdf, (-.05, .70, -.68), (.42, 1.30, .70), tris=2900, vox=.0085, density=1.25)
_, podm.a['t'], q, r = pod_parts(podm.v); podm.a['inner'] = K.smooth(-.008, -.017, pod_parts(podm.v)[0]); podm.a['up'] = (q @ OPEN)/r
peas = [G.ball(f'pea{i}', pod.at(np.array([t]))[0]+OPEN*.012, V(rr, rr, rr*.98)*.98, 14, 8, axis=OPEN, density=.7) for i, (t, rr) in enumerate(zip(PT, PR))]

# head: a bud. Hood of two fused sepals around a soft face, long tip swept back
hood_tip = G.Spine([V(0, .05, -.03), V(-.01, .16, -.07), V(-.03, .225, -.16), V(-.05, .215, -.27), V(-.06, .14, -.34)], [(0, .17), (.3, .118), (.6, .066), (.85, .040), (1, .026)], 30)
def head_local(P): return qrot(glb.qinv(Hq), P-HEAD)
def hood_sdf(P):
    p = head_local(P); o = G.ellipsoid(p, (0, 0, -.015), (.205, .195, .195)); o = G.smin(o, hood_tip.dist(p)[0], .07)
    o = o-.010*np.exp(-(p[:, 0]/.02)**2)*K.smooth(-.02, .12, p[:, 1])                                   # seam ridge
    shell = np.maximum(o, -(o+.03)); y = p[:, 1]; hw = .135*np.sqrt(np.clip(1-((y+.035)/.150)**2, 0, 1))
    cut = G.ellipsoid(p, (0, -.030, .19), (.176, .150, .20)); peak = G.capsule(p, (0, .09, .25), (0, .150, .16), .03, .012); cut = G.smin(cut, peak, .04)
    d = G.smax(shell, -cut, .015); return G.smin(d, np.where(np.abs(o+.012) < .06, G.lip(o+.012, cut, .021), 1), .016)
hood = G.sculpt('hood', hood_sdf, HEAD-.44, HEAD+.42, tris=1900, vox=.0085)
p = head_local(hood.v); hood.a['hy'] = p[:, 1]; hood.a['tip'] = np.clip(hood_tip.near(p)[1], 0, 1)*(hood_tip.dist(p)[0] < .02)
def face_sdf(P):
    p = head_local(P); d = G.ellipsoid(p, (0, -.03, .005), (.168, .165, .168)); d = G.smin(d, G.ellipsoid(p, (0, -.075, .10), (.095, .06, .07)), .06)    # soft cheeks
    for s in (-1, 1): d = G.smax(d, -G.sphere(p, (s*.090, .000, .172), .038), .03)                      # shallow sockets
    return G.smin(d, G.sphere(p, (0, -.055, .172), .014), .03)
face = G.sculpt('face', face_sdf, HEAD-.25, HEAD+.25, tris=700, vox=.008, density=1.3)
p = head_local(face.v); face.a['fx'], face.a['fy'], face.a['fz'] = p.T
def front(s): k = s.a['polar']; s.t = s.t[(k[s.t] < .62).all(1)]; return G._compact(s)
EYE = [hp(s*.090, .002, .104) for s in (-1, 1)]; eye_dir = [qrot(Hq, V(s*.33, .04, 1)) for s in (-1, 1)]
E = [FC.eye(n, c+U(d)*.028, d, .108, .098, .030, 2.4) for n, c, d in zip('RL', EYE, eye_dir)]; eyes = E[0].shapes+E[1].shapes

# ------------------------------------------------------------------ leaves
def lf(name, base, d, L, w, up, curl=.3, **kw):
    d = V(*d); d = d/np.linalg.norm(d); up = V(*up); b = V(*base); n = up-d*(up @ d); n /= np.linalg.norm(n)
    pts = [b, b+d*L*.35+n*L*.10*curl, b+d*L*.72+n*L*.02*curl, b+d*L-n*L*.42*curl]
    return G.leaf(name, pts, [(0, .32*w), (.12, .62*w), (.42, w), (.7, .80*w), (.9, .36*w), (1, .03*w)], up=n, **{**dict(nu=4, nv=9, thick=.022, cup=.28, bulge=.05), **kw}), b, d
leaves = []; LJ = []
ears = [('earR', hp(-.165, .035, -.05), qrot(Hq, V(-.75, .30, -.75)), .30, .078, qrot(Hq, V(-.35, .9, .25))), ('earL', hp(.165, .035, -.05), qrot(Hq, V(.75, .30, -.75)), .26, .070, qrot(Hq, V(.35, .9, .25)))]
for n, b, d, L, w, up in ears: s, b, d = lf(n, b, d, L, w, up, .55, nv=10); leaves.append(s); LJ.append((n, 'head', b, d, L, 2))
for i, a in enumerate((-1.30, -.25, .95, 2.15, 3.45)):                                                    # collar: short cape of leaves
    d = V(np.sin(a)*.8, -.62, np.cos(a)*.8); s, b, d = lf(f'cape{i}', stem.at(np.array([.92]))[0]+V(np.sin(a), 0, np.cos(a))*.045, d, .27 if i != 3 else .30, .088, V(np.sin(a), .9, np.cos(a)), .45, cup=.15); leaves.append(s); LJ.append((f'cape{i}', 'chest', b, d, .27, 1))
for i, (a, L) in enumerate(((-2.1, .38), (-.75, .33), (.75, .34), (2.35, .37))):                         # ground rosette
    d = V(np.sin(a), .42, np.cos(a)); s, b, d = lf(f'base{i}', V(np.sin(a)*.06, .080, np.cos(a)*.06-.02), d, L, .108, V(0, 1, 0), .75, cup=.22, nv=10); leaves.append(s); LJ.append((f'base{i}', 'root', b, d, L, 2))
back = pod.at(np.array([.035]))[0]; bd = -pod.dir(np.array([.0]))[0]
for i in range(5):                                                                                        # calyx at the rear of the pod, golden tips
    a = i*2*np.pi/5+.3; u = qrot(qaxis(bd, np.degrees(a)), V(0, 1, 0)-bd*bd[1]); s, b, d = lf(f'calyx{i}', back+u*.028-bd*.02, -bd*.75+u*.72, .145, .048, u-bd*-.2, -.55, nv=7, nu=4, thick=.020); leaves.append(s)
tail = G.tube('tail', [back, back+bd*.07+V(0, .02, 0), back+bd*.125+V(0, .09, 0), back+bd*.09+V(0, .17, 0), back+bd*.005+V(0, .165, 0), back+bd*.02+V(0, .105, 0)], [(0, .042), (.3, .034), (.8, .028), (.95, .026), (1, .004)], 8, 18)

# ------------------------------------------------------------------ star parts (CONTRACT.md 13, ART.md 5)
# 2: second pod on top, 3: tripod, horn, ammunition belt, 4: third pod, leaf crest on the hood, 5: the three pods give way to one giant low gun that it rides
PC = pod.at(np.array([.5]))[0]
def pod_copy(name, off, k, tris, part, vox=.011, density=.6, q=(0, 0, 0, 1)):
    """the same pod moved and scaled (k may differ per axis); it bends with the same joints as the first one"""
    k = np.asarray(k, float)*np.ones(3); off = V(*off); loc = lambda P: PC+qrot(glb.qinv(q), P-PC-off)/k; f = lambda P: pod_sdf(loc(P))*k.min(); lo, hi = V(-.05, .70, -.68), V(.42, 1.30, .70); cr = np.array([PC+off+qrot(q, (V(*[(lo, hi)[(i >> j) & 1][j] for j in range(3)])-PC)*k) for i in range(8)])
    s = G.sculpt(name, f, cr.min(0)-.02, cr.max(0)+.02, tris=tris, vox=vox, density=density, part=part); q0 = loc(s.v); o, s.a['t'], q, r = pod_parts(q0); s.a['inner'] = K.smooth(-.008, -.017, o); s.a['up'] = (q @ OPEN)/r; s.a['ox'], s.a['oy'], s.a['oz'] = q0.T; return s
def pea_row(name, off, k, rk, tris, part, ts, q=(0, 0, 0, 1)):
    c = [(PC+V(*off)+qrot(q, (pod.at(np.array([t]))[0]+OPEN*.012-PC)*(np.asarray(k, float)*np.ones(3))), np.interp(t, PT, PR)*rk) for t in ts]; a = np.array([x for x, _ in c]); f = lambda P: np.min([G.sphere(P, x, r) for x, r in c], 0)
    s = G.sculpt(name, f, a.min(0)-.32, a.max(0)+.32, tris=tris, vox=.014, density=.4, part=part); s.a['t'] = np.interp(s.v[:, 2], [a[0, 2], a[-1, 2]], [ts[0], ts[-1]]); return s
O2, K2, O3, K3, O5, K5, Q5 = (.13, .170, -.06), .74, (.10, -.262, .20), .66, (-.165, -.565, .175), (1.80, 1.80, .68), qaxis((1, 0, 0), -22)
star = [pod_copy('podx2', O2, K2, 700, 'star2to4'), pea_row('rowx2', O2, K2, K2, 160, 'star2to4', PT[:4]), pod_copy('podx3', O3, K3, 560, 'star4to4'), pea_row('rowx3', O3, K3, K3, 130, 'star4to4', PT[:4]), pod_copy('podx5', O5, K5, 2700, 'star5', .014, 1.0, Q5), pea_row('rowx5', O5, K5, 1.22, 520, 'star5', PT, Q5)]
MD = pod.dir(np.array([.97]))[0]; ME = pod.at(np.array([1.]))[0]; onpod = lambda t, off, k, q=(0, 0, 0, 1): PC+V(*off)+qrot(q, (pod.at(np.array([t]))[0]-PC)*(np.asarray(k, float)*np.ones(3))); M5, B5 = qrot(Q5, MD), qrot(Q5, bd)
def strap(name, t, a, b, part, r=.018):
    """vine tied around two neighbouring pods"""
    (oa, ka), (ob, kb) = a, b; A_, B_ = onpod(t, oa, ka), onpod(t, ob, kb); ra, rb = np.interp(t, [q[0] for q in pod_r], [q[1] for q in pod_r])*np.array([ka, kb])+.012; u = B_-A_; u[2] = 0; L_ = np.linalg.norm(u); u /= L_; w = V(-u[1], u[0], 0); P = [A_-u*ra, A_-u*ra*.2+w*ra, (A_+B_)/2+w*(ra+rb)*.40, B_+u*rb*.2+w*rb, B_+u*rb, B_+u*rb*.2-w*rb, (A_+B_)/2-w*(ra+rb)*.40, A_-u*ra*.2-w*ra, A_-u*ra+V(0, 0, .02)]
    return G.tube(name, P, [(0, r), (1, r)], 4, 18, part=part)
star += [strap('strapA', .30, ((0, 0, 0), 1.), (O2, K2), 'star2to4'), strap('strapB', .64, ((0, 0, 0), 1.), (O2, K2), 'star2to4'), strap('strapC', .60, ((0, 0, 0), 1.), (O3, K3), 'star4to4')]
star.append(G.lathe('horn', [(0, -.05), (.060, -.045), (.082, .0), (.112, .055), (.158, .105), (.186, .122), (.196, .112), (.184, .082), (.138, .022), (.108, -.045), (0, -.075)], ME, MD, 20, density=.7, part='star3to4'))
TOP = pod.at(np.array([.58]))[0]+V(0, -.11, 0)
for n, fx, fz in (('A', -.26, .50), ('B', .50, .46), ('C', .20, -.44)):                                      # tripod of living wood, each foot curls like a fern
    o = V(fx-TOP[0], 0, fz-TOP[2]); o /= np.linalg.norm(o); f0 = V(fx, .05, fz); star.append(G.tube('leg'+n, [TOP+V(0, .03, 0), TOP+o*.10+V(0, -.10, 0), (TOP+f0)/2+o*.05+V(0, .02, 0), f0-o*.04+V(0, .10, 0), f0+o*.06, f0+o*.15+V(0, .06, 0), f0+o*.10+V(0, .14, 0), f0+o*.04+V(0, .09, 0)], [(0, .040), (.3, .046), (.6, .056), (.85, .040), (1, .012)], 7, 15, part='star3to4'))
belt = G.Spine([back+V(.0, -.02, .03), back+V(.01, -.16, -.09), V(.19, .56, -.56), V(.20, .28, -.57), V(.18, .09, -.50), V(.06, .06, -.42), V(-.08, .06, -.46)], [(0, .020), (1, .020)], 40); bd_ = [belt.at(np.array([t]))[0] for t in np.linspace(.13, .97, 8)]
def belt_sdf(P):
    d = belt.dist(P)[0]
    for q in bd_: d = G.smin(d, G.sphere(P, q, .062), .012)
    return d
bl = G.sculpt('belt', belt_sdf, (-.20, -.04, -.72), (.32, 1.02, -.32), tris=460, vox=.011, density=.5, part='star3to4'); bl.a['t'] = belt.near(bl.v)[1]; bl.a['bead'] = np.max([K.smooth(.074, .060, np.linalg.norm(bl.v-q, axis=1)) for q in bd_], 0); star.append(bl)
CB = HEAD+V(.015, .125, -.085); crown = []
for i, (az, el, L_) in enumerate(((-14, 82, .36), (12, 58, .44), (-12, 34, .48), (12, 11, .46), (-10, -12, .38))):
    e, z_ = np.radians(el), np.radians(az); d = V(np.sin(z_)*np.cos(e), np.sin(e), -np.cos(z_)*np.cos(e)); s, b, d = lf(f'crown{i}', CB+d*.03, d, L_, .078, V(-1, .15, .1), -.20, nv=8, nu=4, thick=.030, cup=.20); s.part = 'star4'; crown.append(s); LJ.append((f'crown{i}', 'head', b, d, L_, 1))
m5 = onpod(1., O5, K5, Q5); b5 = onpod(.035, O5, K5, Q5)
for i in range(8):                                                                                        # the giant pod opens like a flower at the muzzle
    a = i*2*np.pi/8+.2; u = qrot(qaxis(M5, np.degrees(a)), V(0, 1, 0)-M5*M5[1]); u = u/np.linalg.norm(u); s = lf(f'lip{i}', m5+u*.140-M5*.05, M5*.42+u*.91, .20, .090, M5-u*.4, -.25, nv=7, nu=4, thick=.034)[0]; s.part = 'star5'; star.append(s)
for i in range(6): a = i*np.pi/3+.2; u = qrot(qaxis(B5, np.degrees(a)), V(0, 1, 0)-B5*B5[1]); u = u/np.linalg.norm(u); s = lf(f'calyxx{i}', b5+u*.05-B5*.05, -B5*.55+u*.84, .24, .080, u+B5*.2, -.5, nv=7, nu=4, thick=.032)[0]; s.part = 'star5'; star.append(s)
star.append(G.tube('tailx', [b5, b5+V(0, .0, -.07), b5+V(0, .09, -.13), b5+V(0, .23, -.12), b5+V(0, .30, -.03), b5+V(0, .22, .03), b5+V(0, .15, -.02)], [(0, .068), (.3, .056), (.8, .044), (.95, .040), (1, .008)], 8, 18, part='star5'))
for n, sx, z in (('A', -1, .36), ('B', 1, .36), ('C', -1, -.10), ('D', 1, -.10)): f0 = V(sx*.27, .05, z); star.append(G.tube('foot'+n, [V(sx*.10, .20, z), V(sx*.24, .17, z), f0, f0+V(sx*.07, .0, .05), f0+V(sx*.09, .08, .08), f0+V(sx*.04, .10, .03)], [(0, .062), (.5, .060), (.9, .036), (1, .012)], 7, 12, part='star5'))
podm.a['ox'], podm.a['oy'], podm.a['oz'] = podm.v.T
for x in [podm, *peas, tail, *[s for s in leaves if s.name.startswith('calyx')]]: x.part = 'star1to4'

# ------------------------------------------------------------------ arms and hands
SH = {'R': V(-.085, .545, .02), 'L': V(.075, .56, .03)}; GRIP = {'R': pod.at(np.array([.765]))[0]+V(-.035, -.128, 0), 'L': pod.at(np.array([.50]))[0]+V(.045, -.158, 0)}
arms, hands, EL = [], [], {}
for s in 'RL':
    a, c = SH[s], GRIP[s]; m = (a+c)/2+(V(-.09, -.12, .05) if s == 'R' else V(.12, -.05, -.04)); EL[s] = m
    arms.append(G.tube('arm'+s, [a-(m-a)*.25, a, a+(m-a)*.55, m, m+(c-m)*.5, c], [(0, .036), (.2, .038), (.55, .031), (.85, .032), (1, .034)], 10, 16))
    x = V(1, 0, 0); up = V(0, 1, 0)
    def hs(P, c=c, s=s):
        d = G.ellipsoid(P, c+V(0, .012, 0), (.052, .036, .058)); k = 1 if s == 'R' else -1
        for z in (-.036, .0, .036): d = G.smin(d, G.capsule(P, c+V(-k*.022, .012, z), c+V(-k*.064, .068, z*1.12), .025, .021), .014)
        return G.smin(d, G.capsule(P, c+V(k*.02, .015, .01), c+V(k*.062, .055, .03), .023, .018), .018)
    hands.append(G.sculpt('hand'+s, hs, c-.13, c+.14, tris=360, vox=.0055, density=.9))

for s, root_ in (('R', V(.08, .64, .34)), ('L', V(.17, .50, .02))):                                         # steering levers of the giant gun, their knobs lie in the hands
    g = GRIP[s]; star.append(G.tube('lever'+s, [root_, root_*.45+g*.55+V(.05, -.02, -.03), g+V(0, -.02, 0), g+V(0, .055, 0)], [(0, .046), (.6, .032), (.85, .034), (.95, .050), (1, .030)], 7, 9, part='star5'))
shapes = [body, podm, *peas, hood, face, *eyes, *leaves, tail, *arms, *hands, *crown, *star]
print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s'); [print('   ', s.name, len(s.t)) for s in shapes if len(s.t) > 500]

# ------------------------------------------------------------------ joints
at = lambda t: stem.at(np.array([t]))[0]
J = [K.joint('root'), K.joint('aim', 'root', V(0, .09, -.02)), K.joint('hips', 'aim', at(.12)), K.joint('waist', 'hips', at(.45)), K.joint('chest', 'waist', at(.74), tip=at(1.0)), K.joint('head', 'chest', at(1.0)+V(0, .02, 0), tip=HEAD+V(0, .15, 0))]
J += [K.joint('hood1', 'head', hp(0, .19, -.06), dir=qrot(Hq, V(0, .5, -.6)), tip=hp(0, .30, -.17)), K.joint('hood2', 'hood1', hp(0, .29, -.16), dir=qrot(Hq, V(0, -.1, -1)), tip=hp(0, .25, -.33))]
J += E[0].joints('head')+E[1].joints('head')
pc = pod.at(np.array([.5]))[0]; J += [K.joint('pod', 'chest', pc-V(.03, .13, .0)), K.joint('podB1', 'pod', pod.at(np.array([.36]))[0], dir=-pod.dir(np.array([.36]))[0]), K.joint('podB2', 'podB1', pod.at(np.array([.18]))[0], dir=-pod.dir(np.array([.18]))[0]),
      K.joint('podF1', 'pod', pod.at(np.array([.62]))[0], dir=pod.dir(np.array([.62]))[0]), K.joint('podF2', 'podF1', pod.at(np.array([.82]))[0], dir=pod.dir(np.array([.82]))[0]), K.joint('muz', 'podF2', pod.at(np.array([.95]))[0], dir=pod.dir(np.array([.95]))[0])]
J += [K.joint('calyx', 'podB2', back, dir=bd), K.joint('tail1', 'calyx', back+bd*.07+V(0, .02, 0), dir=V(0, .7, -.7), tip=back+bd*.11+V(0, .14, 0))]
for i, t in enumerate(PT): J.append(K.joint(f'pea{i}', ('podB1', 'podB1', 'pod', 'podF1', 'podF2')[i], pod.at(np.array([t]))[0], dir=pod.dir(np.array([t]))[0]))
for n, par, b, d, L, k in LJ:
    J.append(K.joint(n, par, b, dir=d, tip=b+d*L*.55))
    if k == 2: J.append(K.joint(n+'_2', n, b+d*L*.5, dir=d, tip=b+d*L))
for s in 'RL': J += [K.joint('arm1'+s, 'chest', SH[s], tip=EL[s]), K.joint('arm2'+s, 'arm1'+s, EL[s], tip=GRIP[s]), K.joint('hand'+s, 'arm2'+s, GRIP[s])]
J += [K.joint('gun', 'aim', V(0, .34, .10)), K.joint('gunM', 'gun', onpod(.93, O5, K5, Q5), dir=M5)]
print(f'[rig] {len(J)} joints')

K.segments(body, dict(root=(V(0, -.05, -.02), V(0, .06, -.02), .14), hips=(at(.16), at(.40), .08), waist=(at(.46), at(.68), .08), chest=(at(.76), at(1), .08)))
low = body.v[:, 1] < .10; f = K.smooth(.19, .05, body.v[:, 1]); body.W = {k: w*(1-f)+(f if k == 'root' else 0) for k, w in body.W.items()}
K.along(podm, ['podB2', 'podB1', 'pod', 'podF1', 'podF2', 'muz'], [0, .22, .42, .60, .80, .93], .07)
for i, x in enumerate(peas): K.rigid(x, f'pea{i}')
K.along(hood, ['head', 'hood1', 'hood2'], [0, .52, .80], .16, 'tip'); K.rigid(face, 'head')
FC.weights(*E)
for x in []: K.rigid(x, x.name)
KL = {l[0]: l[-1] for l in LJ}
for s in leaves:
    if s.name.startswith('calyx'): K.rigid(s, 'calyx')
    elif KL[s.name] == 2: K.along(s, [s.name, s.name+'_2'], [0, .5], .25)
    else: K.rigid(s, s.name)
K.along(tail, ['calyx', 'tail1'], [0, .3], .2)
CH = ['podB2', 'podB1', 'pod', 'podF1', 'podF2']; CS = [0, .22, .42, .60, .80]
for s in crown: K.rigid(s, s.name)
for s in star:
    if s.name in ('podx5', 'rowx5'): K.along(s, ['gun', 'gunM'], [0, .90], .07)
    elif s.name.startswith(('podx', 'rowx')): K.along(s, CH, CS, .07)
    elif s.name.startswith('leg'): K.along(s, ['pod', 'aim'], [0, .45], .40)
    elif s.name == 'belt': K.along(s, ['calyx', 'aim'], [0, .40], .35)
    elif s.name.startswith('lever'): K.along(s, ['gun', 'hand'+s.name[-1]], [0, .45], .35)
    else: K.rigid(s, 'muz' if s.name == 'horn' else 'gunM' if s.name.startswith('lip') else 'gun' if s.part == 'star5' else 'podB1' if s.name == 'strapA' else 'podF1' if s.name == 'strapB' else 'pod')

for a, h, s in zip(arms, hands, 'RL'): K.along(a, ['chest', 'arm1'+s, 'arm2'+s, 'hand'+s], [0, .13, .56, .97], .07); K.rigid(h, 'hand'+s)
if '--sketch' in sys.argv:
    from artkit import sketch
    import pea_moves as mv
    CO = {'podx5': ('#e8ee9a', '#9cc24a'), 'podx*': ('#d9e680', '#8db644'), 'pod': ('#dfea8c', '#93bb46'), 'pea*': '#ffbe34', 'rowx*': '#ffb52a', 'horn': ('#f3cf5a', '#d99a2c'), 'lip*': ('#f6cf58', '#e08a22'), 'hood': ('#66b04e', '#2f7a3f'), 'face': '#f1e8b8', 'eye*': '#1c1016', 'lid*': '#f0e6b4', 'low?': '#f0e6b4', 'crown*': ('#8fd05a', '#2f7a3f'), 'leg*': ('#8a7a44', '#5f4a2c'), 'foot*': ('#8a7a44', '#5f4a2c'), 'lever*': '#a8823a', 'strap*': '#5f8a3a', 'belt': '#f0ac30', 'calyx*': '#8cc24e', 'tail*': '#9ccb52', 'body': ('#74b650', '#5b4a2e'), '*': ('#7fc650', '#3f8a40')}
    sketch.save(sys.argv[sys.argv.index('--sketch')+1], shapes, CO, J, mv.clips(J, GRIP, PT)); sys.exit()

# ------------------------------------------------------------------ paint
G.atlas(shapes); G.occlusion(shapes, 48, .35, [['podx2', 'rowx2', 'strapA', 'strapB'], ['podx3', 'rowx3', 'strapC'], ['podx5', 'rowx5', 'lip?', 'calyxx?'], ['tailx'], ['leg?'], ['foot?'], ['lever?'], ['belt'], ['horn'], ['crown?'], ['pea?'], ['pod', 'calyx?', 'tail'], ['hood', 'face', 'eye?', 'ear?'], ['lid?', 'low?'], ['arm?', 'hand?']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
m = c.sel('body'); g = shade(m, [(0, '#5b4a2e'), (.10, '#6d6236'), (.24, '#3f7d3d'), (.55, '#58a045'), (.72, '#74b650')], m.P[:, 1]); st = wrap.near(m.P)[0]; m.col = C.mix(g, C.lin('#a9d667'), .45*C.step(.060, .035, st)*C.step(.12, .3, m.P[:, 1])); m.rough = .46+.34*C.step(.2, .06, m.P[:, 1]); m.put()
m = c.sel('pod', 'podx?'); PL = np.stack([m.ox, m.oy, m.oz], 1); u = m.up; g = C.ramp(u, [(-1, '#7fae3f'), (-.3, '#a9cc4b'), (.4, '#cfe166'), (.8, '#eef09c')]); g = C.mix(g, C.lin('#e9c64c'), .85*C.step(.90, .985, m.t)); g = C.mix(g, C.lin('#5b9a40'), .6*C.step(.16, .04, m.t))
rib = np.abs(np.sin((np.arctan2(np.cross(PL-pod.at(m.t), OPEN) @ V(0, 0, 1), (PL-pod.at(m.t)) @ OPEN))*4+np.sin(m.t*23)*.35)); vein = C.step(.10, .02, rib)*C.step(.06, .2, m.t)*C.step(.95, .8, m.t)*(u < .45)
m.col = C.mix(C.mix(g, C.lin('#e2f09a'), .45*vein), C.lin('#4f7a34'), m.inner); sec = np.isin(m._c.sid[m._i], [i for i, x in enumerate(shapes) if x.name in ('podx2', 'podx3')]); m.col = np.where(sec[:, None], C.mix(C.mix(C.ramp(u, [(-1, '#2c6a34'), (-.2, '#3f8a3c'), (.5, '#62aa48'), (.9, '#8cc85a')]), C.lin('#e9c64c'), .85*C.step(.90, .985, m.t)), C.mix(C.lin('#b9dc7a'), C.lin('#2c4a22'), m.inner), np.maximum(.40*vein, m.inner)), m.col); m.col = tint_ao(m.col, m.ao); m.height = .0012*vein; m.rough = .36+.12*m.inner; m.glow = C.lin('#d8f07a')*(vein*.55*(1-m.inner))[:, None]; m.put()
m = c.sel('pea?', 'rowx?'); m.col = tint_ao(C.ramp(m.N @ OPEN, [(-1, '#d98a1a'), (0, '#eda423'), (.6, '#ffbe34'), (1, '#ffdc74')]), m.ao); m.rough = .30; m.glow = C.lin('#ffbf3a')*(.8*C.step(-.4, .9, m.N @ OPEN))[:, None]; m.put()
m = c.sel('belt'); g = C.ramp(m.N @ U(V(-.6, .7, -.2)), [(-1, '#d98a1a'), (0, '#eda423'), (.6, '#ffbe34'), (1, '#ffdc74')]); m.col = tint_ao(C.mix(C.lin('#5f8a3a'), g, C.step(.25, .7, m.bead)), m.ao); m.rough = .34; m.glow = C.lin('#ffbf3a')*(.5*C.step(.4, .9, m.bead)*C.step(-.4, .9, m.N[:, 1]))[:, None]; m.put()
m = c.sel('horn'); k = m.r; ins = m.front > .5; g = np.where(ins[:, None], C.ramp(k, [(0, '#3c4a1c'), (.07, '#6b6a22'), (.13, '#d9a233'), (.19, '#ffe08a')]), C.ramp(k, [(.09, '#8fb846'), (.13, '#cfc24e'), (.19, '#f0b93c')])); fl = .5+.5*np.cos(10*m.ang); m.col = tint_ao(C.mix(g, C.lin('#fff0b0'), .22*fl*C.step(.09, .17, k)), m.ao); m.height = .002*fl; m.rough = .40; m.glow = C.lin('#ffcf66')*(.35*fl*ins*C.step(.08, .16, k))[:, None]; m.put()
m = c.sel('leg?', 'foot?', 'lever?'); n = C.fbm(m.P*[1, .35, 1], 16, 3, 5); rg = np.abs(np.sin(m.s*np.pi*5+4*n)); vn = C.step(.10, .03, np.abs(np.modf(m.s*2+m.t*1.5+.15*n)[0]-.5)); g = C.ramp(m.t+.35*(n-.5), [(0, '#7f8a3e'), (.25, '#84683a'), (.7, '#6a4c2a'), (1, '#8c9a48')]); m.col = tint_ao(C.mix(C.mix(g, C.lin('#3f2c18'), .45*C.step(.35, .08, rg)), C.lin('#c7b56a'), .30*vn), m.ao); m.height = .004*rg; m.rough = .72; m.glow = C.lin('#e2f58a')*(.45*vn)[:, None]; m.put()
m = c.sel('strap?'); m.col = tint_ao(C.ramp(np.abs(np.sin(m.t*40+m.s*6)), [(0, '#3f6e2e'), (1, '#7fae46')]), m.ao); m.rough = .5; m.put()
m = c.sel('lip?'); mid = C.step(.14, .02, np.abs(m.s))*C.step(1, .75, m.t); g = C.ramp(m.t, [(0, '#c9781c'), (.35, '#f0a92c'), (1, '#ffe082')]); g = C.mix(g, C.lin('#c9781c'), .4*mid); m.col = tint_ao(C.mix(g, C.lin('#fff0b8'), .5*C.step(.6, 1, np.abs(m.s))), m.ao); m.height = -.002*mid; m.rough = .42; m.glow = C.lin('#ffcf66')*(.5*mid*(m.side > .5))[:, None]; m.put()
m = c.sel('hood'); g = C.ramp(m.hy, [(-.2, '#235c37'), (0, '#2f7a3f'), (.15, '#459647'), (.26, '#66b04e')]); g = C.mix(g, C.lin('#e6cf5d'), .75*C.step(.72, 1., m.tip)); ph = head_local(m.P); rimd = np.abs(G.smin(G.ellipsoid(ph, (0, -.030, .19), (.176, .150, .20)), G.capsule(ph, (0, .09, .25), (0, .150, .16), .03, .012), .04)); m.col = tint_ao(C.mix(g, C.lin('#e9c955'), .9*C.step(.030, .018, rimd)*(ph[:, 2] > .02)), m.ao)
az = np.arctan2(ph[:, 0], ph[:, 2]-.02)*8/(2*np.pi); vv = C.step(.085, .03, np.abs(az-np.round(az)))*C.step(.035, .06, rimd)*C.step(-.17, -.02, ph[:, 1])*C.step(.95, .6, m.tip); m.col = C.mix(m.col, C.lin('#9fd06a'), .45*vv); m.height = .0022*vv; m.glow = C.lin('#d8f07a')*(.5*vv)[:, None]; m.rough = .42; m.put()
m = c.sel('face'); g = C.ramp(m.fy, [(-.2, '#d9d28c'), (-.08, '#eee3ab'), (.08, '#f6ecc0')]); ck = sum(np.exp(-(((m.fx-s*.115)/.036)**2+((m.fy+.082)/.026)**2)) for s in (-1, 1)); m.col = tint_ao(C.mix(g, C.lin('#f2795a'), .55*ck), m.ao, .8); m.rough = .55; br = np.maximum(*[stroke(m.fx, m.fy, (s*.044, .060), (s*.122, .086), .0125, .0085) for s in (-1, 1)])*(m.fz > 0); m.col = C.mix(m.col, C.lin('#4d6a2c'), .92*br); m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', light=(-.30, .12, .25)); FC.paint_lids(c, 'R', 'L', skin='#f0e6b4')
for pat, a, b, e in (('ear*', '#3b8641', '#7cc254', '#d6e98a'), ('cape*', '#2f7340', '#5fae49', '#c4e27a'), ('base*', '#2f6b3c', '#4f9a45', '#a5d565'), ('calyx*', '#4c9340', '#9ccb52', '#f0cf58'), ('crown*', '#235c37', '#4fa348', '#f0cf58')): paint_leaf(c, pat, a, b, e)
m = c.sel('tail', 'tailx'); m.col = tint_ao(C.ramp(m.t, [(0, '#5aa244'), (.6, '#93cf58'), (1, '#e8cf5a')]), m.ao); m.rough = .42; m.put()
m = c.sel('armR', 'armL'); m.col = tint_ao(C.ramp(m.t, [(0, '#4f9540'), (1, '#86c953')]), m.ao); m.rough = .44; m.put()
m = c.sel('handR', 'handL'); m.col = tint_ao(C.ramp(m.N[:, 1], [(-1, '#6db54a'), (1, '#a4da62')]), m.ao); m.rough = .44; m.put()
TEX = os.path.join(tex_dir(), 'pea'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ clips and export
import importlib.util
spec = importlib.util.spec_from_file_location('pea_moves', os.path.join(HERE, 'pea_moves.py')); mv = importlib.util.module_from_spec(spec); spec.loader.exec_module(mv)
muz = pod.at(np.array([1.]))[0]
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'pea.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')],
          mv.clips(J, GRIP, PT), dict(muzzle=('muz', muz), muzzle2=('podF2', onpod(1., O2, K2)), muzzle3=('podF2', onpod(1., O3, K3)), muzzle_star5=('gunM', m5+M5*.05), hand=('handR', GRIP['R']), head=('head', HEAD+V(0, .28, 0)), center=('waist', V(0, .5, 0)), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
