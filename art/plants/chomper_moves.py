"""All clips of classic-chomper. maw is the upper half of his mouth (rx < 0 opens), jaw the lower (rx > 0 opens); neck1, neck2 and head slide apart along tz/ty when he reaches out.
Besides the usual clips: chew (loop 30), gulp 24 (down it goes, frame 14 lands in the belly) and spit 22 (the bone leaves on 6)."""
import numpy as np
from moves_kit import stand, blink, breathe, burst, flinch, sink

STANCE = {'maw.rx': -13, 'jaw.rx': 9, 'chest.rx': -3, 'head.rx': 2, 'lidR.rx': -34, 'lidL.rx': -40, '*cheek?.s': -.62}
SOFT = [('base?', 4.2, .34), ('frill?', 3.6, .28), ('bloom?', 3.0, .32), ('podL,podR', 2.8, .28), ('urnL,urnR', 3.0, .20)]
CHEEK = '*cheek?'


def make(J, n, soft=1.0, **kw): return stand(J, n, STANCE, SOFT, soft, **kw)


def mouth(A, keys):
    """how far open, in degrees between the halves beyond the pose he stands in; -22 is shut"""
    A['maw.rx'] = [(f, -v*.60, *e) for f, v, *e in keys]; A['jaw.rx'] = [(f, v*.40, *e) for f, v, *e in keys]


def reach(A, keys):
    """the neck grows forward by so many metres and comes down on the way"""
    A['neck1.tz'] = [(f, v*.24, *e) for f, v, *e in keys]; A['neck2.tz'] = [(f, v*.38, *e) for f, v, *e in keys]; A['head.tz'] = [(f, v*.38, *e) for f, v, *e in keys]


def full(A, k, a=0, b=None):
    """cheeks blown up"""
    A[CHEEK+'.s'] = k+.62 if b is None else [(a, k+.62), (b, 0)]; A[CHEEK+'.tz'] = .050*k if b is None else [(a, .050*k), (b, 0)]; A['gcheek?.tz'] = .110*k if b is None else [(a, .110*k), (b, 0)]


def clips(J):
    out = {}; w2 = 2*np.pi
    # ---- idle 60: looks about, licks his lips, pats his belly
    A = make(J, 60, loop=True); breathe(A, 1.2, 1, .8); A['head.ry'] = [(4, 0), (12, -16), (24, -16), (32, 13), (42, 13), (50, 0)]; A['neck1.rx'] = [(4, 0), (14, 5), (30, -4), (46, 3), (56, 0)]; mouth(A, [(0, 0), (20, 0), (26, 20, 'out'), (31, -14, 'in'), (35, -10), (42, 0), (60, 0)]); A['tongue.tz'] = [(20, 0), (26, .06, 'out'), (31, 0)]; A['tongue.rx'] = [(20, 0), (26, -14, 'out'), (31, 0)]
    A['arm1R.rx'] = [(34, 0), (39, -26, 'out'), (42, 6, 'in'), (45, -20, 'out'), (48, 6, 'in'), (54, 0)]; A['waist.sq'] = [(41, 0), (43, -.035, 'out'), (47, .0), (49, -.03, 'out'), (55, 0)]; blink(A, 14, 47); out['idle'] = A.clip()

    # ---- deploy 26: a bud shoots up, the mouth snaps at the air
    A = make(J, 26, .7); burst(A, {'base?.rx': -72, 'frill?.rx': -60}, 14); A['neck1.rx'] = [(0, 40), (11, 30), (15, -14, 'out'), (20, 5), (25, 0)]; mouth(A, [(0, -20), (13, -20), (17, 52, 'out'), (20, -22, 'in'), (23, 6), (26, 0)]); A['arm1?.rx'] = [(0, 30), (11, 20), (16, -70, 'out'), (24, 0)]; out['deploy'] = A.clip()

    # ---- attack 28, shut on 10: draws his head back over his belly, mouth wide open, and shoots forward
    A = make(J, 28); mouth(A, [(0, 0), (4, 12), (8, 62, 'out'), (9, 74), (10, -22, 'snap'), (13, -8, 'out'), (15, -22, 'in'), (28, 0)]); reach(A, [(0, 0), (6, -.14), (7.5, -.15), (10, .42, 'in'), (14, .38), (22, -.03), (28, 0)])
    A['neck1.rx'] = [(0, 0), (7, -26, 'out'), (10, 9, 'in'), (15, 8), (23, -3), (28, 0)]; A['head.rx'] = [(0, 0), (7, -12, 'out'), (10, 7, 'in'), (14, -4, 'out'), (18, 4), (26, 0)]; A['chest.rx'] = [(0, 0), (7, -13), (10, 7, 'in'), (17, 5), (27, 0)]; A['hips.rx'] = [(0, 0), (7, -7), (10, 5, 'in'), (18, 2), (28, 0)]; A['waist.sq'] = [(0, 0), (7, -.07), (10, .07, 'in'), (18, -.02), (26, 0)]
    A['head.rz'] = [(10, 0), (13, 9, 'out'), (16, -9), (19, 5), (23, 0)]; A['arm1?.rx'] = [(0, 0), (7, 34), (10, -58, 'in'), (17, -40), (27, 0)]; A['lid?.rx'] = [(0, 0), (7, -34, 'out'), (9, -20), (12, 80, 'out'), (16, 70), (24, 0)]; out['attack'] = A.clip([10])

    # ---- hit 9
    A = make(J, 9, .8); flinch(A); mouth(A, [(0, 14), (1, 34), (4, -10), (9, 0)]); A['neck1.rx'] = [(0, -8), (1, -20), (5, 5), (9, 0)]; A['arm1?.rx'] = [(0, -20), (1, -46), (5, -10), (9, 0)]; out['hit'] = A.clip()

    # ---- cast 34, shut on 16: crouches like a spring, then the neck shoots out as long as he is tall and hauls something back
    A = make(J, 34); reach(A, [(0, 0), (10, -.20), (13, -.22), (16, 1.35, 'in'), (18, 1.30), (24, -.06, 'io'), (29, .03), (34, 0)]); mouth(A, [(0, 0), (8, -18), (12, 20), (15, 84, 'out'), (16, -22, 'snap'), (23, -22), (28, 8), (34, 0)])
    A['neck1.rx'] = [(0, 0), (12, -34, 'out'), (16, 2, 'in'), (19, 0), (25, -20, 'out'), (31, 3), (34, 0)]; A['head.rx'] = [(0, 0), (12, 22), (16, -2, 'in'), (20, -4), (25, 14), (34, 0)]; A['neck2.rz'] = [(4, 0), (8, 9), (12, -9), (16, 0)]; A['head.rz'] = [(16, 0), (18, 13, 'out'), (20, -13), (22, 10), (25, 0)]
    A['hips.rx'] = [(0, 0), (12, -12), (16, 6, 'in'), (20, 5), (25, -10, 'out'), (34, 0)]; A['root.sq'] = [(0, 0), (12, -.13), (16, .10, 'in'), (21, .03), (25, -.08), (31, 0)]; A['chest.rx'] = [(0, 0), (12, -14), (16, 6, 'in'), (20, 5), (25, -10), (34, 0)]
    A['arm1?.rx'] = [(0, 0), (12, 42), (16, -84, 'in'), (20, -76), (25, 24), (34, 0)]; A['lid?.rx'] = [(0, 0), (10, 40), (13, -34, 'out'), (16, -10), (17, 86, 'out'), (23, 80), (30, 0)]; A['base?.rx'] = [(10, 0), (13, 10), (17, -16, 'out'), (26, 0)]; out['cast'] = A.clip([16])

    # ---- chew 30, loop: two rounds, cheeks like balls, the lump goes from one side to the other, something still kicks inside
    A = make(J, 30, .8, loop=True); f = A.f; beat = lambda ph: np.sin(w2*(f/15+ph)); mouth(A, [(0, -19), (30, -19)]); A['jaw.rx'] = 6.5*(1+beat(.0)); A['jaw.ry'] = 7*beat(.25); A['jaw.tx'] = .016*beat(.25)
    full(A, .72); A['cheekR.s'] = .34*beat(.10); A['gcheekR.s'] = .34*beat(.10); A['cheekL.s'] = -.34*beat(.10); A['gcheekL.s'] = -.34*beat(.10); A['cheekR.tz'] = .020*beat(.10); A['gcheekR.tz'] = .034*beat(.10); A['cheekL.tz'] = -.020*beat(.10); A['gcheekL.tz'] = -.034*beat(.10)
    A['head.rz'] = 6*np.sin(w2*f/30); A['head.rx'] = 3*beat(.0)+4; A['neck1.rx'] = -9+2.5*beat(.2); A['chest.sq'] = .03*beat(.1); A['waist.sq'] = -.03+.02*beat(.3); A['lid?.rx'] = 78+10*beat(.0); A['lidR.rz'] = -8; A['lidL.rz'] = 8; A['arm1?.rx'] = -26+8*beat(.5); A['arm1R.rz'] = -14; A['arm1L.rz'] = 14
    kick = lambda at: 1.0*np.exp(-((np.minimum(np.abs(f-at), 30-np.abs(f-at)))/2.0)**2); A['pokeA.tz'] = .085*kick(5); A['pokeB.tz'] = .080*kick(15); A['pokeC.tz'] = .075*kick(23); out['chew'] = A.clip()

    # ---- gulp 24: throws his head back, the lump runs down the neck (14) and the belly takes it
    A = make(J, 24); A['neck1.rx'] = [(0, -9), (5, -30, 'out'), (11, -26), (17, 10, 'out'), (24, 0)]; A['head.rx'] = [(0, 4), (5, -36, 'out'), (11, -30), (17, 10, 'out'), (24, 0)]; mouth(A, [(0, -19), (16, -22), (19, 26, 'out'), (24, 0)]); full(A, .5, 0, 6); A['head.sx'] = 0
    A['neck2.s'] = [(3, 0), (7, .42, 'out'), (11, 0)]; A['neck1.s'] = [(7, 0), (10.5, .42, 'out'), (14, 0)]; A['head.s'] = [(3, 0), (7, -.20), (11, 0)]; A['neck2.s'] = [(7, 0), (10.5, -.28), (14, 0)]; A['chest.s'] = [(10, 0), (13, .16, 'out'), (17, -.02), (21, 0)]; A['neck1.s'] = [(10, 0), (13, -.12), (17, 0)]
    A['waist.sx'] = [(12, 0), (15, .14, 'out'), (19, -.03), (24, 0)]; A['waist.sz'] = [(12, 0), (15, .14, 'out'), (19, -.03), (24, 0)]; A['hips.sq'] = [(12, 0), (15, -.08, 'out'), (20, .03), (24, 0)]; A['pokeA.tz'] = [(12, 0), (16, .075, 'out'), (22, 0)]; A['pokeB.tz'] = [(14, 0), (18, .070, 'out'), (24, 0)]
    A['lid?.rx'] = [(0, 60), (4, 96), (14, 96), (18, -20, 'out'), (24, 0)]; A['arm1?.rx'] = [(0, -26), (6, -50), (14, -44), (17, 14, 'out'), (24, 0)]; out['gulp'] = A.clip([14])

    # ---- spit 22, off on 6: the belly squeezes, the neck cracks like a whip
    A = make(J, 22); A['waist.sx'] = [(0, 0), (3, .10), (6, -.12, 'in'), (13, .03), (20, 0)]; A['waist.sz'] = [(0, 0), (3, .10), (6, -.12, 'in'), (13, .03), (20, 0)]; mouth(A, [(0, 0), (3, -22), (5, -22), (6, 66, 'snap'), (10, 56), (18, -6), (22, 0)]); A[CHEEK+'.s'] = [(0, 0), (4, 1.35, 'out'), (6.5, 0, 'in')]; A[CHEEK+'.tz'] = [(0, 0), (4, .05, 'out'), (6.5, 0, 'in')]
    A['neck1.rx'] = [(0, 0), (4, -24, 'out'), (6, 20, 'in'), (10, 12), (17, -5), (22, 0)]; reach(A, [(0, 0), (4, -.12), (6, .24, 'in'), (10, .10), (18, 0)]); A['head.rx'] = [(0, 0), (4, -8), (6, 6, 'in'), (9, -12, 'out'), (20, 0)]; A['chest.rx'] = [(0, 0), (4, -11), (6, 12, 'in'), (18, 0)]; A['hips.rx'] = [(0, 0), (4, -6), (6, 6, 'in'), (9, -7, 'out'), (18, 0)]; A['tongue.tz'] = [(5, 0), (7, .10, 'out'), (14, 0)]
    A['lid?.rx'] = [(0, 0), (4, 90), (6, 90), (9, -20, 'out'), (18, 0)]; A['arm1?.rx'] = [(0, 0), (4, 40), (6, -50, 'in'), (20, 0)]; out['spit'] = A.clip([6])

    # ---- ultimate: 30 to blow himself up and tear his mouth open, a loop of 30 in which he draws, 26 for the bite (shut on 62)
    a, b, n = 30, 60, 86; A = make(J, n, .8, section=(a, b)); f = A.f; L = lambda k, amp, ph=0.: amp*(np.sin(w2*(k*(f-a)/(b-a)+ph))-np.sin(w2*ph))*((f >= a) & (f <= b))
    mouth(A, [(0, 0), (10, -22), (16, -22), (24, 106, 'out'), (a, 98), (b, 98), (61, 104), (62, -22, 'snap'), (66, -6, 'out'), (69, -22, 'in'), (n, 0)]); reach(A, [(0, 0), (12, -.20), (16, -.22), (24, .16, 'out'), (a, .12), (b, .12), (62, .50, 'in'), (66, .42), (76, -.02), (n, 0)])
    A['neck1.rx'] = [(0, 0), (14, -34), (24, 8, 'out'), (a, 4), (b, 4), (62, 9, 'in'), (70, -16, 'out'), (80, 3), (n, 0)]; A['head.rx'] = [(0, 0), (14, 18), (24, -10, 'out'), (a, -6), (b, -6), (62, 5, 'in'), (70, -10), (n, 0)]; A['hips.rx'] = [(0, 0), (14, -12), (24, 10, 'out'), (a, 7), (b, 7), (62, 8, 'in'), (72, -5), (n, 0)]; A['root.sq'] = [(0, 0), (13, -.14), (22, .10, 'out'), (a, 0), (b, 0), (62, -.08, 'in'), (70, .05), (n, 0)]
    A['waist.sx'] = [(0, 0), (14, -.12), (a, .10), (b, .10), (62, .22, 'out'), (72, .04), (n, 0)]; A['waist.sz'] = [(0, 0), (14, -.12), (a, .10), (b, .10), (62, .22, 'out'), (72, .04), (n, 0)]; A['arm1?.rx'] = [(0, 0), (14, 44), (24, -96, 'out'), (a, -82), (b, -82), (62, 10, 'in'), (74, -30), (n, 0)]; A['arm1R.rz'] = [(16, 0), (24, -34), (b, -34), (64, 0)]; A['arm1L.rz'] = [(16, 0), (24, 34), (b, 34), (64, 0)]
    A['lid?.rx'] = [(0, 0), (12, 84), (16, 84), (22, -44, 'out'), (a, -34), (b, -34), (62, 90, 'out'), (74, 80), (n, 0)]; A['bloom?.rx'] = [(0, 0), (13, 26), (24, -22, 'out'), (a, -14), (b, -14), (63, 24, 'out'), (76, 0)]; A[CHEEK+'.s'] = [(61, 0), (63, 1.35, 'out'), (76, 1.1), (n, .0)]; A['head.rz'] = [(63, 0), (66, 9), (70, -9), (75, 0)]
    A['maw.rx'] = L(6, 2.2); A['jaw.rx'] = L(6, 2.2, .3); A['head.rz'] = L(3, 2.4); A['tongue.rx'] = L(4, 9); A['waist.sq'] = L(2, .035); A['neck1.rz'] = L(2, 2.2, .1); A['bloom?.rx'] = L(5, 4); A['urn?.rx'] = L(4, 9); A['arm1?.rx'] = L(4, 5); out['ultimate'] = A.clip()

    # ---- death 38: hiccups, coughs up the last bone of nobody, wilts over his own belly and goes flat
    A = make(J, 38, 1.0); mouth(A, [(0, 0), (3, 60, 'out'), (9, 20), (13, 48, 'out'), (20, -10), (26, 18), (38, 10)]); A['neck1.rx'] = [(0, 0), (3, -26, 'out'), (10, -8), (13, -18, 'out'), (22, 74, 'in'), (25, 66, 'out'), (28, 74), (38, 78)]; A['neck2.rx'] = [(0, 0), (12, 0), (22, 30, 'in'), (38, 34)]; A['head.rx'] = [(0, 0), (3, -16, 'out'), (13, -20), (22, 10, 'in'), (38, 14)]
    A['waist.sq'] = [(0, 0), (3, .10, 'out'), (9, 0), (13, .08, 'out'), (24, -.18, 'in'), (38, -.34)]; A['chest.rx'] = [(0, 0), (13, -8), (23, 18, 'in'), (38, 22)]; A['hips.rz'] = [(13, 0), (24, -9), (38, -12)]; A['arm1?.rx'] = [(0, 0), (3, -90, 'out'), (13, -70), (22, 24, 'in'), (38, 30)]; A['lid?.rx'] = [(0, 0), (2, -40, 'out'), (12, -24), (18, 100), (38, 104)]; A['base?.rx'] = [(14, 0), (28, 22)]; A['frill?.rx'] = [(14, 0), (26, 34)]; A['bloom?.rx'] = [(14, 0), (26, -40)]
    A['pokeA.tz'] = [(1, 0), (4, .08, 'out'), (9, 0), (13, .08, 'out'), (18, 0)]; sink(A, 30, 38); out['death'] = A.clip()

    # ---- victory 60: snaps left, snaps right, drums on his belly
    A = make(J, 60, loop=True); bt = lambda *v: [(30*k+x, *y) for k in (0, 1) for x, *y in v]; mouth(A, bt((0, 0), (6, 60, 'out'), (9, -22, 'in'), (13, 40, 'out'), (16, -22, 'in'), (24, 0), (30, 0))); A['neck1.rx'] = bt((0, 0), (7, -20, 'out'), (16, -14), (26, 3), (30, 0)); A['head.ry'] = [(0, 0), (7, -26, 'out'), (20, -22), (30, 0), (37, 26, 'out'), (50, 22), (60, 0)]; A['root.sq'] = bt((0, 0), (4, -.10), (9, .10, 'out'), (15, -.04), (22, 0), (30, 0)); A['root.ty'] = bt((0, 0), (4, 0), (9, .09, 'out'), (14, 0, 'in'), (30, 0))
    A['arm1R.rx'] = bt((0, 0), (16, 0), (19, -44, 'out'), (22, 8, 'in'), (25, -30, 'out'), (28, 6, 'in'), (30, 0)); A['arm1L.rx'] = bt((0, 0), (16, 0), (19, 8), (22, -44, 'out'), (25, 8, 'in'), (28, -20, 'out'), (30, 0)); A['waist.sq'] = bt((0, 0), (21, 0), (23, -.05, 'out'), (26, .01), (29, -.02), (30, 0)); A['lid?.rx'] = bt((0, 0), (5, -26, 'out'), (10, 70, 'out'), (20, 62), (27, 0), (30, 0)); out['victory'] = A.clip()
    return out
