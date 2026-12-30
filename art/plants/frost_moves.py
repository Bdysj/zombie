"""All clips of frost. She is afraid of her own bell: idle nearly rings it, a hit rings it and scares her, only in victory she dares to swing it.
Things that hang swing the other way round: bell.rx < 0 throws the mouth forward to the enemy. arch*.rx > 0 bends the neck forward."""
import numpy as np
from artkit import rig as K
from moves_kit import *

STANCE = {'lidR.rx': -60, 'lidL.rx': -60, 'lidR.rz': 6, 'lidL.rz': -6, 'head.rx': 2}
SOFT = [('clap2', 2.6, .12), ('clapG', 2.2, .12), ('lust', 2.4, .16), ('cloak?', 3.4, .32), ('cloak?_2', 2.8, .26), ('frill?', 3.6, .28), ('bang?', 4.0, .26), ('mini?', 2.4, .10), ('cord2', 3.0, .20)]


def neck_to(N, y, z, tries=60):
    """angles of arch1..4 that bring the top of the bell to (y, z) when the body stands at rest"""
    p = np.array([[q[1], q[2]] for q in N]); d = np.diff(p, axis=0); rng = np.random.default_rng(4); best = None
    def fk(t):
        a = np.radians(np.cumsum(t)); q = p[0].copy()
        for i in range(4): c, s = np.cos(a[i]), np.sin(a[i]); q = q+[c*d[i, 0]-s*d[i, 1], s*d[i, 0]+c*d[i, 1]]
        return q
    cost = lambda t: ((fk(t)-[y, z])**2).sum()*4000+((t/70)**2).sum()+(np.diff(t/70)**2).sum()
    for k in range(tries):
        t = rng.uniform(-60, 60, 4)*(k > 0); st = 20.; c = cost(t)
        while st > .05:
            ok = False
            for i in range(4):
                for s in (-st, st):
                    u = t.copy(); u[i] += s; e = cost(u)
                    if e < c: t, c, ok = u, e, True
            if not ok: st *= .5
        if best is None or c < best[0]: best = (c, t)
    return best[1]


def make(J, R, L, n, k=1.0, grip=None, **kw):
    """both hands hold the cord; grip [(frame, 0..1)] lets go"""
    A = stand(J, n, STANCE, SOFT, k, **kw); A.ik(('arm1R', 'arm2R', 'handR'), 'cord1', R.rest, (-1, -.8, -.3), True, grip); A.ik(('arm1L', 'arm2L', 'handL'), 'cord1', L.rest, (1, -.8, -.2), True, grip); A.hang('cord1', .85); A.hang('bell2,bell3,bellG', .7); A.hang('lust', .75); return A


def neck(A, pose, keys):
    """blend of the neck towards a pose from neck_to(); the bell stays upright"""
    w = K.curve(keys, A.f)
    for i, a in enumerate(pose): A[f'arch{i+1}.rx'] = a*w
    A['bell.rx'] = -sum(pose)*w


def more(A, b2=None, b3=None, g=None, n2=None, n3=None, n5=None, axis='rx'):
    """the star bells: b2 b3 g swing the second, third and giant bell; n2 n3 n5 bend their stems"""
    for j, k in (('bell2', b2), ('bell3', b3), ('bellG', g), ('neck2', n2), ('neck3', n3), ('neck5', n5)):
        if k is not None: A[f'{j}.{axis}'] = k


def clips(J, R, L, N):
    out = {}; w2 = 2*np.pi

    # ---- idle 72: the bell starts to swing by itself, further each time ... she catches the cord just before it rings, listens, breathes out
    A = make(J, R, L, 72, loop=True); breathe(A, .8, 2, .7); A.wave('arch2.rx', 1.2, 2, phase=-.2); swing = [(0, 0), (6, 3), (12, -5), (18, 9), (24, -14), (30, 19), (33, 2, 'in'), (35, -3), (38, 1), (41, 0), (72, 0)]
    A['bell.rx'] = swing; A['clapper.rx'] = [(k+2, v*1.1) for k, v, *_ in swing if k < 33]+[(35, -4), (38, 0)]; A['arch4.rx'] = [(k, v*.25) for k, v, *_ in swing]
    A['lid?.rx'] = [(12, 0), (24, -10), (31, -14), (33, 104, 'in'), (39, 104), (42, 0), (62, 0), (65, 100), (67, 100), (72, 0)]; A['chest.rx'] = [(24, 0), (30, -5), (33, 9, 'in'), (40, 8), (48, 0)]; A['chest.sq'] = [(28, 0), (33, -.09, 'in'), (40, -.07), (50, .03), (60, 0)]; A['head.rx'] = [(16, 0), (28, -9), (33, 8, 'in'), (41, 6), (46, 0)]; A['hips.ty'] = [(28, 0), (33, -.022, 'in'), (41, -.018), (50, 0)]
    A['head.ry'] = [(42, 0), (46, -22, 'out'), (51, -22), (55, 20, 'out'), (60, 20), (68, 0)]; A['head.rz'] = [(42, 0), (47, 6), (55, -5), (68, 0)]; A['cloak?.rx'] = [(28, 0), (33, -10, 'in'), (41, -8), (50, 4), (60, 0)]; A.wave('bell2.rx', 5, 2, phase=.2); A.wave('bell3.rx', 6, 2, phase=.45); A.wave('bellG.rx', 3.5, 2, phase=.1); A.wave('neck2.rx', 1.5, phase=.3); A.wave('neck5.rx', 1.0, phase=.1); out['idle'] = A.clip()

    # ---- deploy 28: comes up under the bell as if under a hat, the neck pulls it off her, she grabs the cord to keep it quiet
    hat = neck_to(N, .815, .02); A = make(J, R, L, 28, .7, grip=[(0, 0), (19, 0), (22, 1)]); burst(A, {'cloak?.rx': -34, 'cloak?_2.rx': -30, 'base?.rx': -74, 'frill?.rx': 34}, 15, 1.30)
    neck(A, hat, [(0, 1), (13, 1), (15, 1.03), (20, -.10, 'out'), (24, .02), (27, 0)]); A['bell.rx'] = [(15, 0), (19, 20, 'out'), (22, -24), (25, 8), (28, 0)]; A['clapper.rx'] = [(15, 0), (20, -14), (23, 14), (27, 0)]; A['bell.sq'] = [(7, 0), (10, .08), (14, -.10, 'in'), (18, .05), (22, 0)]; A['head.rx'] = [(17, 0), (20, -14), (24, 6), (28, 0)]; more(A, n2=[(0, 62), (15, 60), (19, -12, 'out'), (23, 4), (27, 0)], n3=[(0, 90), (15, 86), (20, -14, 'out'), (25, 0)], b2=[(18, 0), (21, 26), (24, -10), (28, 0)], g=[(14, 0), (17, 12), (21, -10), (25, 4), (28, 0)]); A['bellG.ty'] = [(0, -.22), (14, -.24), (18, .04, 'out'), (23, 0)]; out['deploy'] = A.clip()

    # ---- attack 26, ring on 10: neck and bell rear back behind her, then whip forward and down; mouth to the enemy, clapper hits the rim
    A = make(J, R, L, 26, grip=[(0, 1), (4, 1), (7, 0), (17, 0), (22, 1)]); e = lambda *v: [(0, 0), *v, (24, 0)]
    A['chest.rx'] = e((7, -12), (8, -13), (10, 15, 'snap'), (13, 8)); A['waist.rx'] = e((7, -7), (8, -7), (10, 9, 'snap')); A['head.rx'] = e((7, 16), (8, 17), (10, -14, 'snap')); A['head.ry'] = e((7, -10), (8, -10), (10, 0, 'snap'))
    A['arch1.rx'] = e((7, -14), (8, -15), (10, 10, 'snap'), (13, 5)); A['arch2.rx'] = e((7, -17), (8, -18), (10, 12, 'snap'), (13, 4)); A['arch3.rx'] = e((7, -18), (8, -19), (10, 2, 'snap'), (14, 4)); A['arch4.rx'] = e((7, -16), (8, -17), (10, -12, 'snap'), (14, -2))
    A['bell.rx'] = [(0, 0), (7, 96), (8, 98), (10, -112, 'snap'), (12, -98), (16, 16), (20, -7), (24, 0)]; A['bell.sq'] = [(0, 0), (7, -.06), (8, -.06), (10, .12, 'snap'), (14, 0)]; A['bell.s'] = [(8, 0), (10, .10, 'snap'), (15, 0)]; A['clapper.rx'] = [(0, 0), (8, 14), (10, -24, 'snap'), (13, 18), (17, -8), (22, 0)]
    A['arm1?.rx'] = [(4, 0), (8, 10), (10, -30, 'snap'), (17, -10), (22, 0)]; A['lid?.rx'] = [(0, 0), (7, 34), (8, 36), (10, -12, 'snap'), (20, 0)]; A['cloak?.rx'] = [(0, 0), (8, -8), (10, 20, 'snap'), (22, 0)]; more(A, b2=[(0, 0), (7, 42), (8, 44), (10, -78, 'snap'), (12, -66), (17, 18), (22, 0)], b3=[(0, 0), (7, 46), (8, 48), (10, -92, 'snap'), (12, -80), (17, 16), (22, 0)], g=[(0, 0), (7, 13), (8, 14), (10, -40, 'snap'), (12, -34), (17, 12), (21, -4), (25, 0)], n2=[(0, 0), (7, -8), (10, 20, 'snap'), (13, 10), (23, 0)], n3=[(0, 0), (7, -12), (10, 16, 'snap'), (14, 4), (23, 0)], n5=[(0, 0), (7, -5), (10, 8, 'snap'), (14, 2), (23, 0)]); A['bellG.s'] = [(8, 0), (10, .07, 'snap'), (15, 0)]; out['attack'] = A.clip([10])

    # ---- hit 10: the blow makes the bell ring by itself, and that scares her more than the blow
    A = make(J, R, L, 10, .8); flinch(A, .9, eyes=False)
    A['bell.rx'] = [(0, 8), (1, 24), (3, -26, 'out'), (6, 14), (8, -5), (10, 0)]; A['clapper.rx'] = [(0, 4), (1, 12), (3, -16), (6, 10), (10, 0)]; A['arch4.rx'] = [(0, -4), (1, -10), (4, 5), (10, 0)]; A['lid?.rx'] = [(0, 80), (1, 104), (2, 104), (4, -14, 'out'), (8, -12), (10, 0)]; A['eye?.s'] = [(2, 0), (4, .14, 'out'), (8, .10), (10, 0)]; A['hips.ty'] = [(2, 0), (4, .030, 'out'), (6, 0, 'in')]; ring = lambda k: [(0, 6*k), (1, 18*k), (3, -20*k, 'out'), (6, 10*k), (8, -4*k), (10, 0)]; more(A, b2=ring(1), b3=ring(1.1), g=ring(.6)); out['hit'] = A.clip()

    # ---- cast 34, release on 16: a wide flat sweep. Winds up away from the camera, then the whole body turns and the open bell mows through the fan in front of her
    A = make(J, R, L, 34, grip=[(0, 1), (5, 1), (9, 0), (25, 0), (30, 1)]); o = [(0, 0), (12, 0), (14, 0), (16, 1, 'snap'), (19, 1), (31, 0)]; up = [(0, 0), (3, -.15), (11, 1), (14, 1.05), (16, 0, 'snap')]
    A['hips.ry'] = [(0, 0), (4, 9), (12, -46), (14, -49), (19, 32, 'out'), (22, 28), (32, 0)]; A['chest.ry'] = [(0, 0), (12, -14), (14, -15), (19, 14, 'out'), (32, 0)]; A['head.ry'] = [(0, 0), (12, 30), (14, 32), (17, -10), (20, -34), (25, -30), (32, 0)]
    for j, v in (('arch1', 12), ('arch2', 16), ('arch3', 6), ('arch4', -4), ('bell', -100)): A[j+'.rx'] = K.curve(o, A.f)*v
    for j, v in (('arch1', -13), ('arch2', -17), ('arch3', -19), ('arch4', -20), ('bell', 78)): A[j+'.rx'] = K.curve(up, A.f)*v                  # raised over the shoulder like a bat, the face stays free
    A['bell.rz'] = [(0, 0), (12, 14), (14, 16), (17, -30), (20, -16), (25, 8), (32, 0)]; A['bell.s'] = [(12, 0), (16, .16, 'snap'), (20, .10), (28, 0)]; A['clapper.rz'] = [(12, 0), (15, 20), (18, -20), (21, 14), (25, -8), (30, 0)]; A['chest.rx'] = [(0, 0), (12, 5), (16, 12, 'snap'), (20, 9), (31, 0)]; A['hips.ty'] = [(0, 0), (12, -.04), (16, -.05), (22, -.03), (31, 0)]
    A['arm1R.rz'] = [(6, 0), (13, -30), (18, 24), (26, 0)]; A['arm1L.rz'] = [(6, 0), (13, -20), (18, 34), (26, 0)]; A['lid?.rx'] = [(0, 0), (12, 40), (14, 44), (16, -12, 'snap'), (30, 0)]; A['cloak?.rx'] = [(0, 0), (13, -6), (18, 26, 'out'), (30, 0)]; sw_ = lambda k: [(0, 0), (12, 26*k), (14, 28*k), (16, -80*k, 'snap'), (20, -64*k), (26, 12*k), (32, 0)]; more(A, b2=sw_(.9), b3=sw_(1.), g=sw_(.45), n2=[(0, 0), (13, -8), (16, 18, 'snap'), (31, 0)], n5=[(0, 0), (13, -5), (16, 8, 'snap'), (31, 0)]); out['cast'] = A.clip([16])

    # ---- ultimate, press type: 20 up, 12 hold (cord taut, trembling), 15 per tap (toll on +2, then the cord lifts her off her feet), 26 finish
    h0, a, b, n = 20, 32, 47, 73; A = make(J, R, L, n, section=(a, b), hold=(h0, a), grip=[(0, 1), (54, 1), (58, 0), (61, 0), (65, 1)]); f = A.f
    up = K.curve([(0, 0), (6, -.40), (14, 1.12, 'out'), (18, .97), (h0, 1), (b, 1), (51, 1.10), (58, -.30, 'in'), (62, .10), (66, 0), (n, 0)], f); pull = K.curve([(a, 0), (a+1, .60, 'lin'), (a+2, 1.06, 'out'), (a+4, .90), (a+10, -.20), (b, 0)], f); on = (f > h0) & (f < a); tr = np.where(on, 1.8*np.sin(w2*(f-h0)/3), 0); st = .20*up-.10*pull
    A['arch1.rx'] = -4*up+2*pull; A['arch2.rx'] = -4*up+4*pull+.8*tr; A['arch3.rx'] = -14*up+20*pull; A['arch4.rx'] = -22*up+30*pull+1.2*tr; A['arch1.sy'] = st; A['bell.sy'] = 1/(1+st)-1; A['bell.rx'] = 44*up-94*pull-1.6*tr; A['bell.s'] = .22*up; A['clapper.rx'] = 26*pull; A['bell.sq'] = K.curve([(a, 0), (a+2, .10, 'out'), (a+5, -.05), (a+10, 0)], f)
    A['hips.ty'] = .10*up-.17*pull+.0035*tr; A['hips.sq'] = .14*up-.26*pull; A['chest.rx'] = -7*up+16*pull; A['waist.rx'] = -3*up+9*pull; A['head.rx'] = -12*up+20*pull; A['head.rz'] = 1.2*tr; A['cloak?.rx'] = 20*up+26*pull+1.5*tr; A['frill?.rx'] = 16*up-44*pull
    A['lid?.rx'] = -6*up; A['lid?.rx'] = [(a, 0), (a+2, 96, 'out'), (a+5, 96), (a+9, -8), (b, 0), (56, 0), (59, 104, 'in'), (67, 104), (72, 0)]; A['chest.sq'] = [(56, 0), (60, -.09, 'in'), (66, .05), (n, 0)]; A['chest.rx'] = [(56, 0), (60, 10, 'in'), (n, 0)]; A['clapper.rx'] = [(56, 0), (59, 16), (62, -10), (65, 5), (69, 0)]; A['bellG.rx'] = 9*up-36*pull-1.2*tr; A['neck5.rx'] = -5*up+9*pull+.6*tr; A['bellG.s'] = .05*up; A['clapG.rx'] = 20*pull; A['bellG.sq'] = K.curve([(a, 0), (a+2, .08, 'out'), (a+5, -.04), (a+10, 0)], f); out['ultimate'] = A.clip([a+2])

    # ---- death 40: the neck goes limp, the bell drops over her like a candle snuffer. It rocks, one hand comes out, feels around, falls. Then all of it sinks
    low = neck_to(N, .705, .0); A = make(J, R, L, 40, 1.0, grip=[(0, 1), (2, 1), (4, 0)])
    neck(A, low, [(0, 0), (2, -.07, 'out'), (5, -.03), (12, 1, 'in'), (40, 1)]); A['bell.rx'] = [(0, 0), (2, 16), (6, -10), (12, 0, 'in'), (15, 13, 'out'), (18, 0, 'in'), (20, -8, 'out'), (23, 0, 'in'), (25, 4), (27, 0)]; A['bell.sq'] = [(11, 0), (12, -.12), (15, .06), (18, -.03), (21, 0)]; A['bell.s'] = [(4, 0), (11, .18), (40, .18)]; A['bell.tx'] = [(4, 0), (12, -.030, 'in')]; A['bell.rz'] = [(12, 0), (15, -6), (19, 5), (23, -2), (26, 0)]
    A['chest.rx'] = [(0, 0), (2, -15, 'out'), (6, -8), (11, 6), (14, 0)]; A['head.rx'] = [(0, 0), (2, 10), (5, -22, 'out'), (9, -24), (12, 0, 'in')]; A['hips.ty'] = [(5, 0), (12, -.155, 'in'), (40, -.155)]; A['chest.ty'] = [(5, 0), (12, -.085, 'in'), (40, -.085)]; A['head.s'] = [(8, 0), (12, -.24, 'in'), (40, -.24)]; A['frill?.rx'] = [(8, 0), (12, 34, 'in'), (40, 36)]
    A['lid?.rx'] = [(0, 0), (2, 60, 'out'), (4, -16, 'out'), (11, -16), (14, 104), (40, 104)]; A['lidR.rz'] = [(3, 0), (5, 14)]; A['lidL.rz'] = [(3, 0), (5, -14)]; A['cloak?.rx'] = [(4, 0), (12, 34, 'in'), (15, 22), (19, 36), (40, 40)]; A['cloak?_2.rx'] = [(8, 0), (14, 26), (40, 30)]
    reach = lambda p, w: A.ik(('arm1R', 'arm2R', 'handR'), 'root', p, (-1, .6, 0), False, w); wob = K.curve([(19, 0), (22, 1), (25, -1), (28, 1), (30, 0)], f=A.f)[:, None]; reach(np.array([-.455, .070, .15])+wob*[-.02, .050, .085], [(4, 0), (12, .5), (17, .5), (21, 1, 'out'), (40, 1)]); A['handR.rx'] = [(28, 0), (31, 50, 'in')]; A['arm1L.rx'] = [(4, 0), (12, 50)]
    more(A, n2=[(2, 0), (12, -46, 'in'), (15, -40), (19, -48)], n3=[(2, 0), (12, 60, 'in')], n5=[(0, 0), (3, -6), (12, 0, 'in')], b2=[(2, 0), (6, 20), (13, 30), (17, 40)]); A['neck5.ty'] = [(4, 0), (12, -.40, 'in'), (40, -.40)]; A['bellG.ty'] = [(4, 0), (12, -.22, 'in'), (14, -.17, 'out'), (17, -.22, 'in'), (40, -.22)]; sink(A, 32, 40, .62); out['death'] = A.clip()

    # ---- victory 66: looks left, looks right, nobody complains ... then swings the big bell from side to side, hopping, for once as loud as she likes
    hi = neck_to(N, 1.15, .335); A = make(J, R, L, 66, loop=True, grip=[(0, 1), (20, 1), (25, 0), (55, 0), (62, 1)]); neck(A, hi, [(0, 1), (66, 1)]); A.add('root.ry', -24); A['head.ry'] = [(0, 0), (5, 26, 'out'), (9, 26), (13, -26, 'out'), (17, -26), (21, 0)]; A['lid?.rx'] = [(3, 0), (6, 16), (17, 16), (21, -12), (26, 102), (54, 102), (58, 0)]; A['hips.ty'] = [(0, 0), (4, -.02), (17, -.02), (22, -.05), (25, 0)]
    f = A.f; sw = K.curve([(20, 0), (26, 1), (33, -1), (40, 1), (47, -1), (54, .6), (60, -.15), (66, 0)], f); hop = np.where((f > 26) & (f < 54), np.abs(np.sin(np.pi*(f-26)/7)), 0); en = K.curve([(20, 0), (26, 1), (52, 1), (60, 0)], f)
    A['bell.rz'] = 46*sw; A['clapper.rz'] = -20*np.roll(sw, 2); A['arch4.rz'] = 14*sw; A['arch3.rz'] = 10*sw; A['arch2.rz'] = 5*sw; A['chest.rz'] = -11*sw; A['hips.rz'] = 6*sw; A['head.rz'] = 13*sw; A['arch3.rx'] = -12*en; A['arch4.rx'] = -16*en; A['bell.rx'] = 26*en; A['chest.rx'] = -7*en; A['head.rx'] = -10*en; A['root.ty'] = .085*hop; A['root.sq'] = .07*hop-.05*en*(1-hop)*(hop > 0); A['frill?.rx'] = -26*hop; A['cloak?.rx'] = 14*en-16*hop; A['mini?.rz'] = -26*sw
    up = [(0, 0), (20, 0), (26, 1, 'out'), (54, 1), (61, 0), (66, 0)]; wv = np.stack([-.05*sw, .03*hop, 0*sw], 1)*en[:, None]                    # hands off the cord, both arms thrown up and swinging along
    A.ik(('arm1R', 'arm2R', 'handR'), 'chest', np.array([-.34, .56, -.10])+wv, (-1, -.6, -.2), False, up); A.ik(('arm1L', 'arm2L', 'handL'), 'chest', np.array([.28, .56, .12])+wv, (1, -.5, 0), False, up)
    A['bell2.rz'] = 34*sw; A['bell3.rz'] = 44*sw; A['bellG.rz'] = 26*sw; A['neck2.rz'] = 7*sw; A['neck3.rz'] = 9*sw; A['neck5.rz'] = 4*sw; out['victory'] = A.clip()
    return out
