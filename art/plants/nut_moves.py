"""All clips of nut. The mesh rests with both shells CLOSED around the ball joint; OPEN is the guard stance on top of that.
door(): 1 = guard stance, 0 = shut.  wide(): 1 = doors flung out to both sides, blocks three rows.  tip(): > 0 the tops of the doors fall forward."""
import numpy as np
from artkit import rig as K, face

OPEN = {'shellR.ry': 84, 'shellR.tx': .017, 'shellR.ty': -.035, 'shellR.tz': .55, 'shellL.ry': -72, 'shellL.tx': .13, 'shellL.ty': .005, 'shellL.tz': .474}
BODY_OPEN = {'ball.tz': -.13, 'hips.rx': 6, 'hips.ty': -.05}
SHUT = {'hips.ty': -.09, 'body.s': -.05, 'legR.s': -.72, 'legL.s': -.72, 'legR.ty': .12, 'legL.ty': .12, 'beard*.rx': 38}      # what the body does inside the shut nut
WIDE = {'shellR.tx': -.24, 'shellR.tz': .12, 'shellR.ry': -10, 'shellL.tx': .17, 'shellL.tz': .16, 'shellL.ry': 2}
LIDS = {'lidR.rx': -36, 'lidL.rx': -36, 'lidR.rz': -6, 'lidL.rz': 6}
SOFT = [('lamp', 2.0, .10), ('beard*', 3.2, .28), ('stache?', 3.8, .28), ('stalk', 4.0, .25), ('plume?', 3.2, .22), ('plume?_2', 2.8, .22)]


def make(J, GRIP, n, soft=1.0, **kw):
    A = K.Anim(J, n, stance=LIDS, **kw); face.attach(A, shut=12)
    for s, k in (('R', -1), ('L', 1)): A.ik((f'arm1{s}', f'arm2{s}', f'hand{s}'), f'shell{s}', GRIP[s], (k, -.8, -.6), False)
    for p, hz, d in SOFT: A.spring(p, hz, d, soft)
    A.spring('back2?', 6.0, .45, .5*soft, limit=18)
    return A


def door(A, keys, R=None, L=None):
    o = {'R': K.curve(R or keys, A.f), 'L': K.curve(L or keys, A.f)}; both = np.minimum(o['R'], o['L'])
    for k, v in OPEN.items(): A[k] = v*o[k[5]]
    for k, v in BODY_OPEN.items(): A[k] = v*np.clip(both, 0, 1)
    for k, v in SHUT.items(): A[k] = v*np.clip(1-both, 0, 1)


def wide(A, keys):
    w = K.curve(keys, A.f)
    for k, v in WIDE.items(): A[k] = v*w


def tip(A, keys, sides='RL'):
    w = K.curve(keys, A.f)
    for s in sides: A[f'shell{s}.rz'] = w*(1 if s == 'R' else -1)


def stow(A, keys, gate=None):
    """star parts vanish inside the shut ball: 1 = gone, 0 = out. The gate goes into the ground by itself"""
    w = K.curve(keys, A.f)
    for j, v in (('back1?', -.985), ('crest', -.35), ('armor', -.60)): A[j+'.s'] = v*w
    A['gate.s'] = -.985*K.curve(gate or keys, A.f)


def blink(A, *at):
    for f in at: A['lid?.rx'] = [(f-2, 0), (f, 88, 'out'), (f+2, 88), (f+7, 0)]


def clips(J, GRIP):
    out = {}; POS = {j.name: np.array(j.pos) for j in J}

    # ---- idle 72: slow heavy breath; the near door sags on the exhale, then it heaves the door back up
    A = make(J, GRIP, 72, loop=True); door(A, [(0, 1)])
    A.wave('body.sq', .034); A.wave('hips.sq', .018, phase=.05); A.wave('head.rx', 2.6, phase=-.12); A.wave('hips.rz', 2.0, phase=.2); A.wave('head.rz', 1.8, phase=.05); A.wave('shellL.ty', .012, phase=-.1)
    tip(A, [(8, 0), (32, 8), (44, 10), (50, -7, 'out'), (57, 2), (64, 0)], 'R'); A['shellR.ty'] = [(8, 0), (34, -.030), (44, -.030), (50, .055, 'out'), (55, -.014, 'in'), (59, 0)]; A['shellR.ry'] = [(8, 0), (34, 8), (44, 9), (50, -4, 'out'), (58, 0)]
    A['hips.ty'] = [(8, 0), (34, -.022), (45, -.034), (50, .032, 'out'), (55, -.012), (62, 0)]; A['head.ry'] = [(10, 0), (18, 12), (32, 12), (42, 0)]; A['stache?.ry'] = [(44, 0), (49, 9), (53, -7), (58, 0)]; blink(A, 26, 47); A.wave('back1R.rx', 3, phase=.1); A.wave('back1L.rx', 3, phase=.35); A.wave('back2?.rx', 4, phase=.2); A.wave('lamp.rz', 7); A.wave('lamp.rx', 4, 2, phase=.2); out['idle'] = A.clip()

    # ---- deploy 28: a shut walnut is spat out of the soil, thuds down, doors burst open
    A = make(J, GRIP, 28, .8); door(A, [(0, 0), (17, 0), (21, 1.10, 'out'), (25, 1)]); wide(A, [(17, 0), (20, .7, 'out'), (27, 0)])
    A['root.ty'] = [(0, -1.12), (6, -.98), (11, .34, 'out'), (12, .34), (15, 0, 'in'), (28, 0)]; A['ball.sq'] = [(6, 0), (9, .12), (13, .05), (15, -.10, 'in'), (18, .04), (21, 0)]; A['ball.rx'] = [(0, -220), (6, -200), (15, 0, 'out')]; A['ball.ty'] = [(14, 0), (15, -.02), (18, -.02), (21, 0)]
    A['hips.ty'] = [(17, 0), (20, .06, 'out'), (24, -.02), (28, 0)]; A['head.rx'] = [(16, 0), (20, -14, 'out'), (24, 4), (28, 0)]; A['lid?.rx'] = [(0, 88), (17, 88), (21, -16, 'out'), (27, 0)]; stow(A, [(0, 1), (17, 1), (21, -.10, 'out'), (25, 0)], [(0, 1), (12, 1), (18, -.08, 'out'), (23, 0)]); out['deploy'] = A.clip()

    # ---- attack 27, contact on 10 (the rear-up holds one frame longer, so the engine plays it at 0.83x to 1.25x instead of 0.75x): rears up and flings both doors wide (the face is bare for a moment), then hops forward and rams with both doors shut side by side
    A = make(J, GRIP, 27); door(A, [(0, 1)]); wide(A, [(0, 0), (5, 1.05, 'out'), (8, 1.12), (10, -.12, 'snap'), (15, -.08), (24, 0)])
    A['ball.tz'] = [(0, 0), (5, -.13, 'out'), (8, -.15), (10, .34, 'snap'), (14, .31), (19, .20), (26, 0)]; A['ball.ty'] = [(5, 0), (8, .015), (9, .09), (10, .02, 'in'), (11, 0)]; A['ball.rx'] = [(0, 0), (5, -13, 'out'), (8, -15), (10, 13, 'snap'), (12, 7), (16, 8), (25, 0)]; A['ball.sq'] = [(0, 0), (5, .07), (8, .08), (10, -.10, 'snap'), (13, .03), (18, 0)]
    A['hips.ty'] = [(0, 0), (7, .05), (10, -.02, 'snap'), (14, -.02), (23, 0)]; A['hips.rx'] = [(0, 0), (7, -8), (10, 9, 'snap'), (14, 6), (23, 0)]; A['shellR.tz'] = [(0, 0), (7, -.16), (8, -.17), (10, .20, 'snap'), (11, .14), (14, .17), (23, 0)]; A['shellL.tz'] = [(0, 0), (7, -.14), (8, -.15), (10, .22, 'snap'), (11, .16), (14, .18), (23, 0)]
    tip(A, [(0, 0), (7, -16), (8, -17), (10, 13, 'snap'), (12, 3), (15, 6), (24, 0)]); A['head.rx'] = [(0, 0), (7, -8), (10, 10, 'snap'), (12, -6), (17, 0)]; A['lid?.rx'] = [(0, 0), (4, -14), (8, -16), (10, 70, 'snap'), (12, 40), (17, 0)]; A['brow?.rx'] = [(0, 0), (7, -16), (10, 12, 'snap'), (17, 0)]
    A['beard*.rx'] = [(0, 0), (7, -22), (10, 30, 'snap'), (15, -8), (23, 0)]; A['leg?.rx'] = [(4, 0), (8, 14), (9, -20), (10, -8, 'in'), (19, 0)]; A['back1?.rx'] = [(0, 0), (5, -24, 'out'), (8, -28), (10, 12, 'snap'), (14, 8), (23, 0)]; A['back2?.rx'] = [(0, 0), (7, -14), (10, 16, 'snap'), (15, 4), (23, 0)]; A['head.ry'] = [(0, 0), (5, -14), (15, -18), (25, 0)]; out['attack'] = A.clip([10])

    # ---- hit 10: ducks and yanks the doors shut
    A = make(J, GRIP, 10, .8); door(A, [(0, .55), (1, .10), (3, .08), (5, .35), (9, 1, 'back')])
    A['ball.sq'] = [(0, -.03), (1, -.09), (4, .04), (8, 0)]; A['ball.tz'] = [(0, -.02), (1, -.06), (5, .01), (9, 0)]; A['ball.rx'] = [(0, -3), (1, -8), (5, 3), (9, 0)]; A['lid?.rx'] = [(0, 50), (1, 88), (4, 80), (8, 0)]; out['hit'] = A.clip()

    # ---- cast 36, release on 16: coils up shut, then throws both doors wide open to the left and right and roars
    A = make(J, GRIP, 36); door(A, [(0, 1), (9, .10), (14, .06), (16, 1.10, 'snap'), (20, 1.05), (36, 1)]); wide(A, [(0, 0), (14, 0), (16, 1.25, 'snap'), (18, 1.05), (25, 1.08), (34, 0)])
    A['ball.sq'] = [(0, 0), (9, -.05), (14, -.13), (16, .10, 'snap'), (19, -.03), (24, 0)]; A['ball.tz'] = [(0, 0), (14, -.08), (16, .24, 'snap'), (24, .20), (34, 0)]; A['ball.rx'] = [(0, 0), (14, -9), (16, 5, 'snap'), (24, 2), (34, 0)]; A['shellR.tz'] = [(14, 0), (16, .10, 'snap'), (25, .06), (34, 0)]; A['shellL.tz'] = [(14, 0), (16, .10, 'snap'), (25, .06), (34, 0)]
    A['ball.rz'] = [(9, 0), (10.5, 2.5), (12, -2.5), (13.5, 2.5), (15, 0)]; tip(A, [(14, 0), (16, -12, 'snap'), (18, 3), (25, -2), (34, 0)]); A['hips.ty'] = [(14, 0), (16, .08, 'snap'), (24, .06), (34, 0)]; A['hips.rx'] = [(14, 0), (16, -14, 'snap'), (25, -11), (34, 0)]; A['body.sq'] = [(14, 0), (16, .11, 'snap'), (19, .02), (25, .05), (33, 0)]
    A['head.rx'] = [(14, 0), (17, -18, 'out'), (25, -15), (34, 0)]; A['head.rz'] = [(17, 0), (19, 5), (21, -5), (23, 5), (25, -3), (28, 0)]; A['lid?.rx'] = [(0, 0), (9, 40), (15, 60), (17, -22, 'out'), (27, -14), (34, 0)]; A['beard*.rx'] = [(15, 0), (18, -44, 'out'), (21, -26), (24, -40), (34, 0)]; A['stache?.rx'] = [(15, 0), (18, -26, 'out'), (25, -18), (33, 0)]; A['back1?.rx'] = [(0, 0), (12, 26), (14, 28), (16, -30, 'snap'), (25, -22), (34, 0)]; A['back1R.rz'] = [(14, 0), (16, 20, 'snap'), (25, 16), (34, 0)]; A['back1L.rz'] = [(14, 0), (16, -20, 'snap'), (25, -16), (34, 0)]; out['cast'] = A.clip([16])

    # ---- ultimate: 26 shut, swell, start rolling; 30 frames = one full turn (4 m of ground per turn at this size); 28 brake, shake, burst open
    a, b, n = 26, 56, 86; A = make(J, GRIP, n, section=(a, b), soft=.9); f = A.f
    door(A, [(0, 1), (4, 1.12), (9, 0, 'in'), (72, 0), (75, 1.15, 'snap'), (81, 1)]); wide(A, [(72, 0), (75, 1.2, 'snap'), (78, 1), (85, 0)]); A['ball.s'] = [(9, 0), (12, -.05), (18, .42, 'back'), (b, .42), (69, .42), (75, 0, 'out')]
    turn = np.interp(f, [0, 12, 18], [0, 0, -26]); k = (f > 12) & (f <= 18); turn[k] = -26*K.smooth(12, 18, f[k]); k = (f > 18) & (f < a); u = (f[k]-18)/(a-18); turn[k] = -26*(2*u**3-3*u*u+1)+(u**3-u*u)*(a-18)*12; k = (f >= a) & (f <= b); turn[k] = (f[k]-a)*12; k = (f > b) & (f < 66); u = (f[k]-b)/(66-b); turn[k] = 360+(3*u*u-2*u**3)*360+(u**3-2*u*u+u)*12*(66-b)-360*0; turn[f >= 66] = 720; A['ball.rx'] = turn
    R0 = POS['ball'][1]; A['ball.ty'] = [(0, 0), (9, -.02), (12, -.045), (18, R0*.42-.01), (b, R0*.42-.01), (69, R0*.42-.01), (75, 0, 'in')]
    on = (f >= a) & (f <= b); A['ball.ty'] = np.where(on, .055*np.abs(np.sin((f-a)/30*2*np.pi)), 0); A['root.sq'] = np.where(on, -.045*np.cos((f-a)/30*4*np.pi), np.interp(f, [0, 20, a, b, 60, n], [0, 0, -.045, -.045, 0, 0])); A['root.rx'] = [(56, 0), (62, 9, 'out'), (67, -5), (70, 0)]; A['root.ry'] = [(65, 0), (67, 20), (69, -20), (71, 18), (73, -8), (75, 0)]
    A['hips.ty'] = [(72, 0), (75, .09, 'out'), (81, 0)]; A['head.rz'] = [(74, 0), (77, 14), (80, -11), (83, 6), (n, 0)]; A['head.rx'] = [(72, 0), (75, -16, 'out'), (83, 0)]; A['lid?.rx'] = [(0, 0), (5, 26), (9, 88), (72, 88), (76, -18, 'out'), (n, 0)]; A['hips.rx'] = [(0, 0), (4, -10, 'out'), (9, 0)]; A['beard*.rx'] = [(72, 0), (76, -40, 'out'), (84, 0)]
    stow(A, [(2, 0), (8, 1, 'in'), (73, 1), (77, -.10, 'out'), (81, 0)], [(0, 0), (9, 1, 'in'), (74, 1), (80, -.06, 'out'), (84, 0)]); out['ultimate'] = A.clip([33, 48])

    # ---- death 40: the gate falls. Doors tip over and rock like bowls, the kernel stands there bare, looks left and right, keels over
    A = make(J, GRIP, 40, 1.1); door(A, [(0, 1)]); A['handR.w'] = [(0, 1), (3, 1), (5, 0)]; A['handL.w'] = [(0, 1), (3, 1), (5, 0)]
    A['ball.sq'] = [(0, 0), (2, -.09, 'out'), (6, .02), (9, 0)]; tip(A, [(0, 0), (2, -12, 'out'), (4, -4), (11, 88, 'in'), (14, 70, 'out'), (18, 93, 'in'), (21, 84), (25, 90), (40, 89)], 'R'); A['shellR.ty'] = [(0, 0), (2, .06, 'out'), (11, -.12, 'in'), (14, -.07), (18, -.13), (40, -.13)]; A['shellR.tz'] = [(2, 0), (11, .10), (40, .12)]; A['shellR.tx'] = [(3, 0), (11, -.06), (40, -.06)]; A['shellR.ry'] = [(4, 0), (12, -14), (24, -20)]
    tip(A, [(0, 0), (2, -6), (6, 0), (14, 84, 'in'), (17, 66, 'out'), (21, 92, 'in'), (24, 82), (28, 88), (40, 87)], 'L'); A['shellL.ty'] = [(4, 0), (14, -.16, 'in'), (17, -.10), (21, -.17), (40, -.17)]; A['shellL.tx'] = [(4, 0), (14, .16), (40, .18)]; A['shellL.ry'] = [(4, 0), (14, 30), (40, 34)]
    A['lid?.rx'] = [(0, 0), (2, 88, 'out'), (8, 88), (11, -22, 'out'), (20, -16), (23, 88), (40, 88)]; A['lidR.rz'] = [(8, 0), (12, 18), (40, 18)]; A['lidL.rz'] = [(8, 0), (12, -18), (40, -18)]; A['head.ry'] = [(10, 0), (13, 26, 'out'), (15, 26), (18, -14), (20, -14), (23, 0)]; A['head.rx'] = [(8, 0), (12, 14), (20, 10), (24, 0)]
    A['hips.rx'] = [(0, 0), (2, -9, 'out'), (9, 0), (20, 6), (22, 8), (28, -80, 'in'), (30, -72, 'out'), (32, -80, 'in'), (40, -80)]; A['hips.ty'] = [(20, 0), (28, -.10, 'in'), (40, -.10)]; A['hips.tz'] = [(20, 0), (28, -.10, 'in'), (40, -.10)]; A['body.sq'] = [(26, 0), (28, .06), (30, -.03), (33, 0)]; A['leg?.rx'] = [(23, 0), (28, -62), (31, -48), (34, -58), (40, -58)]
    A['arm1R.rz'] = [(4, 0), (10, 22), (18, 26), (28, -40)]; A['arm1L.rz'] = [(4, 0), (10, -22), (18, -26), (28, 40)]; A['stalk.rx'] = [(8, 0), (18, 26), (28, 34)]; A['plume?.rx'] = [(6, 0), (18, 34)]; A['root.ty'] = [(32, 0), (40, -.62, 'in')]; A['back1?.rx'] = [(0, 0), (3, -14, 'out'), (12, 30, 'in'), (22, 20), (30, 52, 'in')]; A['gate.sy'] = [(8, 0), (12, .04), (24, -.62, 'in'), (40, -.80)]; A['gate.rx'] = [(8, 0), (24, -14, 'in')]; A['lamp.s'] = [(10, 0), (12, .25, 'out'), (16, -.7, 'in'), (40, -.9)]; out['death'] = A.clip()

    # ---- victory 60: turns to the camera and claps the doors together like cymbals
    A = make(J, GRIP, 60, loop=True); A.add('root.ry', -24); beat = lambda *v: [(30*k+x, *y) for k in (0, 1) for x, *y in v]; door(A, beat((0, 1), (7, 1.1, 'out'), (12, .06, 'in'), (14, .10), (20, 1.0, 'out'), (30, 1))); wide(A, beat((0, 0), (7, .9, 'out'), (12, 0, 'in'), (14, 0), (20, 1.1, 'out'), (30, 0)))
    A['root.ty'] = beat((0, 0), (5, 0), (10, .13, 'out'), (14, 0, 'in'), (30, 0)); A['root.sq'] = beat((0, 0), (4, -.06), (9, .06), (14, -.08, 'in'), (18, .03), (23, 0), (30, 0)); A['hips.ty'] = beat((0, 0), (5, .02), (15, 0), (20, .06, 'out'), (30, 0)); A['head.rx'] = beat((0, 0), (6, -10), (13, 6), (20, -16, 'out'), (30, 0)); A['hips.rz'] = [(0, 0), (20, 8), (30, 0), (50, -8), (60, 0)]; A['lid?.rx'] = beat((0, 0), (10, 40), (13, 88), (16, 88), (20, 56), (26, 56), (30, 0)); A['beard*.rx'] = beat((14, 0), (19, -30, 'out'), (28, 0)); A['back1?.rx'] = beat((0, 0), (7, -26, 'out'), (12, 30, 'in'), (14, 26), (20, -18, 'out'), (30, 0)); A['lamp.rz'] = [(0, 0), (15, 16), (30, 0), (45, -16), (60, 0)]; out['victory'] = A.clip()
    return out
