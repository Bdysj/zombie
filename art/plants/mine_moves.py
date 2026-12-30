"""All clips of classic-potato-mine. The joint pit carries him down into the ground (ty = -DEEP: only helmet and lamps look out), soil is the heap around the hole and stays where it is.
Fuse sprouts a, b, c and g (five stars): joints 1, 2 and l, the lamp. Besides the usual clips there are dazed (loop, sits on the ground after a blast) and slam (comes down in the ultimate)."""
import numpy as np
from moves_kit import stand, blink, flinch, sink

DEEP = .60
STANCE = {'chest.rx': -3, 'head.rx': 3}
SOFT = [('grass?', 4.0, .32), ('crown?', 4.4, .28), ('a1,b1,c1', 3.6, .24), ('a2,b2,c2', 4.4, .24), ('g1,g2', 3.0, .34), ('rackL,rackR', 3.2, .26)]
LAMPS = '[abcg]l'
STALK = '[abcg]1'
TIP = '[abcg]2'


def make(J, n, soft=1.0, **kw): return stand(J, n, STANCE, SOFT, soft, **kw)


def dizzy(A, k=1.0):
    """the pose he sits in after a blast; dazed, cast and hit start from it"""
    A[STALK+'.rx'] = 30*k; A[TIP+'.rx'] = 34*k; A[LAMPS+'.s'] = -.22*k; A['soil.sy'] = -.45*k; A['arm1?.rx'] = 16*k; A['waist.sq'] = -.04*k; A['lid?.rx'] = 16*k


def fade(A, a, b):
    """the same pose, gone between the frames a and b"""
    for key, v in ((STALK+'.rx', 30), (TIP+'.rx', 34), (LAMPS+'.s', -.22), ('soil.sy', -.45), ('arm1?.rx', 16), ('waist.sq', -.04), ('lid?.rx', 16)): A[key] = [(0, v), (a, v), (b, 0)]


def clips(J):
    out = {}
    # ---- idle 60: in the ground; the lamps look left and right and blink
    A = make(J, 60, .5, loop=True); A['pit.ty'] = -DEEP; A.wave('pit.ty', .010, 2); A['lid?.rx'] = 100
    A[STALK+'.ry'] = [(6, 0), (12, -34, 'out'), (24, -34), (31, 36, 'out'), (46, 36), (54, 0)]; A[STALK+'.rx'] = [(6, 0), (12, 14, 'out'), (24, 12), (28, -4), (32, 16, 'out'), (46, 14), (54, 0)]; A[TIP+'.rx'] = [(6, 0), (13, 16, 'out'), (24, 14), (28, 0), (33, 18, 'out'), (46, 16), (55, 0)]
    A.wave(STALK+'.rz', 3, 2); A[LAMPS+'.s'] = [(0, 0), (4, .16, 'out'), (12, 0), (30, 0), (34, .16, 'out'), (42, 0), (60, 0)]; A.wave('soil.sq', .012, 2); out['idle'] = A.clip()

    # ---- deploy 24: the soil bulges, the helmet pops up and he settles in his hole
    A = make(J, 24, .8); A['pit.ty'] = [(0, -1.45), (8, -1.30), (13, -.30, 'out'), (17, -.68, 'in'), (21, -.57), (24, -DEEP)]; A['soil.sy'] = [(0, -.9), (8, -.5), (13, .45, 'out'), (18, -.12), (24, 0)]; A['soil.s'] = [(0, -.5), (12, .06, 'out'), (20, 0)]
    A[STALK+'.rx'] = [(0, 70), (12, 60), (17, -18, 'out'), (24, 0)]; A[LAMPS+'.s'] = [(0, -.6), (13, -.5), (18, .25, 'out'), (24, 0)]; A['lid?.rx'] = [(0, 100), (24, 100)]; out['deploy'] = A.clip()

    # ---- attack 30, blast on 10: the lamps race, he ducks, then it throws him out of the ground; he lands on his seat
    A = make(J, 30, .8); A['pit.ty'] = [(0, -DEEP), (8, -DEEP-.10), (10, -.30, 'in'), (15, .50, 'out'), (20, 0, 'in'), (23, .05, 'out'), (26, 0, 'in'), (30, 0)]; A[LAMPS+'.s'] = [(0, 0), (1.5, .35), (3, 0), (4.5, .5), (6, .05), (7.5, .65), (10, .8), (12, -.4, 'out'), (30, -.22)]
    A['pit.sq'] = [(0, 0), (8, -.10), (11, .28, 'out'), (16, .06), (20, -.24, 'in'), (24, .06), (30, 0)]; A['soil.sy'] = [(0, 0), (8, .35), (10, .9), (13, -.6, 'out'), (30, -.45)]; A['soil.s'] = [(0, 0), (9, .05), (12, .16, 'out'), (20, 0)]; A['pit.ry'] = [(10, 0), (20, 360, 'out'), (30, 360)]
    A[STALK+'.rx'] = [(0, 0), (8, -10), (10, -10), (13, 62, 'out'), (19, -20), (30, 30)]; A[TIP+'.rx'] = [(0, 0), (10, 0), (14, 50, 'out'), (20, -10), (30, 34)]; A['arm1?.rx'] = [(0, 0), (9, 30), (12, -130, 'out'), (18, -110), (22, 30, 'in'), (30, 16)]; A['lid?.rx'] = [(0, 100), (9, 100), (11, -45, 'out'), (19, -45), (21, 100, 'out'), (24, 60), (30, 16)]; A['waist.sq'] = [(20, 0), (30, -.04)]
    A['head.rx'] = [(10, 0), (13, -18, 'out'), (20, 16, 'in'), (25, -6), (30, 0)]; out['attack'] = A.clip([10])

    # ---- dazed 48: sits on the ground, everything goes round
    A = make(J, 48, .8, loop=True); dizzy(A); A.wave('hips.rz', 7, 1); A.wave('hips.rx', 5, 1, phase=.25); A.wave('waist.rz', 5, 1, phase=-.06); A.wave('head.rz', 8, 1, phase=-.12); A.wave('head.rx', 7, 1, phase=.13); A.wave('head.ry', 9, 1, phase=.4)
    A.wave(STALK+'.rz', 16, 1, phase=-.25); A.wave(STALK+'.rx', 10, 1, phase=.0); A.wave('arm1?.rx', 7, 2, step=.5); A.wave('lidR.rx', 14, 1); A.wave('lidL.rx', 14, 1, phase=.5); A.wave('chest.sq', .03, 2); out['dazed'] = A.clip()

    # ---- cast 30: shakes his head and drills himself back in, the heap closes over him
    A = make(J, 30, .7); fade(A, 3, 14); A['pit.ty'] = [(0, 0), (6, .10, 'out'), (10, -.04, 'in'), (18, -.34), (26, -DEEP-.05), (30, -DEEP)]; A['pit.ry'] = [(5, 0), (12, 200, 'in'), (24, 940, 'lin'), (29, 1080, 'out'), (30, 1080)]
    A['pit.sq'] = [(0, 0), (6, .10, 'out'), (10, -.12, 'in'), (18, .04), (26, 0)]; A['soil.s'] = [(8, 0), (15, .08), (28, 0)]; A['soil.sy'] = [(8, 0), (16, .30), (25, .30), (28, -.10), (30, 0)]; A['arm1?.rx'] = [(3, 0), (9, 60, 'out'), (22, 70), (30, 0)]; A['head.ry'] = [(0, 0), (2, 16), (4, -14), (6, 0)]; A['lid?.rx'] = [(3, 0), (9, 60), (20, 100), (30, 100)]; out['cast'] = A.clip([26])

    # ---- hit 9
    A = make(J, 9, .8); dizzy(A); flinch(A, .9); A[STALK+'.rx'] = [(0, -10), (1, -30), (5, 12), (9, 0)]; out['hit'] = A.clip()

    # ---- ultimate: 24 to jump out and draw his breath, a loop of 30 in which he holds it and trembles (the program makes him bigger and lets him fly), 26 to let it out and dig in
    a, b, n = 24, 54, 80; A = make(J, n, .6, section=(a, b)); beat = lambda k, amp, ph=0.: (lambda f: amp*(np.sin(2*np.pi*(k*(f-a)/(b-a)+ph))-np.sin(2*np.pi*ph))*((f >= a) & (f <= b)))
    A['pit.ty'] = [(0, -DEEP), (3, -DEEP-.06), (9, .30, 'out'), (14, 0, 'in'), (60, 0), (70, -.34), (76, -DEEP-.04), (n, -DEEP)]; A['pit.ry'] = [(58, 0), (76, 720), (n, 720)]; A['pit.sq'] = [(0, 0), (8, .16), (14, -.18, 'in'), (18, .10), (a, 0), (b, 0), (58, -.14, 'out'), (64, 0)]
    A['chest.s'] = [(0, 0), (14, -.06), (a, .16, 'out'), (b, .16), (58, -.08, 'out'), (66, 0)]; A['chest.sx'] = [(14, 0), (a, .10), (b, .10), (58, 0)]; A['chest.rx'] = [(14, 0), (19, -14, 'out'), (a, -9), (b, -9), (60, 6), (68, 0)]; A['soil.sy'] = [(0, 0), (3, .3), (9, -.5, 'out'), (a, -.45), (b, -.45), (72, .2), (n, 0)]
    A['lid?.rx'] = [(0, 100), (6, -30, 'out'), (18, -34), (a, 60), (b, 60), (58, -20), (66, 100), (n, 100)]; A['lidR.rz'] = [(16, 0), (a, -14), (b, -14), (62, 0)]; A['lidL.rz'] = [(16, 0), (a, 14), (b, 14), (62, 0)]; A['arm1?.rx'] = [(0, 0), (9, -120, 'out'), (15, -20), (a, -48), (b, -48), (60, 40), (n, 0)]; A['arm1R.rz'] = [(14, 0), (a, -24), (b, -24), (62, 0)]; A['arm1L.rz'] = [(14, 0), (a, 24), (b, 24), (62, 0)]
    A[LAMPS+'.s'] = [(0, 0), (a, .22), (b, .22), (60, -.2), (n, 0)]; A[STALK+'.rx'] = [(0, 0), (9, 40), (15, -20), (a, 0), (b, 0), (60, 24), (n, 0)]; A['hips.rz'] = beat(5, 2.2); A['chest.sq'] = beat(3, .035); A[LAMPS+'.s'] = beat(5, .14); A[STALK+'.rz'] = beat(5, 5); A['arm1?.rx'] = beat(5, 5); out['ultimate'] = A.clip()

    # ---- slam 34: comes down flat as a pancake, springs up again and sits dizzy
    A = make(J, 34, .9); A['pit.sq'] = [(0, .30), (2, -.46, 'out'), (7, -.38), (12, .20, 'out'), (17, -.10), (22, .03), (28, 0)]; A['pit.ty'] = [(0, .12), (1, 0), (8, 0), (13, .16, 'out'), (17, 0, 'in')]; A['soil.sy'] = [(0, -.45), (34, -.45)]; A['soil.s'] = [(0, 0), (3, .22, 'out'), (20, 0)]
    A['arm1?.rx'] = [(0, -110), (2, -60), (12, -100, 'out'), (20, 0), (34, 16)]; A['lid?.rx'] = [(0, 100), (8, 100), (13, -30, 'out'), (22, -10), (34, 16)]; A[STALK+'.rx'] = [(0, -40), (3, 60, 'out'), (12, -20), (22, 30), (34, 30)]; A[TIP+'.rx'] = [(12, 0), (34, 34)]; A[LAMPS+'.s'] = [(0, .5), (4, -.3, 'out'), (34, -.22)]; A['waist.sq'] = [(20, 0), (34, -.04)]; out['slam'] = A.clip([1])

    # ---- death 36: the lamp goes out, he hiccups, falls on his side and is gone in the ground
    A = make(J, 36, 1.0); A['pit.sq'] = [(0, -.10), (4, .18, 'out'), (9, -.08), (14, 0), (20, -.12), (24, 0)]; A['pit.ty'] = [(0, 0), (4, .20, 'out'), (9, 0, 'in'), (20, .06)]; A['pit.rz'] = [(9, 0), (13, -10, 'out'), (20, 78, 'in'), (23, 70, 'out'), (26, 78, 'in'), (36, 80)]; A['pit.tx'] = [(9, 0), (20, -.18, 'in'), (36, -.20)]
    A[LAMPS+'.s'] = [(0, 0), (3, .5, 'out'), (6, -.4), (9, .2), (13, -.45), (36, -.6)]; A[STALK+'.rx'] = [(0, 0), (4, -30, 'out'), (12, 40), (20, 70), (36, 80)]; A['arm1?.rx'] = [(0, 0), (4, -100, 'out'), (13, -60), (20, 20, 'in'), (36, 34)]; A['lid?.rx'] = [(0, 0), (3, -40, 'out'), (10, -20), (18, 104), (36, 104)]; A['soil.sy'] = [(0, -.45), (26, -.5), (36, -.9)]
    sink(A, 27, 36, .75); out['death'] = A.clip()

    # ---- victory 60: two hops out of his hole, both hands up
    A = make(J, 60, loop=True); bt = lambda *v: [(30*k+x, *y) for k in (0, 1) for x, *y in v]; A['soil.sy'] = -.40; A['pit.ty'] = bt((0, 0), (5, 0), (12, .26, 'out'), (19, 0, 'in'), (30, 0)); A['pit.sq'] = bt((0, 0), (5, -.16), (10, .14, 'out'), (16, .05), (20, -.15, 'in'), (25, .04), (30, 0)); A['pit.ry'] = bt((0, -14), (15, 14), (30, -14))
    A['arm1?.rx'] = bt((0, -20), (5, 20), (11, -140, 'out'), (18, -130), (24, -30), (30, -20)); A['head.rz'] = [(0, 0), (12, 9), (30, 0), (42, -9), (60, 0)]; A[LAMPS+'.s'] = bt((0, 0), (12, .35, 'out'), (22, 0), (30, 0)); A['lid?.rx'] = bt((0, 0), (5, 60), (11, -30, 'out'), (18, -30), (21, 90, 'out'), (26, 0), (30, 0)); out['victory'] = A.clip()
    return out
