"""All clips of pea. Frames at 30 fps. rx>0 nods forward, ry<0 turns to the camera, pod.rx<0 lifts the muzzle."""
import numpy as np
from artkit import rig as K, face

STANCE = {'chest.rx': -5, 'waist.rx': 4, 'chest.rz': 3, 'lidR.rx': -27, 'lidL.rx': -34, 'lidR.rz': -9, 'lidL.rz': 7, 'pod.rx': -2, 'head.rz': 5, 'head.rx': -3}
SOFT = [('crown?', 3.6, .26), ('ear?', 3.4, .28), ('ear?_2', 3.0, .24), ('cape?', 3.2, .30), ('hood1', 3.6, .30), ('hood2', 2.8, .24), ('tail1', 3.0, .20), ('base?', 4.2, .35), ('base?_2', 3.2, .28)]


def gun(A, tz=None, rx=None, s=None, sw=None, ty=None, rz=None):
    """the giant pod it rides at five stars: recoil, pitch, flower at the muzzle, swelling"""
    for c, k in (('gun.tz', tz), ('gun.rx', rx), ('gun.ty', ty), ('gun.rz', rz), ('gunM.s', s), ('gun.sx', sw), ('gun.sy', sw)):
        if k is not None: A[c] = k


def make(J, GRIP, n, soft=1.0, **kw):
    A = K.Anim(J, n, stance=STANCE, **kw); face.attach(A)
    A.ik(('arm1R', 'arm2R', 'handR'), 'pod', GRIP['R'], (-.7, -1, .1), True); A.ik(('arm1L', 'arm2L', 'handL'), 'pod', GRIP['L'], (1, -.5, -.3), True)
    for p, hz, d in SOFT: A.spring(p, hz, d, soft)
    return A


def blink(A, *at, close=104):
    for f in at: A['lid?.rx'] = [(f-2, 0), (f, close, 'out'), (f+1, close), (f+5, 0)]; A['eye?.sy'] = [(f-2, 0), (f, -.12), (f+1, -.12), (f+5, 0)]


def shot(A, f, k=1.0, muz=.30):
    """the pod arches like a bow before f, is straight when the pea leaves on f, whips up afterwards"""
    a, r = max(f-8, 0), f+9; bow = lambda d, up: [(a, 0), (f-2, d*k), (f, 0, 'snap'), (f+2, -up*k, 'out'), (f+5, 2*k), (r, 0)]
    A['podF1.rx'] = bow(13, 6); A['podF2.rx'] = bow(17, 9); A['podB1.rx'] = bow(11, 4); A['podB2.rx'] = bow(15, 6)
    A['muz.sx'] = A_mz = [(a, 0), (f-2, -.22*k), (f, muz*k, 'snap'), (f+4, -.06), (r, 0)]; A['muz.sy'] = A_mz; A['calyx.sq'] = [(a, 0), (f-2, -.14*k), (f, .15*k, 'snap'), (f+5, 0)]


def clips(J, GRIP, PT):
    out = {}; POS = {j.name: np.array(j.pos) for j in J}; slot = np.array([POS[f'pea{i}'] for i in range(5)]); axis = np.array([0, .07, 1.0]); axis /= np.linalg.norm(axis)

    # ---- idle 60: breathes under the load; a ripple runs through the peas and it glances up at them
    A = make(J, GRIP, 60, loop=True)
    A.wave('chest.sq', .018); A.wave('waist.sq', .016, phase=.04); A.wave('hips.rz', 2.0, phase=.1); A.wave('waist.rz', -1.6, phase=.02); A.wave('chest.rx', 2.2, phase=-.08); A.wave('head.rx', -2.4, phase=-.16); A.wave('pod.ty', .010, phase=-.14); A.wave('pod.rx', 1.8, phase=-.22); A.wave('pod.rz', 2, phase=.3)
    A['head.ry'] = [(26, 0), (33, 13), (47, 13), (54, 0)]; A['head.rx'] = [(26, 0), (33, -9), (47, -9), (54, 0)]; A['head.rz'] = [(26, 0), (33, 6), (47, 6), (54, 0)]
    for i in range(5): f = 32+3*i; A[f'pea{4-i}.ty'] = [(f, 0), (f+3, .040, 'out'), (f+6, 0, 'in'), (f+8, .010), (f+10, 0)]
    A['earR.ry'] = [(8, 0), (10, -16), (12, 6), (14, -9), (17, 0)]; blink(A, 14, 50); A.wave('gun.sx', .018, phase=.1); A.wave('gun.sy', .018, phase=.1); A.wave('gun.rx', .9, phase=-.1); A.wave('gunM.s', .035, 2, phase=.2); out['idle'] = A.clip()

    # ---- deploy 26: shoots up out of the soil with the pod upright, squashes, lets the pod drop onto the shoulder
    A = make(J, GRIP, 26, .7)
    A['root.ty'] = [(0, -1.42), (6, -1.30), (10, .13, 'out'), (13, 0, 'in'), (26, 0)]; A['root.sq'] = [(0, 0), (7, .12), (10, .12), (13, -.10, 'in'), (17, .035), (21, 0)]
    A['pod.rx'] = [(0, -74), (12, -70), (16, 9, 'in'), (19, -5), (23, 0)]; A['pod.ty'] = [(0, .02), (11, .10), (16, -.03, 'in'), (20, .012), (24, 0)]; A['pod.tz'] = [(0, -.10), (12, -.10), (16, 0)]
    A['handR.w'] = [(0, .35), (12, .45), (15, 1)]; A['chest.rx'] = [(0, 10), (10, -10), (13, 16, 'in'), (16, 20), (20, -4), (25, 0)]; A['head.rx'] = [(0, 14), (10, -14), (14, 14), (18, 10), (22, -5), (26, 0)]; A['head.ry'] = [(0, 20), (16, 20), (22, 0)]
    A['base?.rx'] = [(0, -78), (10, -70), (15, 14, 'out'), (19, -5), (23, 0)]; A['base?_2.rx'] = [(0, -20), (11, -30), (17, 12), (22, 0)]; A['cape?.rx'] = [(0, 34), (10, 36), (14, -40, 'out'), (20, 6), (25, 0)]; A['ear?.rx'] = [(0, 40), (10, 40), (15, -20), (21, 0)]
    A['lid?.rx'] = [(0, 104), (13, 104), (17, -20, 'out'), (22, 0)]; A['pea?.ty'] = [(15, 0), (17, .05, 'out'), (20, 0, 'in'), (22, .012), (24, 0)]; gun(A, rx=[(0, -62), (11, -56), (15, 6, 'in'), (18, -4), (23, 0)], ty=[(9, 0), (12, .06, 'out'), (15, -.02, 'in'), (19, 0)], s=[(0, -.35), (15, -.35), (19, .22, 'out'), (24, 0)]); out['deploy'] = A.clip()

    # ---- attack 22, release on 10, back on guard by 18 (it fires about once per second)
    A = make(J, GRIP, 22); shot(A, 10, 1.45)
    A['chest.rx'] = [(0, 0), (7, -13), (8, -13), (10, 11, 'snap'), (12, -9, 'out'), (18, 1), (21, 0)]; A['hips.rx'] = [(0, 0), (7, -6), (10, 5, 'snap'), (12, -5), (18, 0)]; A['waist.sq'] = [(0, 0), (7, -.07), (10, .07, 'snap'), (13, -.03), (18, 0)]
    A['pod.rx'] = [(0, 0), (7, 13), (8, 13), (10, 1, 'snap'), (12, -15, 'out'), (18, 2), (21, 0)]; A['pod.tz'] = [(0, 0), (7, -.10), (8, -.10), (10, .12, 'snap'), (12, -.10, 'out'), (18, .01), (21, 0)]; A['pod.sz'] = [(0, 0), (7, -.05), (10, .07, 'snap'), (14, 0)]
    A['head.ry'] = [(0, 0), (6, -16), (13, -16), (20, 0)]; A['head.rx'] = [(0, 0), (7, 8), (10, -3, 'snap'), (12, 9), (18, 0)]; A['lid?.rx'] = [(0, 0), (6, 14), (9, 17), (10, -30, 'snap'), (13, -8), (19, 0)]
    for i in range(5): A[f'pea{i}.tz'] = [(0, 0), (7, -.030), (10, .036, 'snap'), (13, -.012), (18, 0)]
    A['pea4.tz'] = [(0, 0), (8, 0), (10, .20, 'in'), (11, .20), (12, 0, 'hold')]; A['pea4.s'] = [(0, 0), (7, .06), (10, -.15), (11, -.985, 'hold'), (13, -.985), (18, .10), (21, 0)]
    gun(A, tz=[(0, 0), (7, -.06), (8, -.07), (10, .02, 'snap'), (12, -.20, 'out'), (18, .01), (21, 0)], rx=[(0, 0), (7, -5), (8, -6), (10, 21, 'snap'), (12, 0, 'out'), (18, -2), (21, 0)], s=[(0, 0), (7, -.16), (8, -.18), (10, .34, 'snap'), (14, .06), (20, 0)], sw=[(0, 0), (8, .07), (10, -.05, 'snap'), (16, 0)])
    out['attack'] = A.clip([10])

    # ---- hit 9: worst on the first frame, upper body only
    A = make(J, GRIP, 9, .8)
    A['chest.rx'] = [(0, -6), (1, -19), (3, -9), (6, 4), (9, 0)]; A['chest.rz'] = [(0, 3), (1, 9), (5, -3), (9, 0)]; A['chest.sq'] = [(0, -.04), (1, -.11), (4, .04), (8, 0)]; A['head.rx'] = [(0, 6), (1, 20), (4, -8), (9, 0)]; A['head.rz'] = [(0, -4), (1, -13), (5, 4), (9, 0)]
    A['pod.rx'] = [(0, -5), (1, -15), (4, 7), (9, 0)]; A['lid?.rx'] = [(0, 60), (1, 104), (4, 80), (8, 0)]; A['lidR.rz'] = [(0, -8), (4, -8), (8, 0)]; A['lidL.rz'] = [(0, 8), (4, 8), (8, 0)]; A['pea?.ty'] = [(0, .01), (2, .045), (5, 0), (9, 0)]; gun(A, tz=[(0, -.02), (1, -.05), (5, .01), (9, 0)], rx=[(0, -3), (1, -7), (4, 3), (9, 0)]); out['hit'] = A.clip()

    # ---- cast 34, release on 16: crouches behind the pod, the peas roll up into one heavy pea, fires it flat through the whole row and is shoved back
    A = make(J, GRIP, 34); shot(A, 16, 1.7, .75); e = lambda *v: [(0, 0), *v, (33, 0)]
    A['hips.ty'] = e((5, .015), (12, -.060), (15, -.066), (16, -.030, 'snap'), (18, -.066), (24, -.040)); A['hips.sq'] = e((5, .04), (12, -.17), (15, -.19), (16, -.05, 'snap'), (18, -.16), (24, -.08)); A['waist.sq'] = e((12, -.10), (15, -.12), (16, .06, 'snap'), (19, -.06), (24, 0))
    A['hips.rx'] = e((5, -4), (12, 10), (15, 11), (16, 15, 'snap'), (18, -9, 'out'), (24, -4)); A['waist.rx'] = e((12, 10), (15, 11), (16, 12, 'snap'), (18, -6, 'out'), (24, 0)); A['chest.rx'] = e((5, -6), (12, 8), (15, 9), (16, 14, 'snap'), (18, -14, 'out'), (24, -6))
    A['pod.rx'] = e((5, 4), (12, -22), (15, -23), (16, -27, 'snap'), (18, 8, 'out'), (24, 4)); A['pod.tz'] = e((5, .02), (12, -.13), (15, -.15), (16, .15, 'snap'), (18, -.18, 'out'), (24, -.10)); A['pod.ty'] = e((12, -.03), (16, -.03), (18, .03), (24, 0)); A['pod.sz'] = e((12, -.07), (15, -.08), (16, .10, 'snap'), (20, 0))
    A['head.rx'] = e((12, -18), (15, -20), (16, -24, 'snap'), (18, 12, 'out'), (24, 0)); A['head.ry'] = e((8, -14), (15, -18), (24, -10)); A['lid?.rx'] = e((10, 20), (15, 24), (16, -24, 'snap'), (22, 0))
    for i in range(4): f = 4+2*i; A[f'pea{i}.s'] = [(f, 0), (f+2, .20), (f+5, -.10), (15, -.12), (17, .10), (28, 0)]; A[f'pea{i}.tz'] = [(f, 0), (f+3, .05), (15, .06), (17, -.03, 'snap'), (28, 0)]
    A['pea4.s'] = [(8, 0), (14, .34), (15, .36), (16, .10, 'snap'), (17, -.985, 'hold'), (22, -.985), (30, 0)]; A['pea4.tz'] = [(8, 0), (15, -.02), (16, .30, 'in'), (17, .30), (18, 0, 'hold')]; A['ear?.rx'] = e((12, -18), (16, 30, 'snap'), (24, 0)); A['cape?.rx'] = e((12, 14), (18, -30, 'out'), (26, 0)); A['base?.rx'] = e((12, 8), (18, -14, 'out'), (26, 0)); gun(A, tz=e((12, -.12), (15, -.14), (16, .04, 'snap'), (18, -.34, 'out'), (24, -.12)), rx=e((12, 20), (15, 22), (16, 21, 'snap'), (18, -10, 'out'), (24, -3)), s=e((12, -.24), (15, -.28), (16, .55, 'snap'), (21, .10)), sw=e((12, .10), (15, .13), (16, -.06, 'snap'), (21, 0))); out['cast'] = A.clip([16])

    # ---- ultimate (five stars only, so it is made for the giant gun): 26 rears the gun up and slams it down open; 30 loop, 12 shots; 30: one giant pea (leaves on frame 63), thrown back, wink
    a, b, n = 26, 56, 86; A = K.Anim(J, n, stance=STANCE, section=(a, b)); face.attach(A); f = A.f; on = ((f >= a) & (f <= b))*1.; ph = np.clip(f-a, 0, 30)/30; hits = [a+int(np.ceil(2.5*k)) for k in range(12)]
    A.ik(('arm1R', 'arm2R', 'handR'), 'gun', GRIP['R'], (-.7, -1, .1), True); A.ik(('arm1L', 'arm2L', 'handL'), 'gun', GRIP['L'], (1, -.5, -.3), True)
    for p, hz, d in SOFT: A.spring(p, hz*1.2, d+.08, .8)
    since = np.array([min([x-h for h in [h0-30 for h0 in hits]+hits if h <= x]) if a <= x <= b else 9 for x in f]); since[f == b] = since[f == a]; kick = np.where(on > 0, np.array([1., .45, .1, 0])[np.clip(since, 0, 3).astype(int)], 0); fl = lambda c, d: on*np.sin(2*np.pi*(c*ph-d))
    gun(A, rx=[(0, 0), (4, 5), (11, -26, 'out'), (12, -26), (15, 24, 'in'), (18, 16), (a, 19), (b, 19), (61, 24), (63, 21, 'snap'), (66, -16, 'out'), (72, -4), (78, 2), (n, 0)], ty=[(4, 0), (11, .10, 'out'), (15, -.03, 'in'), (18, 0), (62, 0), (65, .07, 'out'), (70, 0, 'in')], tz=[(0, 0), (11, -.10), (15, .04, 'in'), (a, 0), (b, 0), (61, -.10), (63, .05, 'snap'), (66, -.36, 'out'), (76, 0)], s=[(0, 0), (10, -.36), (14, -.36), (16, .42, 'snap'), (a, .20), (b, .20), (61, -.25), (63, .75, 'snap'), (70, .10), (80, 0)], sw=[(56, 0), (61, .16), (63, -.08, 'snap'), (69, 0)])
    pump = .055*on*np.maximum(0, np.sin(2*np.pi*3*ph)); A['gun.sx'] = pump; A['gun.sy'] = pump; A['gun.tz'] = -.060*kick; A['gun.rx'] = -2.6*kick+1.2*fl(2, 0); A['gunM.s'] = .20*kick
    A['root.sq'] = [(0, 0), (6, -.05), (11, .07, 'out'), (15, -.09, 'in'), (19, 0), (n, 0)]; A['hips.ty'] = [(0, 0), (4, -.03), (11, .05, 'out'), (15, -.05, 'in'), (a, -.03), (b, -.03), (61, -.06), (66, .05, 'out'), (74, 0), (n, 0)]; A['hips.rx'] = [(0, 0), (4, 5), (11, -14, 'out'), (15, 11, 'in'), (a, 7), (b, 7), (61, 12), (66, -17, 'out'), (74, 0)]; A['chest.rx'] = [(0, 0), (4, 6), (11, -14, 'out'), (15, 10, 'in'), (a, 5), (b, 5), (61, 10), (66, -18, 'out'), (73, -4), (79, 3), (n, 0)]
    A['head.rx'] = [(0, 0), (11, -8), (15, 10, 'in'), (a, -8), (b, -8), (61, 5), (66, -14, 'out'), (71, 9), (78, 0)]; A['head.rz'] = [(72, 0), (79, 11, 'back'), (83, 11), (n, 0)]; A['head.ry'] = [(0, 0), (12, -10), (b, -10), (72, 0), (79, -14), (83, -14), (n, 0)]; A['lid?.rx'] = [(0, 0), (11, -14), (14, 30, 'in'), (19, -18), (a, -22), (b, -22), (61, 24), (63, -32, 'snap'), (72, -6), (n, 0)]; A['lidR.rx'] = [(77, 0), (79, 104, 'out'), (82, 104), (n, 0)]; A['eye?.s'] = [(14, 0), (19, .10), (b, .10), (63, .14, 'snap'), (72, 0)]
    A['chest.rx'] = -3.5*kick; A['hips.rx'] = -2.0*kick; A['head.rx'] = 5*kick; A['head.rz'] = 6*fl(2, 0); A['head.ty'] = .016*on*np.abs(np.sin(2*np.pi*3*ph)); A['chest.ry'] = 2.5*fl(2, .13); A['hips.rz'] = 2.2*fl(1, 0); A['waist.sq'] = .035*fl(3, 0)
    blow = K.curve([(20, 0), (a, 1), (b, 1), (64, 1.3, 'out'), (72, 0)], f); A['hood1.rx'] = 14*blow+12*fl(6, 0); A['hood2.rx'] = -24*blow+22*fl(6, .2); A['earR.rx'] = -20*blow+8*fl(5, 0); A['earL.rx'] = -20*blow+8*fl(5, .3); A['earR.ry'] = -30*blow; A['earL.ry'] = 30*blow
    for i in range(5): A[f'cape{i}.rx'] = -30*blow+9*fl(5, .17*i); A[f'crown{i}.rx'] = 8*blow+7*fl(5, .15*i)
    for i in range(4): A[f'base{i}_2.rx'] = -10*blow+6*fl(6, .25*i)
    out['ultimate'] = A.clip(hits)

    # ---- death 38: the pod wins. It tips over backwards, drags the archer down on its back, peas spill out and roll away
    A = make(J, GRIP, 38, 1.2)
    A['handR.w'] = [(0, 1), (3, 1), (6, 0)]; A['handL.w'] = [(0, 1), (3, 1), (5, 0)]; A['lid?.rx'] = [(0, 0), (2, -34, 'out'), (8, -34), (12, 20), (16, 104), (38, 104)]; A['eye?.s'] = [(0, 0), (2, .20, 'back'), (8, .20), (13, 0)]; A['lidR.rz'] = [(0, 0), (2, 24), (38, 20)]; A['lidL.rz'] = [(0, 0), (2, -24), (38, -20)]; 
    A['chest.rx'] = [(0, 0), (2, 8, 'out'), (4, 2), (11, -42, 'in'), (14, -34, 'out'), (17, -46, 'in'), (38, -47)]; A['waist.rx'] = [(0, 0), (2, 7, 'out'), (11, -38, 'in'), (14, -31, 'out'), (17, -41, 'in'), (38, -42)]; A['hips.rx'] = [(0, 0), (3, 5), (12, -24, 'in'), (18, -27)]; A['hips.rz'] = [(4, 0), (14, -7), (22, -9)]
    A['head.rx'] = [(0, 0), (2, -8, 'out'), (6, 0), (12, 24, 'in'), (15, -12, 'out'), (19, 4), (26, -2)]; A['head.rz'] = [(4, 0), (13, -8), (19, 14), (30, 17)]; A['head.ry'] = [(4, 0), (14, -10), (38, -14)]; A['arm1?.rx'] = [(5, 0), (12, -10), (18, -62, 'in'), (21, -54), (24, -58)]; A['arm1R.rz'] = [(5, 0), (13, 20), (18, 58, 'in')]; A['arm1L.rz'] = [(5, 0), (13, -20), (18, -50, 'in')]; A['arm2?.rx'] = [(5, 0), (16, -20), (20, -12)]
    P0 = POS['pod']; A.place('pod', [(2, P0+[0, .03, .04]), (5, P0+[.02, .06, -.10], 'out'), (12, (.30, .16, -.52), 'in'), (15, (.33, .24, -.50), 'out'), (18, (.35, .10, -.46), 'in'), (30, (.35, .10, -.46)), (38, (.35, -.24, -.46), 'in')], [(0, 0), (3, 1), (38, 1)],
            rx=[(0, 0), (2, 14, 'out'), (5, -14), (12, -72, 'in'), (15, -46, 'out'), (18, -3, 'in'), (20, -9), (22, -4), (38, -4)], ry=[(0, 0), (5, 0), (18, 38), (38, 40)], rz=[(0, 0), (5, 0), (18, 62), (24, 52), (38, 54)]); A['podF1.rx'] = [(11, 0), (13, 14, 'out'), (18, -12), (22, 0)]; A['podB1.rx'] = [(11, 0), (13, -16, 'out'), (18, 6), (22, 0)]
    for i, (x, z, r) in enumerate(((.50, -.22, .9), (.30, .10, 1.0), (.60, .12, 1.1), (.12, .34, 1.2), (.46, .46, 1.35))):
        s = 13+(4-i); y = [.07, .078, .082, .078, .067][i]; A.place(f'pea{i}', [(s, (.33, .22, -.36)), (s+3, ((.33+x)/2, .36, (z-.36)/2), 'out'), (s+7, (x*.85+.04, y, z*.9), 'in'), (s+9, (x*.95, y+.05, z*.96), 'out'), (s+11, (x, y, z), 'in'), (38, (x*1.05, y, z*1.05), 'out')], [(s, 0), (s+3, 1), (38, 1)]); A[f'pea{i}.rx'] = [(s, 0), (s+12, 320*r, 'lin'), (38, 420*r, 'out')]; A[f'pea{i}.s'] = [(30, 0), (37, -.98, 'in'), (38, -.98)]
    A['base?.rx'] = [(6, 0), (16, 16), (28, 22)]; A['root.ty'] = [(29, 0), (38, -.42, 'in')]; A['root.sq'] = [(10, 0), (13, -.07), (17, 0), (29, -.04), (38, -.25)]; A['cape?.rx'] = [(12, 0), (24, 14)]; gun(A, rx=[(0, 0), (2, -6), (10, 5, 'in'), (14, 3)], rz=[(6, 0), (14, 22, 'in'), (17, 17), (20, 21), (38, 22)], ty=[(6, 0), (14, -.08, 'in'), (28, -.08), (38, -.45, 'in')], s=[(0, 0), (6, -.10), (16, -.40), (38, -.42)]); A['crown?.rx'] = [(8, 0), (22, 26)]; out['death'] = A.clip()

    # ---- victory 60: turns to the camera and presses the pod up like a trophy, twice, peas dancing
    A = make(J, GRIP, 60, loop=True); beat = lambda k, *v: [(30*k+x, *y) for x, *y in v]
    A.add('root.ry', -26); A.add('head.ry', 6)
    for k in (0, 1):
        A['root.sq'] = beat(k, (0, 0), (5, -.09), (10, .09, 'out'), (16, .02), (21, -.06, 'in'), (25, .02), (30, 0)); A['root.ty'] = beat(k, (5, 0), (12, .11, 'out'), (20, 0, 'in')); A['pod.ty'] = beat(k, (0, 0), (5, -.03), (11, .21, 'back'), (18, .20), (24, -.012, 'in'), (30, 0)); A['pod.rx'] = beat(k, (0, 0), (5, 5), (11, -14), (18, -10), (24, 4), (30, 0)); A['pod.rz'] = beat(k, (0, 0), (11, -12 if k else 12), (18, -12 if k else 12), (25, 0), (30, 0)); A['pod.tx'] = beat(k, (0, 0), (11, -.06), (18, -.06), (25, 0), (30, 0))
        A['chest.rx'] = beat(k, (0, 0), (5, 9), (11, -11), (18, -8), (24, 6), (30, 0)); A['head.rx'] = beat(k, (0, 0), (5, 8), (11, -14), (18, -10), (24, 8), (30, 0)); A['head.rz'] = beat(k, (0, 0), (12, 9 if k else -9), (19, 9 if k else -9), (28, 0), (30, 0))
        for i in range(5): f0 = 9+i*1.5; A[f'pea{i}.ty'] = beat(k, (f0, 0), (f0+3, .085, 'out'), (f0+7, 0, 'in'), (f0+9, .015), (f0+10.5, 0))
        A['lid?.rx'] = beat(k, (0, 0), (5, 22), (9, -20), (12, -26), (18, -26), (23, 0), (30, 0)); A['ear?.rx'] = beat(k, (0, 0), (6, 12), (12, -22), (20, 14), (28, 0), (30, 0))
    bt = lambda *v: [(30*k+x, *y) for k in (0, 1) for x, *y in v]; gun(A, rx=bt((0, 0), (5, 4), (11, -16, 'back'), (18, -13), (24, 3), (30, 0)), s=bt((0, 0), (5, -.10), (11, .30, 'out'), (20, .10), (30, 0)))
    out['victory'] = A.clip()
    return out
