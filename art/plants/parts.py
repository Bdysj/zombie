"""Ready-made plant parts. Each one brings its shapes, joints and weights, so a new character is mostly choosing and placing.

    R = Roots(5, .27)                 SDF of gripping roots:      d = R.sdf(P, d)
    H = Head(pos, look, size=.13)     drop-shaped face, seed eyes, lids, cheeks:   d = H.sdf(P); H.eyes; H.paint_face(m, g)
    L = Limb('R', shoulder, hand)     arm tube + mitten + IK joints
    s = leaf('cape0', base, dir, .27, .09, up)    s.joint(parent) gives the matching joint
"""
import numpy as np
from artkit import geo as G, paint as C, rig as K, face as FC, glb
from artkit.glb import qrot, qinv, qfromto, qaxis

V = lambda *a: np.array(a, float)
U = lambda v: np.asarray(v, float)/np.linalg.norm(v)
SHAPES = dict(blade=((0, .32), (.12, .62), (.42, 1), (.7, .82), (.9, .50), (1, .25)),            # normal leaf
              lance=((0, .42), (.10, .60), (.38, 1), (.66, .88), (.87, .60), (1, .30)),          # long, for cloaks
              broad=((0, .45), (.15, .78), (.45, 1), (.72, .78), (.92, .34), (1, .03)))
LINKS = {}


def leaf(name, base, d, L, w, up, curl=.3, shape='blade', links=1, **kw):
    """curl > 0 droops at the end, < 0 bends up. shape: key of SHAPES or 'petal' (round end). links=2 makes it bend in the middle"""
    d = U(d); b = np.asarray(base, float); up = np.asarray(up, float); n = U(up-d*(up @ d)); pts = [b, b+d*L*.35+n*L*.10*curl, b+d*L*.72+n*L*.02*curl, b+d*L-n*L*.42*curl]; petal = shape == 'petal'; st = SHAPES.get(shape)
    soft = lambda t: w*G.interp(np.minimum(t, .70), st)*np.clip(1-(np.maximum(t-.70, 0)/.30)**2, 0, 1)**.72 if not petal else 0                   # every tip ends soft and round
    s = G.leaf(name, pts, G.petal_width(w) if petal else soft, up=n, **{**dict(nu=4, nv=8 if petal else 9, thick=.030, cup=.24, bulge=.05, tip=1.8 if petal else 1.6, edge=5.0, tipthick=.65), **kw})
    LINKS[name] = (b, d, L, links, n); return s


def leaf_joints(shapes, parent, up=None):
    """joints for leaves made by leaf(); also sets their weights. Rigid at the very base so nothing tears off the body."""
    J = []
    for s in shapes:
        b, d, L, k, n = LINKS[s.name]; J.append(K.joint(s.name, parent, b, dir=d, tip=b+d*L*(.55 if k == 2 else .7), up=n if up == 'face' else (0, 1, 0)))
        if k == 2: J.append(K.joint(s.name+'_2', s.name, b+d*L*.5, dir=d, tip=b+d*L)); K.along(s, [s.name, s.name+'_2'], [0, .5], .25)
        else: K.rigid(s, s.name)
    return J


class Roots:
    """n toes gripping the soil; y0 is where they leave the body"""
    def __init__(s, n=5, L=.27, r=.060, turn=.35, y0=.10, c=(0, 0, 0), sweep=.42):
        c = np.asarray(c, float); s.sp = []
        for i in range(n):
            a = turn+i*2*np.pi/n+.10*np.sin(i*2.4); l = L*(1-.07*(i % 2)); s.sp.append(G.Spine([c+V(0, y0, 0), c+V(.10*np.cos(a), y0*.85, .10*np.sin(a)), c+V(l*.75*np.cos(a+sweep*.45), .045, l*.75*np.sin(a+sweep*.45)), c+V(l*np.cos(a+sweep), -.012, l*np.sin(a+sweep))], [(0, r), (.35, r*.87), (.7, r*.66), (1, r*.40)], 18))
    def sdf(s, P, d, k=.04):
        for q in s.sp: d = G.smin(d, q.dist(P)[0], k)
        return G.smax(d, -.022-P[:, 1], .02)


class Head:
    """drop-shaped head looking along 'look'. All numbers scale with size (radius, about .13)."""
    def __init__(s, pos, look=(-1, .14, 1), size=.13, gap=.51, eye=(.74, .91), eye_y=.06, lids_lower=True):
        s.c = np.asarray(pos, float); s.q = qfromto((0, 0, 1), U(look)); s.R = R = size; s.gap, s.eye_y, s.sock = gap, eye_y, np.clip(eye[1]/.91, .7, 1); s.E = []
        for n, k in (('R', -1), ('L', 1)):
            z = np.sqrt(max(1-(gap/1.02)**2-(eye_y)**2, .2))*.94; d = s.d(k*.34, .02, 1); s.E.append(FC.eye(n, s.p(k*gap*R, eye_y*R, (z-.03)*R), d, eye[0]*R, eye[1]*R, .27*R*np.clip(eye[1]/.91, .72, 1), 2.4, lids_lower))
        s.eyes = s.E[0].shapes+s.E[1].shapes
    def p(s, x, y, z): return s.c+qrot(s.q, V(x, y, z))
    def d(s, x, y, z): return qrot(s.q, V(x, y, z))
    def loc(s, P): return qrot(qinv(s.q), P-s.c)
    def sdf(s, P):
        R = s.R; p = s.loc(P); h = G.ellipsoid(p, (0, .09*R, 0), (1.01*R, .98*R, .94*R)); h = G.smin(h, G.ellipsoid(p, (0, -.42*R, .27*R), (.68*R, .45*R, .55*R)), .46*R)
        for k in (-1, 1): h = G.smax(h, -G.sphere(p, (k*(s.gap+.012)*R, (s.eye_y-.03)*R, 1.09*R), .32*R*s.sock), .21*R)
        return G.smin(h, G.sphere(p, (0, -.23*R, .95*R), .077*R), .20*R)                                    # hint of a nose
    def joints(s, parent='head'): return s.E[0].joints(parent)+s.E[1].joints(parent)
    def weights(s): FC.weights(*s.E)
    def paint_face(s, m, g, light=('#e3d58e', '#f5e7b4', '#fdf3cf'), halo='#c4e08a', blush='#f2795a', k=.60):
        """blends a pale face with cheeks into the body colour g for the texels of selection m"""
        R = s.R; x, y, z = s.loc(m.P).T; inside = C.step(.23*R, -.09*R, G.ellipsoid(np.stack([x, y, z], 1), (0, .09*R, 0), (1.01*R, .98*R, .94*R)))*C.step(0, .38*R, z+.15*R); mask = C.step(1.06, .86, np.hypot(x/(.86*R), (y+.046*R)/(.86*R)))*(z > .15*R)
        g = C.mix(g, C.lin(halo), .75*inside); g = C.mix(g, C.ramp(y/R, [(-1, light[0]), (-.23, light[1]), (.92, light[2])]), mask); ck = sum(np.exp(-(((x-q*.68*R)/(.20*R))**2+((y+.385*R)/(.13*R))**2)) for q in (-1, 1))*(z > 0); return C.mix(g, C.lin(blush), k*ck), mask


class Limb:
    """arm with elbow and a mitten hand; fingers point along +Z and curl inwards. rest = hand position in the rest pose"""
    def __init__(s, side, shoulder, hand, bend=None, r=.034, size=1.0, tris=360, parent='chest'):
        s.side, s.a, s.rest, s.parent = side, np.asarray(shoulder, float), np.asarray(hand, float), parent; k = -1 if side == 'R' else 1; a, c = s.a, s.rest; m = (a+c)/2+(V(k*.12, -.08, -.02) if bend is None else np.asarray(bend, float)); s.elbow = m; s.reach = np.linalg.norm(m-a)+np.linalg.norm(c-m)
        s.arm = G.tube('arm'+side, [a-(m-a)*.25, a, a+(m-a)*.55, m, m+(c-m)*.5, c], [(0, r), (.2, r*1.06), (.55, r*.88), (.85, r*.91), (1, r*.97)], 9, 14); z = size
        def f(P):
            d = G.ellipsoid(P, c, (.036*z, .046*z, .046*z))
            for y in (-.026, .004, .032): d = G.smin(d, G.capsule(P, c+V(0, y, .02)*z, c+V(-k*.018, y*1.25+.012, .070)*z, .023*z, .018*z), .014*z)
            return G.smin(d, G.capsule(P, c+V(0, .03, -.005)*z, c+V(-k*.02, .074, .018)*z, .021*z, .017*z), .016*z)
        s.hand = G.sculpt('hand'+side, f, c-.13*z, c+.14*z, tris=tris, vox=.0055*z, density=.8); s.shapes = [s.arm, s.hand]
    def joints(s): n = s.side; return [K.joint('arm1'+n, s.parent, s.a, tip=s.elbow), K.joint('arm2'+n, 'arm1'+n, s.elbow, tip=s.rest), K.joint('hand'+n, 'arm2'+n, s.rest)]
    def weights(s): n = s.side; K.along(s.arm, [s.parent, 'arm1'+n, 'arm2'+n, 'hand'+n], [0, .13, .56, .97], .07); K.rigid(s.hand, 'hand'+n)
    def paint(s, c, deep, mid, tip):
        from common import tint_ao
        m = c.sel('arm'+s.side); m.col = tint_ao(C.ramp(m.t, [(0, deep), (1, mid)]), m.ao); m.rough = .44; m.put(); m = c.sel('hand'+s.side); m.col = tint_ao(C.ramp(m.N[:, 1], [(-1, mid), (1, tip)]), m.ao); m.rough = .44; m.put()


def bell(name, top, h, r, lobes=6, flare=.30, seg=60, rings=26, density=1.2, **kw):
    """hanging bell flower, mouth down, rim in rounded curled lobes. attributes: k 0 at the top..1, front 1 outside 0 inside, rim 0..1 near the mouth"""
    q = [(0, 0), (.16, -.004), (.42, -.05), (.62, -.15), (.72, -.30), (.75, -.50), (.77, -.68), (.84, -.82), (.95, -.93), (1.0, -.975), (.985, -1.0), (.90, -.965), (.77, -.85), (.70, -.70), (.67, -.50), (.63, -.32), (.50, -.17), (.30, -.10), (0, -.085)]; no = int(rings*.66); fine = np.vstack([G.curve([(x*r, y*h) for x, y in q[:11]], no), G.curve([(x*r, y*h) for x, y in q[10:]], rings-no+1)[1:]]); fine[0, 0] = fine[-1, 0] = 0; fine[:, 0] = np.maximum(fine[:, 0], 0)
    s = G.lathe(name, fine, (0, 0, 0), (0, 1, 0), seg, split=int(fine[:, 1].argmin()), density=density, **kw); y = -s.v[:, 1]/h; w = K.smooth(.62, 1.0, y); c = np.abs(np.cos(lobes/2*np.arctan2(s.v[:, 0], s.v[:, 2])))**.6      # round lobes, narrow notches
    g = 1+w*(c-.55)*flare; s.v[:, 0] *= g; s.v[:, 2] *= g; s.v[:, 1] += (w*(1-c)*.15+w*w*c*.03)*h
    s.v = s.v+np.asarray(top, float); s.n = G.normals(s.v, s.t); s.a['rim'] = w; return s
