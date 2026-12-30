"""All clips of classic-melon-pult. Throwing arms a, b, c and g (five stars): rx > 0 swings forward over his head, < 0 bends back. The melon pulls him, he never holds it still."""
import numpy as np
from artkit import rig as K
from moves_kit import stand, blink, breathe, burst, flinch, sink

STANCE = {'chest.rx': -7, 'waist.rx': -3, 'head.rx': 7, 'lidR.rx': -30, 'lidL.rx': -36, 'head.rz': -3}
SOFT = [('base?', 4.2, .34), ('frill?', 3.4, .28), ('curl', 3.6, .20), ('crown?', 4.0, .26), ('a3,b3,c3', 4.2, .26), ('g3', 3.2, .34)]
LAG = dict(a=0., b=.8, c=-.6, g=0.)                                                            # frames: three melons leave one after the other, at most three frames apart


def make(J, n, soft=1.0, **kw): return stand(J, n, STANCE, SOFT, soft, **kw)


def swing(A, keys, k=1.0, big=.80):
    """keys (frame, degrees, ease) of the whole arm; the tip lags on the way back and whips on the way out"""
    for m, q in zip('abcg', (1, 1.18, .82, big)):
        for j, w in (('1', .50), ('2', .30), ('3', .20)): A.add(f'{m}{j}.rx', [(max(f+LAG[m]*(0 < f < A.nf-1), 0), v*w*k*q, *e) for f, v, *e in keys])


def load(A, off, back, end, full=0.0):
    """the melon is gone from frame off and a new one swells in the cup between back and end"""
    for m in 'abcg': f = off+LAG[m]*1.0; A.add(m+'mel.s', [(0, 0), (f, 0), (f+.5, -.985, 'hold'), (back, -.985), (end-3, .10+full, 'out'), (end, 0)])


def clips(J):
    out = {}; w2 = 2*np.pi
    # ---- idle 60: the melon pulls him back, he catches his balance, pats his belly
    A = make(J, 60, loop=True); breathe(A, 1.0, 1, 1.2)
    for m, k in zip('abcg', (1, 1.2, .9, .7)): A.wave(m+'1.rx', 2.6*k, phase=-.12); A.wave(m+'2.rx', 2.4*k, phase=-.22); A.wave(m+'3.rx', 2.6*k, phase=-.32); A.wave(m+'1.rz', 1.6*k, phase=.2); A.wave(m+'mel.sq', .025, 2, phase=.1)
    A['hips.rx'] = [(28, 0), (35, -5), (40, 3, 'out'), (47, 0)]; A['head.ry'] = [(6, 0), (13, -14), (22, -14), (28, 0)]; A['head.rx'] = [(28, 0), (35, 7), (41, -4, 'out'), (48, 0)]; A['arm1?.rx'] = [(28, 0), (35, -34, 'out'), (42, -10), (50, 0)]; A['lid?.rx'] = [(29, 0), (34, -18, 'out'), (44, 0)]; A['cart.tz'] = [(28, 0), (35, -.012), (41, .008), (48, 0)]; blink(A, 16, 53); out['idle'] = A.clip()

    # ---- deploy 26: bursts out of the soil, the arm unrolls after him and the melon lands in its cup
    A = make(J, 26, .7); burst(A, {'base?.rx': -72, 'frill?.rx': 40}, 14); swing(A, [(0, 100), (11, 88), (16, -34, 'out'), (20, 10), (25, 0)]); A['?mel.s'] = [(0, -.7), (12, -.7), (17, .18, 'out'), (22, -.04), (26, 0)]; A['arm1?.rx'] = [(0, 30), (11, 20), (16, -70, 'out'), (24, 0)]; A['cart.sy'] = [(0, -.5), (11, .1), (14, -.12, 'in'), (19, 0)]; out['deploy'] = A.clip()

    # ---- attack 28, release on 14: hauls the melon far back, then the arm whips over his head
    A = make(J, 28); swing(A, [(0, 0), (9, -36), (11, -40), (14, 34, 'snap'), (17, 66, 'out'), (22, -9), (28, 0)]); load(A, 14, 20, 27)
    A['hips.rx'] = [(0, 0), (9, -9), (11, -11), (14, 9, 'snap'), (18, 14, 'out'), (24, -2), (28, 0)]; A['chest.rx'] = [(0, 0), (9, -11), (11, -13), (14, 13, 'snap'), (18, 16, 'out'), (24, -3), (28, 0)]; A['head.rx'] = [(0, 0), (9, 12), (11, 14), (14, -10, 'snap'), (18, -15, 'out'), (26, 0)]; A['waist.sq'] = [(0, 0), (11, -.09), (14, .08, 'snap'), (20, -.03), (26, 0)]
    A['arm1?.rx'] = [(0, 0), (10, 34), (11, 38), (14, -62, 'snap'), (20, -40), (28, 0)]; A['lid?.rx'] = [(0, 0), (9, 24), (11, 28), (14, -22, 'snap'), (24, 0)]; A['cart.tz'] = [(0, 0), (11, -.04), (14, .02, 'snap'), (17, .06, 'out'), (25, 0)]; A['wheel?.rx'] = [(0, 0), (11, -14), (17, 22, 'out'), (25, 0)]; A['cart.rx'] = [(11, 0), (14, 4, 'snap'), (18, -3), (24, 0)]; out['attack'] = A.clip([14])

    # ---- hit 9
    A = make(J, 9, .8); flinch(A); swing(A, [(0, -8), (1, -18), (4, 8), (9, 0)]); A['arm1?.rx'] = [(0, -20), (1, -46), (5, -10), (9, 0)]; out['hit'] = A.clip()

    # ---- cast 34, release on 16: the melon swells until the cup groans, he sits down under it, then jumps and flings it high
    A = make(J, 34); swing(A, [(0, 0), (5, 8), (12, -52), (14, -56), (16, 22, 'snap'), (19, 78, 'out'), (26, -10), (33, 0)]); A['?mel.s'] = [(3, 0), (12, .30), (14, .34), (16, .34)]; load(A, 16, 25, 33); A['?mel.s'] = [(0, 0), (16, 0), (17, -.34, 'hold')]
    A['hips.ty'] = [(0, 0), (12, -.050), (14, -.055), (16, .04, 'snap'), (19, .07, 'out'), (23, -.01, 'in'), (28, 0)]; A['root.sq'] = [(0, 0), (12, -.12), (14, -.13), (16, .10, 'snap'), (22, -.06), (28, 0)]; A['hips.rx'] = [(0, 0), (12, -15), (14, -17), (16, 10, 'snap'), (19, 18, 'out'), (27, 0)]; A['chest.rx'] = [(0, 0), (12, -14), (14, -16), (16, 14, 'snap'), (19, 20, 'out'), (27, -3), (33, 0)]; A['head.rx'] = [(0, 0), (12, 18), (14, 20), (16, -8, 'snap'), (19, -20, 'out'), (30, 0)]
    A['arm1?.rx'] = [(0, 0), (12, 40), (14, 46), (16, -80, 'snap'), (22, -88), (32, 0)]; A['lid?.rx'] = [(0, 0), (11, 30), (14, 38), (16, -28, 'snap'), (28, 0)]; A['cart.sy'] = [(0, 0), (13, -.10), (16, .12, 'snap'), (21, 0)]; A['wheel?.rx'] = [(0, 0), (14, -30), (19, 40, 'out'), (30, 0)]; A['base?.rx'] = [(12, 8), (17, -20, 'out'), (26, 0)]; out['cast'] = A.clip([16])

    # ---- ultimate: 24 wind-up, a loop of 26 per melon (leaves on 34), 24 to come down. The rules throw one melon every 26 steps
    a, b, n = 24, 50, 74; A = make(J, n, section=(a, b)); f = A.f
    swing(A, [(0, 0), (6, 14), (16, -44, 'out'), (20, -30), (a, -34), (31, -52), (34, 24, 'snap'), (37, 74, 'out'), (43, -22), (b, -34), (60, 12), (67, -6), (n, 0)])
    A['?mel.s'] = [(0, 0), (6, 0), (18, .16, 'out'), (a, .12), (31, .22), (34, .22), (34.5, -.985, 'hold'), (39, -.985), (47, .20, 'out'), (b, .12), (60, 0)]
    A['hips.rx'] = [(0, 0), (6, 6), (16, -14, 'out'), (a, -9), (31, -15), (34, 9, 'snap'), (37, 17, 'out'), (44, -4), (b, -9), (62, 4), (n, 0)]; A['chest.rx'] = [(0, 0), (6, 8), (16, -14, 'out'), (a, -8), (31, -14), (34, 13, 'snap'), (37, 18, 'out'), (44, -4), (b, -8), (62, 5), (n, 0)]; A['head.rx'] = [(0, 0), (16, 12, 'out'), (a, 9), (31, 16), (34, -8, 'snap'), (38, -20, 'out'), (b, 9), (62, -10), (n, 0)]
    A['root.sq'] = [(0, 0), (6, -.10), (16, .10, 'out'), (a, 0), (31, -.10), (34, .09, 'snap'), (41, -.04), (b, 0), (60, .04), (n, 0)]; A['hips.ty'] = [(a, 0), (31, -.04), (35, .06, 'out'), (41, 0, 'in'), (b, 0)]; A['arm1R.rx'] = [(0, 0), (16, -100, 'out'), (a, -86), (31, -116), (34, -64, 'snap'), (40, -80), (b, -86), (60, -60), (n, 0)]; A['arm1L.rx'] = [(0, 0), (16, -30), (a, 10), (31, 36), (34, -70, 'snap'), (42, -20), (b, 10), (n, 0)]
    A['lid?.rx'] = [(0, 0), (14, 34), (18, -18, 'out'), (a, 4), (31, 24), (34, -26, 'snap'), (44, 0), (b, 4), (58, 100), (68, 100), (n, 0)]; A['cart.tz'] = [(0, 0), (a, -.02), (31, -.06), (34, .02, 'snap'), (37, .07, 'out'), (b, -.02), (62, 0)]; A['wheel?.rx'] = [(0, 0), (a, -8), (31, -30), (37, 34, 'out'), (b, -8), (62, 0)]; A['base?.rx'] = [(10, 0), (18, -16), (a, -10), (b, -10), (64, 0)]; out['ultimate'] = A.clip([34])

    # ---- death 38: the melon wins, pulls him over backwards and rolls away
    A = make(J, 38, 1.1); A['lid?.rx'] = [(0, 0), (2, -30, 'out'), (9, -30), (14, 20), (18, 104), (38, 104)]; swing(A, [(0, 0), (3, 12), (12, -56, 'in'), (15, -46, 'out'), (18, -58, 'in'), (38, -60)])
    A['hips.rx'] = [(0, 0), (3, 6), (12, -40, 'in'), (15, -33, 'out'), (18, -42, 'in'), (38, -43)]; A['waist.rx'] = [(0, 0), (3, 4), (12, -20, 'in'), (38, -22)]; A['chest.rx'] = [(0, 0), (2, 8, 'out'), (12, -14, 'in'), (38, -16)]; A['head.rx'] = [(0, 0), (2, -10, 'out'), (12, 16, 'in'), (15, -10, 'out'), (20, 4), (38, 0)]; A['head.rz'] = [(5, 0), (15, -10), (22, 12), (38, 14)]; A['arm1?.rx'] = [(0, 0), (6, -90, 'out'), (12, -120), (18, -50, 'in'), (38, -46)]
    for m, x, z, r, s in (('a', -.34, -.10, .19, 13), ('b', .20, -.72, .155, 12), ('c', .36, .26, .155, 14), ('g', -.12, .30, .37, 13)):
        q = np.array(next(j.pos for j in J if j.name == m+'mel')); A.place(m+'mel', [(s, q+[0, -.25, -.30]), (s+4, ((q[0]+x)/2, max(r+.14, .3), -.62), 'out'), (s+8, (x*.7, r, (z-.6)/2), 'in'), (s+11, (x*.85, r+.05, z*.7), 'out'), (s+14, (x, r, z), 'in'), (38, (x*1.1, r*.55, z*1.1), 'out')], [(s-3, 0), (s, 1), (38, 1)]); A[m+'mel.rx'] = [(s, 0), (s+14, 300, 'lin'), (38, 380, 'out')]; A[m+'mel.s'] = [(29, 0), (37, -.97, 'in'), (38, -.97)]
    A['base?.rx'] = [(6, 0), (16, 16), (28, 22)]; A['cart.sy'] = [(28, 0), (38, -.5)]; sink(A, 29, 38, .60); out['death'] = A.clip()

    # ---- victory 60: tosses the melon up and catches it, twice
    A = make(J, 60, loop=True); bt = lambda *v: [(30*k+x, *y) for k in (0, 1) for x, *y in v]; A.add('root.ry', -24)
    swing(A, bt((0, 0), (5, -26), (10, 18, 'out'), (18, 10), (22, -20, 'in'), (26, 4), (30, 0))); A['amel,bmel,cmel.ty'] = bt((0, 0), (8, 0), (15, .34, 'out'), (22, -.02, 'in'), (25, .02), (30, 0)); A['gmel.ty'] = bt((0, 0), (8, 0), (15, .17, 'out'), (22, -.01, 'in'), (30, 0)); A['?mel.ry'] = [(0, 0), (8, 0), (22, 360, 'lin'), (38, 360), (52, 720, 'lin'), (60, 720)]
    A['root.sq'] = bt((0, 0), (5, -.10), (10, .10, 'out'), (18, 0), (22, -.09, 'in'), (26, .02), (30, 0)); A['root.ty'] = bt((5, 0), (11, .07, 'out'), (17, 0, 'in')); A['arm1?.rx'] = bt((0, 0), (5, 20), (11, -120, 'out'), (20, -110), (28, 0), (30, 0)); A['head.rx'] = bt((0, 0), (11, -20, 'out'), (18, -20), (24, 6), (30, 0)); A['lid?.rx'] = bt((0, 0), (6, 30), (11, -14, 'out'), (18, -14), (22, 100), (27, 100), (30, 0)); A['wheel?.rx'] = [(0, 0), (30, 90), (60, 0)]
    out['victory'] = A.clip()
    for t in out['victory'].tracks.values(): t['R'][-1] = t['R'][0]
    return out