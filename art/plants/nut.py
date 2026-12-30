"""nut / Walnut Doorkeeper: squat glowing kernel with a leaf beard, holding the two halves of its own shell as doors.
blender --background --factory-startup --python art/plants/nut.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path[:0] = [os.path.join(ROOT, 'art', 'pipeline'), HERE]
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from artkit.glb import qrot, qaxis, qmul, qeuler, qfromto
from common import *
t0 = time.time(); V = lambda *a: np.array(a, float); U = lambda v: np.asarray(v, float)/np.linalg.norm(v)

# The shells are modelled CLOSED around BALL; the open stance lives in nut_moves.py. Camera side is -X.
HB = .13; BALL = V(0, .475, 0); SR = V(.40, .45, .42); TH = .062
BODY = V(0, .60, -.02); FACE = V(-1.0, .13, 1); FACE = FACE/np.linalg.norm(FACE); Fq = qfromto((0, 0, 1), FACE)

# ------------------------------------------------------------------ shells
def furrow(P):
    """0 on the plump ridges, 1 in the furrows: wavy meridians from pole to pole with soft cross links"""
    p = (P-BALL)/SR; ph = np.arctan2(p[:, 0], p[:, 2]); y = np.clip(p[:, 1], -1, 1); w = C.fbm(P+7, 3.2, 2, 3)-.5; pole = C.step(1.0, .72, np.abs(y))
    a = np.abs(np.sin(ph*4.0+.9*np.sin(y*4.4+1.3*np.sin(ph*2))+w*2.6+.8)); b = np.abs(np.sin(y*6.2+1.5*np.sin(ph*4+.7)+w*2.4)); return np.maximum(C.step(.50, .0, a), .62*C.step(.34, .0, b))*pole
MOSS = [((-.17, .37, .10), .105), ((-.07, .43, .02), .09), ((-.26, .29, .03), .075), ((-.20, .33, -.10), .085), ((-.10, .385, .17), .06), ((.16, .38, .06), .10), ((.25, .30, -.02), .08), ((.12, .42, -.08), .075), ((.24, .27, .13), .055)]
def moss_d(P):
    d = 9.
    for o, r in MOSS: d = G.smin(d, G.sphere(P, BALL+V(*o), r), .035)
    return d
def shell_sdf(sx):
    def f(P):
        o = G.ellipsoid(P, BALL, SR); o = np.where(np.abs(o) < .12, o+.024*furrow(P)-.010*C.step(.012, -.012, moss_d(P)), o); i = G.ellipsoid(P, BALL, SR-TH); x = P[:, 0]*sx; d = G.smax(np.maximum(o, -i), -(x-.008), .014)
        rim = G.lip(G.ellipsoid(P, BALL, SR-.022), x-.030, .034); d = G.smin(d, rim, .022)                                   # rolled edge along the seam
        c = V(sx*HB, BALL[1], 0); bar = G.capsule(P, c+V(0, -.42, 0), c+V(0, .42, 0), .034, .034)                          # door handle: the inner partition of the nut
        return G.smin(d, np.maximum(bar, G.ellipsoid(P, BALL, SR-.02)), .035)
    return f
def make_shell(n, sx): lo = V(-.02 if sx > 0 else -.46, -.03, -.48); hi = V(.46 if sx > 0 else .02, .97, .48); return G.sculpt(n, shell_sdf(sx), lo, hi, tris=2050, vox=.0085, density=1.0, detail=True)
shR, shL = make_shell('shellR', -1), make_shell('shellL', 1)
for s in (shR, shL): s.a['inn'] = K.smooth(.02, .035, -G.ellipsoid(s.v, BALL, SR)); s.a['seam'] = np.abs(s.v[:, 0])

# ------------------------------------------------------------------ kernel body
def loc(P): return qrot(glb.qinv(Fq), P-BODY)
def folds(P):
    """soft brain-like lobes of a walnut kernel on the sides and back, mirrored, none on the face"""
    q = P-BODY; az = np.arctan2(np.abs(q[:, 0]), q[:, 2]); y = q[:, 1]; w = C.fbm(np.stack([np.abs(q[:, 0]), y, q[:, 2]], 1)+5, 3.0, 2, 21)-.5
    a = np.abs(np.sin(y*10.5+1.2*np.sin(az*2.6+.4)+w*2)); b = np.abs(np.sin(az*3.1+1.3*np.sin(y*9)+w*2)); p = loc(P); mask = C.step(.20, .31, np.hypot(p[:, 0]*.95, (p[:, 1]-.05)*1.1)+.5*(p[:, 2] < 0))*C.step(-.34, -.2, y); return np.maximum(C.step(.46, 0, a), .7*C.step(.36, 0, b))*mask
def body_sdf(P, relief=.004):
    d = G.ellipsoid(P, BODY+V(0, -.06, 0), (.315, .30, .29)); d = G.smin(d, G.ellipsoid(P, BODY+V(0, .15, 0), (.245, .235, .235)), .10); p = loc(P)
    d = np.where(np.abs(d) < .1, d+relief*folds(P), d); d = d+(.006+relief)*np.exp(-(P[:, 0]/.030)**2)*C.step(.16, .3, P[:, 1]-BODY[1])           # crown cleft
    for s in (-1, 1): d = G.smax(d, -G.sphere(p, (s*.092, .078, .256), .044), .030)
    brow = np.minimum(G.capsule(p, (-.180, .146, .170), (-.034, .116, .244), .036, .046), G.capsule(p, (.180, .146, .170), (.034, .116, .244), .036, .046)); d = G.smin(d, brow, .03)                      # heavy brow fold
    return G.smin(d, G.ellipsoid(p, (0, .035, .262), (.040, .046, .040)), .035)                                                          # nose bump
body = G.sculpt('body', body_sdf, BODY-.44, BODY+.48, tris=2750, vox=.0085, density=1.2, detail=lambda P: body_sdf(P, .020)); p = loc(body.v); body.a['fx'], body.a['fy'], body.a['fz'] = p.T
EYE = [BODY+qrot(Fq, V(s*.090, .076, .196)) for s in (-1, 1)]; ED = [qrot(Fq, V(s*.30, .02, 1)) for s in (-1, 1)]
def front(s): k = s.a['polar']; s.t = s.t[(k[s.t] < .62).all(1)]; return G._compact(s)
E = [FC.eye(n, c+U(d)*.026, d, .078, .080, .026, 3.0) for n, c, d in zip('RL', EYE, ED)]; eyes = E[0].shapes+E[1].shapes

# ------------------------------------------------------------------ leaves: beard, moustache, plume
def lf(name, base, d, L, w, up, curl=.3, wid=None, **kw):
    d = V(*d); d = d/np.linalg.norm(d); up = V(*up); b = V(*base); n = up-d*(up @ d); n /= np.linalg.norm(n); pts = [b, b+d*L*.35+n*L*.12*curl, b+d*L*.72+n*L*.02*curl, b+d*L-n*L*.40*curl]
    return G.leaf(name, pts, wid(w) if wid else [(0, .45*w), (.15, .78*w), (.45, w), (.72, .78*w), (.92, .34*w), (1, .03*w)], up=n, **{**dict(nu=4, nv=8, thick=.024, cup=.22, bulge=.06), **kw}), b, d
F = lambda *p: BODY+qrot(Fq, V(*p)); D = lambda *p: qrot(Fq, V(*p)); leaves, LJ = [], []
for n, b, d, L, w, c in (('beard0', (0, -.055, .262), (0, -1, .30), .30, .082, .5), ('beard1R', (-.075, -.045, .250), (-.28, -1, .26), .25, .068, .5), ('beard1L', (.075, -.045, .250), (.28, -1, .26), .25, .068, .5),
                         ('beard2R', (-.150, -.020, .215), (-.62, -.9, .20), .19, .056, .5), ('beard2L', (.150, -.020, .215), (.62, -.9, .20), .19, .056, .5)):
    s, b2, d2 = lf(n, F(*b), D(*d), L, w, D(0, .25, 1), c); leaves.append(s); LJ.append((n, 'head', b2, d2, L, 1))
for s, n in ((-1, 'stacheR'), (1, 'stacheL')): x, b2, d2 = lf(n, F(s*.012, .012, .292), D(s*1, -.12, .10), .215, .050, D(0, .5, 1), 1.0, nv=9); leaves.append(x); LJ.append((n, 'head', b2, d2, .215, 1))
for s, n in ((-1, 'browR'), (1, 'browL')): x, b2, d2 = lf(n, F(s*.030, .126, .297), D(s*1, .36, -.46), .165, .027, D(s*.2, .45, 1), .7, nv=8, nu=4, thick=.018, cup=.10); leaves.append(x); LJ.append((n, 'head', b2, d2, .165, 1))
top = BODY+V(0, .345, -.03)
stalk = G.tube('stalk', [top-V(0, .05, 0), top+V(0, .05, -.005), top+V(.0, .115, -.03)], [(0, .040), (.5, .030), (1, .024)], 8, 6)
for n, d, L, w, u in (('plumeR', (-.62, .72, -.35), .25, .082, (-.2, .4, .9)), ('plumeL', (.62, .70, -.25), .22, .076, (.2, .4, .9)), ('plumeB', (.02, .62, -.9), .20, .066, (0, .9, .5))):
    s, b2, d2 = lf(n, top+V(0, .10, -.03), d, L, w, u, .75, nv=9); leaves.append(s); LJ.append((n, 'stalk', b2, d2, L, 2))

# ------------------------------------------------------------------ limbs
SH = {'R': BODY+V(-.255, .02, .06), 'L': BODY+V(.265, .02, .02)}; GRIP = {'R': V(-HB, BALL[1]+.02, 0), 'L': V(HB, BALL[1]+.02, 0)}; EL, arms, hands, feet = {}, [], [], []
for s, k in (('R', -1), ('L', 1)):
    a = SH[s]; c = a+V(k*.08, -.18, .34); m = (a+c)/2+V(k*.15, -.08, -.04); EL[s] = (m, c)                                     # rest arm in front of the body; IK moves it to the handle
    arms.append(G.tube('arm'+s, [a-(m-a)*.5, a, a+(m-a)*.55, m, m+(c-m)*.5, c], [(0, .05), (.25, .058), (.6, .050), (.9, .056), (1, .056)], 10, 12))
    def hs(P, c=c):
        d = G.ellipsoid(P, c, (.070, .066, .070))
        for y in (-.046, .0, .046): d = G.smin(d, G.capsule(P, c+V(0, y, .035), c+V(0, y*1.05, .080), .031, .027), .016)
        return G.smin(d, G.capsule(P, c+V(0, .045, -.01), c+V(0, .092, .03), .029, .025), .02)
    hands.append(G.sculpt('hand'+s, hs, c-.16, c+.17, tris=420, vox=.007, density=.8))
    def ft(P, k=k):
        a0 = V(k*.135, .30, -.02); d = G.capsule(P, a0, V(k*.155, .10, 0), .085, .078)
        for an, L in ((-.55, .13), (.05, .16), (.65, .13)): e = V(k*.155+np.sin(an)*L*1.0, .040, .01+np.cos(an)*L); d = G.smin(d, G.capsule(P, V(k*.155, .062, .0), e, .062, .040), .03)
        d = G.smin(d, G.capsule(P, V(k*.155, .055, 0), V(k*.165, .036, -.10), .055, .038), .03); return G.smax(d, -.012-P[:, 1], .02)
    feet.append(G.sculpt('foot'+s, ft, (k*.155-.24, -.06, -.22), (k*.155+.24, .42, .27), tris=560, vox=.0085, density=.75))

# ------------------------------------------------------------------ star parts (CONTRACT.md 13, ART.md 5): a pair of doors grows into a city gate
# 2: blunt wooden spikes along the shells, 3: helmet from half a shell and shoulder plates, 4: two root arms on the back with two small doors, battlements, 5: root gateway with a glowing kernel lamp
star = []; on = lambda sx, y, z: BALL+V(sx*SR[0]*np.sqrt(max(1-(y/SR[1])**2-(z/SR[2])**2, 0)), y, z)
def spike(n, p, d, L, r, part):
    d = U(d); return G.tube(n, [p-d*.03, p+d*L*.45, p+d*L*.85, p+d*L], [(0, r*1.25), (.25, r), (.75, r*.70), (1, r*.30)], 6, 4, part=part)
SPK = [(.31, -.12), (.10, -.32), (-.15, -.30), (.13, .17), (-.10, .15)]
for n, sx in (('R', -1), ('L', 1)):
    for i, (y, z) in enumerate(SPK): p = on(sx, y, z); star.append(spike(f'spk{n}{i}', p, (p-BALL)/SR**2, .20 if i < 3 else .16, .056, 'star2')); q_ = U((p-BALL)/SR**2); L_ = .20 if i < 3 else .16; star.append(G.tube(f'gcap{n}{i}', [p+q_*L_*.42, p+q_*L_*.72, p+q_*L_*1.10], [(0, .058), (.55, .052), (1, .012)], 6, 2, part='star5'))
HC, HR = BODY+V(0, .132, -.030), V(.322, .305, .322)
def helmet_sdf(P):
    q = P-HC; o = G.ellipsoid(P, HC, HR); o = np.where(np.abs(o) < .1, o+.014*furrow((P-HC)/HR*SR+BALL), o); d = G.smax(np.maximum(o, -(o+.045)), -(q[:, 1]-.045-.215*np.clip(loc(P)[:, 2]/.24, 0, 1)), .012); rim = G.lip(o+.020, q[:, 1]-.045-.215*np.clip(loc(P)[:, 2]/.24, 0, 1), .026); d = G.smin(d, rim, .02)
    crest = np.maximum(np.maximum(np.abs(q[:, 0])-.030, q[:, 2]+.005), np.maximum(G.ellipsoid(P, HC+V(0, .105, -.05), HR+V(0, .135, .045)), -q[:, 1]+.02)); d = G.smin(d, crest, .025); return G.smax(d, -(np.hypot(P[:, 0]-top[0], P[:, 2]-top[2])-.052), .012)
star.append(G.sculpt('helmet', helmet_sdf, HC-.50, HC+.56, tris=700, vox=.012, density=.8, part='star3'))
for n, k in (('R', -1), ('L', 1)):
    pc = SH[n]+(V(-.010, -.045, -.150) if k < 0 else V(.035, .045, -.03)); f = lambda P, pc=pc, k=k: G.smax(np.maximum(G.ellipsoid(P, pc, (.175, .145, .190)), -G.ellipsoid(P, pc, (.138, .108, .152))), -(P-pc) @ U((k*.55, .8, 0)), .012); star.append(G.sculpt('pauld'+n, f, pc-.23, pc+.23, tris=170, vox=.013, density=.6, part='star3')); star.append(spike('pspk'+n, pc+V(k*.080, .115, -.02), (k*.45, 1, -.25), .17, .046, 'star3'))
BK = {}; BK2 = lambda k: BODY+V(k*.27, .27, -.33)                                                                        # elbow of the root arms: tucked in behind the shoulders, so nobody next to him is covered
for n, k in (('R', -1), ('L', 1)):
    a = BODY+V(k*.10, .02, -.255); top_ = BK2(k); ce = V(k*.285, 1.03, -.07); BK[n] = (a, ce); star.append(G.tube('backarm'+n, [a+V(0, 0, .08), a+V(k*.10, .06, -.10), (a+top_)/2+V(k*.07, .02, -.08), top_, (top_+ce)/2+V(k*.02, .05, -.04), ce+V(0, 0, -.05)], [(0, .068), (.4, .056), (.8, .046), (1, .050)], 7, 11, part='star4'))
    nz = U(V(k*.12, .10, 1)); R_ = .165; f = lambda P, ce=ce, nz=nz: (lambda q, h: G.smax(np.maximum(o_ := np.sqrt((q*q).sum(-1))-R_, -(o_+.042)), -(h-.055), .012))(P-(ce-nz*.10), (P-(ce-nz*.10)) @ nz)
    s = G.sculpt('door'+n, f, ce-.30, ce+.30, tris=220, vox=.013, density=.7, part='star4'); s.a['hx'] = (s.v-(ce-nz*.10)) @ nz; star.append(s); star.append(spike('dspk'+n, ce+nz*.070, nz, .10, .040, 'star4'))
    for i, z in enumerate((-.13, .10)):
        y = .345; p = on(k, y, z); s = G.tube(f'merl{n}{i}', [p-V(0, .05, 0), p+V(0, .035, 0), p+V(0, .105, 0), p+V(0, .125, 0)], [(0, .070), (.55, .066), (.88, .062), (1, .040)], 5, 4, flat=.8, part='star4'); star.append(s)
GZ = -.315; AP = [V(-.31, -.02, GZ+.06), V(-.345, .34, GZ), V(-.335, .72, GZ), V(-.20, .97, GZ), V(0, 1.045, GZ), V(.20, .97, GZ), V(.335, .72, GZ), V(.345, .34, GZ), V(.31, -.02, GZ+.06)]; asp = G.Spine(AP, [(0, .085), (.12, .068), (.5, .060), (.88, .068), (1, .085)], 60)
hq = np.linspace(.03, .97, 90); hh = asp.at(hq)+np.stack([np.cos(hq*30)*.052, np.sin(hq*30)*.04, np.sin(hq*30+1.2)*.066], 1); wr = G.Spine(hh, [(0, .032), (.5, .027), (1, .032)], 120)
def gate_sdf(P):
    d = G.smin(asp.dist(P)[0], wr.dist(P)[0], .025)
    for k in (-1, 1):
        for a_ in (.4, -.5): d = G.smin(d, G.capsule(P, V(k*.32, .08, GZ+.04), V(k*(.32+.06*np.cos(a_)), .0, GZ+.04+.12*np.sin(a_*2)), .050, .026), .04)
    return G.smax(d, -.012-P[:, 1], .02)
gate = G.sculpt('gate', gate_sdf, (-.60, -.05, GZ-.28), (.60, 1.28, GZ+.32), tris=860, vox=.014, density=.55, part='star5'); gate.a['t'] = asp.near(gate.v)[1]; gate.a['wr'] = K.smooth(.052, .036, wr.near(gate.v)[0]); star.append(gate)
LK = V(-.285, .90, GZ); LP = V(-.375, .655, GZ-.085); star.append(G.sculpt('lamp', lambda P: G.smin(G.smin(G.ellipsoid(P, LP, (.082, .100, .082)), G.sphere(P, LP+V(0, -.08, 0), .044), .035)+.010*np.sin(np.arctan2(P[:, 0]-LP[0], P[:, 2]-LP[2])*3+P[:, 1]*20), 9., .01), LP-.22, LP+.22, tris=180, vox=.013, density=.7, part='star5'))
star.append(G.tube('lcord', [LK, (LK+LP)/2+V(-.045, .075, -.03), LP+V(0, .08, 0)], [(0, .024), (.7, .020), (1, .032)], 6, 5, part='star5')); star.append(G.lathe('lcap', [(0, .040), (.084, .005), (.095, -.018), (0, -.010)], LP+V(0, .08, 0), V(0, 1, 0), 10, density=.4, part='star5'))
for i, (u_, sd) in enumerate(((.22, -1), (.40, 1), (.62, -1), (.80, 1))):
    p = asp.at(np.array([u_]))[0]; o = U(V(p[0]*.25, .6, 0)); s = lf(f'gleaf{i}', p+o*.04, o+V(0, .10, -.9 if sd < 0 else .5), .17, .064, V(0, .6, 1), .4, nv=6, thick=.026)[0]; s.part = 'star5'; star.append(s)
for i, x in enumerate((-.24, 0, .24)): p = asp.at(np.array([.5+x*.62]))[0]; star.append(spike(f'gspk{i}', p, (x*1.2, 1, 0), .095 if i != 1 else .125, .048, 'star5'))
shapes = [shR, shL, body, *eyes, *leaves, stalk, *arms, *hands, *feet, *star]
print(f'[geo] {sum(len(s.t) for s in shapes)} tris, {time.time()-t0:.0f}s')

# ------------------------------------------------------------------ joints and weights
J = [K.joint('root'), K.joint('aim', 'root', V(0, .02, 0)), K.joint('ball', 'aim', BALL), K.joint('hips', 'ball', V(0, .34, 0)), K.joint('body', 'hips', BODY+V(0, -.12, 0)), K.joint('head', 'body', BODY+V(0, .04, 0), tip=BODY+V(0, .3, 0))]
J += E[0].joints('head')+E[1].joints('head')
J += [K.joint('stalk', 'head', top, tip=top+V(0, .13, -.03))]
for n, par, b, d, L, k in LJ:
    J.append(K.joint(n, par, b, dir=d, tip=b+d*L*.6))
    if k == 2: J.append(K.joint(n+'_2', n, b+d*L*.5, dir=d, tip=b+d*L))
for s, k in (('R', -1), ('L', 1)): J += [K.joint('shell'+s, 'ball', GRIP[s]), K.joint('arm1'+s, 'body', SH[s], tip=EL[s][0]), K.joint('arm2'+s, 'arm1'+s, EL[s][0], tip=EL[s][1]), K.joint('hand'+s, 'arm2'+s, EL[s][1]), K.joint('leg'+s, 'ball', V(k*.135, .27, -.01)), K.joint('foot'+s, 'leg'+s, V(k*.155, .07, 0))]
for n, k in (('R', -1), ('L', 1)): a, ce = BK[n]; J += [K.joint('back1'+n, 'body', a, tip=(a+ce)/2), K.joint('back2'+n, 'back1'+n, BK2(k), tip=ce)]
J += [K.joint('gate', 'aim', V(0, .05, GZ)), K.joint('lamp', 'gate', LK, tip=LP), K.joint('armor', 'body', BODY+V(0, .06, 0)), K.joint('crest', 'head', HC, tip=HC+V(0, .3, 0))]
print(f'[rig] {len(J)} joints')
K.rigid(shR, 'shellR'); K.rigid(shL, 'shellL'); y = body.v[:, 1]-BODY[1]; a = K.smooth(-.30, -.14, y); b = K.smooth(-.04, .16, y); body.W = {'hips': 1-a, 'body': a*(1-b), 'head': a*b}
FC.weights(*E)
for x in []: K.rigid(x, x.name)
for s, (n, *_, k) in zip(leaves, LJ): K.along(s, [n, n+'_2'], [0, .5], .25) if k == 2 else K.along(s, ['head', n], [0, .10], .10)
K.along(stalk, ['head', 'stalk'], [0, .35], .2)
for a, h, f, s in zip(arms, hands, feet, 'RL'): K.along(a, ['body', 'arm1'+s, 'arm2'+s, 'hand'+s], [0, .2, .58, .96], .08); K.rigid(h, 'hand'+s); w = K.smooth(.10, .20, f.v[:, 1]); f.W = {'foot'+s: 1-w, 'leg'+s: w}

for s in star:
    n = s.name
    if n.startswith(('spk', 'merl')): K.rigid(s, 'shell'+n.replace('spk', '').replace('merl', '')[0])
    elif n == 'helmet': K.rigid(s, 'crest')
    elif n.startswith(('pauld', 'pspk')): K.rigid(s, 'armor')
    elif n.startswith('gcap'): K.rigid(s, 'shell'+n[4])
    elif n.startswith('backarm'): K.along(s, ['body', 'back1'+n[-1], 'back2'+n[-1]], [0, .10, .52], .10)
    elif n.startswith(('door', 'dspk')): K.rigid(s, 'back2'+n[-1])
    elif n in ('lamp', 'lcap'): K.rigid(s, 'lamp')
    elif n == 'lcord': K.along(s, ['gate', 'lamp'], [0, .2], .2)
    else: K.rigid(s, 'gate')
if '--sketch' in sys.argv:
    from artkit import sketch
    import nut_moves as mv
    CO = {'shell?': ('#c48e4e', '#80502a'), 'helmet': ('#d6a45c', '#9a6432'), 'pauld?': ('#d6a45c', '#9a6432'), 'door?': ('#d6a45c', '#9a6432'), 'merl*': '#c89250', '*spk*': ('#8a5f34', '#6a4524'), 'gcap*': '#ffcf5a', 'backarm?': '#7a5a30', 'gate': ('#8a6a3a', '#5a4024'), 'gleaf*': '#5aa546', 'lamp': '#ffd257', 'lc*': '#6a4a26', 'body': ('#f8d98c', '#b9772f'), 'eye*': '#1c1016', 'lid*': '#f3cf7c', 'low?': '#f3cf7c', 'arm*': '#dda246', 'hand*': '#e8b45a', 'foot*': '#83552b', '*': '#5aa546'}
    sketch.save(sys.argv[sys.argv.index('--sketch')+1], shapes, CO, J, mv.clips(J, GRIP)); sys.exit()

# ------------------------------------------------------------------ paint
G.atlas(shapes); G.occlusion(shapes, 48, .30, [['shellR'], ['shellL'], ['body', 'eye?', 'beard*', 'stache?', 'brow?', 'stalk', 'plume?'], ['lid?', 'low?'], ['arm?', 'hand?'], ['foot?'], ['spk*', 'merl*'], ['gcap*'], ['helmet', 'pauld?', 'pspk?'], ['backarm?', 'door?', 'dspk?'], ['gate', 'gleaf?', 'gspk?', 'lamp', 'lcap', 'lcord']]); print(f'[ao] {time.time()-t0:.0f}s')
c = C.Canvas(shapes, 1024)
m = c.sel('shellR', 'shellL'); h = m.P[:, 1]; fu = furrow(m.P); g = C.ramp(h, [(0, '#80502a'), (.35, '#a46c38'), (.7, '#c48e4e'), (.95, '#dcae6a')]); g = C.mix(g, C.lin('#eccb90'), .30*C.step(.12, .0, fu)); g = C.mix(g, C.lin('#5e3319'), .72*C.step(.30, 1, fu))
inside = C.ramp(h, [(0, '#c08a4c'), (.5, '#e2bb7c'), (.95, '#f0d49c')]); g = C.mix(g, inside, m.inn); seam = C.step(.078, .060, m.seam)*(1-C.step(.060, .085, -G.ellipsoid(m.P, BALL, SR))); g = C.mix(g, C.lin('#f0b63e'), .85*seam)
bar = C.step(.062, .046, np.hypot(np.abs(m.P[:, 0])-HB, m.P[:, 2]))*(m.inn > .5); g = C.mix(g, C.lin('#8a5528'), .8*bar)
moss = C.step(.004, -.006, moss_d(m.P))*(1-m.inn)*(1-seam); g = C.mix(g, C.ramp(h, [(.70, '#3f8a40'), (.92, '#86c653')]), moss)
m.col = tint_ao(g, m.ao); m.rough = .74-.24*seam-.06*moss-.12*m.inn; m.glow = C.lin('#ffc65a')*(.9*C.step(.80, .97, fu)*(1-m.inn)*(1-moss)*(1-seam))[:, None]; m.put()
m = c.sel('body'); fo = folds(m.P); g = C.ramp(m.P[:, 1], [(.25, '#b9772f'), (.5, '#dda246'), (.75, '#f0c266'), (.95, '#f8d98c')]); g = C.mix(g, C.lin('#8f4f1c'), .62*C.step(.2, .95, fo)); fm = C.step(.21, .12, np.hypot(m.fx*.95, m.fy-.03))*(m.fz > 0); g = C.mix(g, C.lin('#fbe6b4'), .6*fm)
ck = sum(np.exp(-(((m.fx-s*.155)/.036)**2+((m.fy-.012)/.024)**2)) for s in (-1, 1))*(m.fz > 0); g = C.mix(g, C.lin('#f2795a'), .5*ck); m.col = tint_ao(g, m.ao, .9); m.rough = .50; m.glow = C.lin('#ffb93e')*(.95*C.step(.55, .98, fo)+.08)[:, None]; m.put()
paint_seed_eyes(c, 'eyeR', 'eyeL', light=(-.26, .22, .26)); FC.paint_lids(c, 'R', 'L', skin='#f3cf7c')
paint_leaf(c, 'beard*', '#2f6b3c', '#5aa546', '#c4e27a', 4); paint_leaf(c, 'stache?', '#3b8641', '#7cc254', '#dcec90', 4); paint_leaf(c, 'brow?', '#235c37', '#3f8a40', '#8fc85a', 3); paint_leaf(c, 'plume?', '#2f7340', '#6fbf4a', '#d6e98a', 5)
m = c.sel('stalk'); m.col = tint_ao(C.ramp(m.t, [(0, '#8a7a34'), (.5, '#5aa244'), (1, '#7cc254')]), m.ao); m.rough = .45; m.put()
m = c.sel('armR', 'armL', 'handR', 'handL'); m.col = tint_ao(C.ramp(m.N[:, 1], [(-1, '#b9772f'), (.2, '#dda246'), (1, '#f0c266')]), m.ao); m.rough = .55; m.put()
m = c.sel('footR', 'footL'); m.col = tint_ao(C.ramp(m.P[:, 1]+.03*C.fbm(m.P, 14, 2, 3), [(0, '#5c3a20'), (.12, '#83552b'), (.3, '#b9772f')]), m.ao); m.rough = .74; m.put()
# star parts: the same shell, bark and gold
def shelly(name, Q, inner, rim, lo, hi):
    m = c.sel(name); P_ = Q(m.P); fu = furrow(P_); h = np.clip((m.P[:, 1]-lo)/(hi-lo), 0, 1); g = C.ramp(h, [(0, '#8a562c'), (.5, '#b67c42'), (1, '#dcae6a')]); g = C.mix(g, C.lin('#5e3319'), .70*C.step(.30, 1, fu)); ins, rr = inner(m), rim(m); g = C.mix(g, C.lin('#e2bb7c'), ins); g = C.mix(g, C.lin('#f0b63e'), .9*rr); m.col = tint_ao(g, m.ao); m.height = -.004*fu*(1-ins)*(1-rr); m.rough = .72-.26*rr; m.glow = C.lin('#ffc65a')*(.8*C.step(.80, .97, fu)*(1-ins)*(1-rr))[:, None]; m.put()
shelly('helmet', lambda P: (P-HC)/HR*SR+BALL, lambda m: C.step(-.028, -.036, G.ellipsoid(m.P, HC, HR)), lambda m: np.maximum(C.step(.034, .024, np.abs((m.P-HC)[:, 1]-.045-.215*np.clip(loc(m.P)[:, 2]/.24, 0, 1))), C.step(.045, .060, G.ellipsoid(m.P, HC+V(0, .105, -.05), HR+V(0, .070, -.02)))*(np.abs(m.P[:, 0]) < .05)*.6), BODY[1]+.1, BODY[1]+.5)
for n, k in (('R', -1), ('L', 1)):
    pc = SH[n]+(V(-.010, -.045, -.150) if k < 0 else V(.035, .045, -.03)); shelly('pauld'+n, lambda P, pc=pc: (P-pc)*2.4+BALL, lambda m, pc=pc: C.step(.0, -.012, G.ellipsoid(m.P, pc, (.158, .128, .172))), lambda m, pc=pc, k=k: C.step(.030, .018, (m.P-pc) @ U((k*.55, .8, 0))), BODY[1], BODY[1]+.2)
    ce = BK[n][1]; nz = U(V(k*.12, .10, 1)); shelly('door'+n, lambda P, ce=ce: (P-ce)*2.1+BALL, lambda m, ce=ce, nz=nz: C.step(.172, .162, np.linalg.norm(m.P-(ce-nz*.10), axis=1)), lambda m: C.step(.080, .066, m.hx), ce[1]-.2, ce[1]+.2)
paint_bark(c, 'spk*', 'dspk?', 'pspk?', 'gspk?', 'merl*', glow=0.); paint_bark(c, 'lcord', glow=0.); paint_bark(c, 'backarm?', line=lambda m: C.step(.09, .03, np.abs(np.modf(m.s+m.t*2.4+.15*np.sin(m.t*17))[0]-.5))*C.step(.02, .15, m.t)); paint_bark(c, 'gate', line=lambda m: .7*C.step(.55, .95, m.wr)*C.step(.75, .35, np.abs(np.sin(m.t*52))))
m = c.sel('gcap*'); m.col = tint_ao(C.ramp(m.N[:, 1]*.5+.5, [(0, '#a86a1c'), (.5, '#e8a930'), (1, '#ffe08a')]), m.ao); m.rough = .30; m.metal = np.full(m.n, .45); m.glow = np.tile(C.lin('#ffc65a')*.18, (m.n, 1)); m.put()
m = c.sel('lcap'); m.col = tint_ao(C.ramp(m.r, [(0, '#8a5a2c'), (.095, '#e0a23a')]), m.ao); m.rough = .5; m.put()
m = c.sel('lamp'); az = np.arctan2(m.P[:, 0]-LP[0], m.P[:, 2]-LP[2]); gr = C.step(.22, .04, np.abs(np.sin(az*2+np.sin(m.P[:, 1]*26)*.7))); m.col = C.mix(C.ramp((m.P[:, 1]-LP[1])/.105, [(-1, '#ffb62e'), (.3, '#ffe28a'), (1, '#fff0bc')]), C.lin('#d98a1c'), .55*gr); m.rough = .3; m.glow = (C.lin('#ffcf62')*(.55-.35*gr)[:, None]); m.put()
paint_leaf(c, 'gleaf*', '#2f7340', '#5aa546', '#c4e27a', 4)
TEX = os.path.join(tex_dir(), 'nut'); c.save(TEX, .85); print(f'[paint] {time.time()-t0:.0f}s')

import nut_moves as mv
glb.write(os.path.join(ROOT, 'art', 'out', 'plants', 'nut.glb'), J, K.parts(shapes, J), [glb.Material('skin', TEX+'_base.png', TEX+'_normal.png', TEX+'_orm.png', emissive=TEX+'_glow.png')], mv.clips(J, GRIP),
          dict(muzzle=('shellR', V(-.40, .48, 0)), hand=('handR', EL['R'][1]), head=('head', top+V(0, .30, 0)), center=('ball', BALL), ground=('root', V(0, 0, 0))))
print(f'[done] {time.time()-t0:.0f}s')
