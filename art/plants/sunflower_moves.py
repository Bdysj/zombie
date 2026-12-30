"""All clips of classic-sunflower. dish.rx > 0 bows the mirror, dish.rz turns it like a focus ring; petal*.rx: 0 open, -90 a tube, -125 a closed bud, > 0 bent back."""
import numpy as np
from artkit import rig as K, face

STANCE = {'lidR.rx': -53, 'lidL.rx': -53, 'lidR.rz': 5, 'lidL.rz': -5}                       # outer corners low: a kind, unhurried look
SOFT = [('stalk', 3.4, .30), ('skirt?', 3.0, .28), ('frill?', 3.6, .28), ('petal*,inner*', 5.0, .30), ('fringe?', 4.0, .26), ('cape?', 2.2, .30), ('lens', 2.6, .26), ('pal?', 2.6, .24), ('bigstem', 2.2, .34), ('bigsun', 2.8, .30)]


def make(J, P, n, soft=1.0, rest=True, **kw):
    A = K.Anim(J, n, stance=STANCE, **kw); A.P = P; face.attach(A)
    if rest: hold(A, 'R'); hold(A, 'L')
    for p, hz, d in SOFT: A.spring(p, hz, d, soft, limit=40)
    return A


POLE = {'R': (-1, -.6, -.4), 'L': (1, -.7, -.1)}
def hold(A, s, w=None): A.ik((f'arm1{s}', f'arm2{s}', f'hand{s}'), 'chest', A.P['rest'][s], POLE[s], True, w)
def rim(A, s, w): A.ik((f'arm1{s}', f'arm2{s}', f'hand{s}'), 'dish', A.P['rim'+s], (-1, .1, .4) if s == 'R' else (1, .2, .4), False, w)
def reach(A, s, d, w): A.ik((f'arm1{s}', f'arm2{s}', f'hand{s}'), 'chest', A.P['rest'][s]+np.array(d, float), POLE[s], True, w)


def blink(A, *at, n=2):
    for f in at: A['lid?.rx'] = [(f-3, 0), (f, 100, 'out'), (f+n, 100), (f+n+6, 0)]


def ring(A, fn):
    """fn(turns 0..1 around the ring) -> keys or array for petal rx"""
    for i in range(12):
        for nm, u, k in ((f'petal{i:02d}', i/12, 1.0), (f'inner{i:02d}', (i+.5)/12, 1.12)):
            v = fn(u); v = v if isinstance(v, np.ndarray) else K.curve(v, A.f); A[nm+'.rx'] = v*np.where(v < 0, k, 1); A[nm+'.sz'] = .30*np.clip(-v/120, 0, 1)          # shut petals stretch so the bud really closes


def clips(J, P):
    out = {}; POS = {j.name: np.array(j.pos) for j in J}; w2 = 2*np.pi

    # ---- idle 64: sways like seaweed, a slow wave runs around the petals, then she rubs a smudge off the rim
    A = make(J, P, 64, loop=True)
    A.wave('hips.rz', 2.6); A.wave('waist.rz', -2.0, phase=-.08); A.wave('chest.sq', .024, 2); A.wave('chest.rx', 1.6, phase=.2); A.wave('head.rz', -3.0, phase=-.14); A.wave('head.rx', 1.8, 2, phase=-.1); A.wave('stalk.rz', 3.0, phase=-.18); A.wave('dish.rx', 2.6, phase=-.05); A.wave('dish.ry', 5, phase=.25); A.wave('lamp.s', .04, 2)
    ring(A, lambda u: 5*np.sin(w2*(A.f/64*2-u))-2*np.sin(w2*A.f/64)); rim(A, 'R', [(28, 0), (35, 1), (50, 1), (57, 0)]); on = K.curve([(35, 0), (37, 1), (48, 1), (50, 0)], A.f); A['dish.rz'] = 7*on*np.sin(w2*(A.f-36)/5.0); A['head.rx'] = [(28, 0), (36, -13), (50, -13), (57, 0)]; A['head.ry'] = [(28, 0), (36, 8), (50, 8), (57, 0)]; blink(A, 16, 54)
    for i in range(2): A.wave(f'pal{i}.rz', 7, 1, phase=.2+.4*i); A.wave(f'pal{i}.rx', 4, 2, phase=.3*i)
    A.wave('lens.rx', 3, 1, phase=.4); A.wave('lens.rz', 2.5, 1, phase=.1); A.wave('bigsun.rz', 5, 1, phase=.3); A.wave('bigsun.s', .025, 2); A.wave('bigstem.rz', 1.6, 1, phase=-.2); out['idle'] = A.clip()

    # ---- deploy 28: rises as a tall closed bud, bows under its weight, then the petals snap open and the lamp flashes
    A = make(J, P, 28, .7)
    A['root.ty'] = [(0, -1.42), (6, -1.24), (11, .10, 'out'), (14, 0, 'in'), (28, 0)]; A['root.sq'] = [(0, 0), (7, .12), (11, .12), (14, -.10, 'in'), (18, .05), (22, 0)]; ring(A, lambda u: [(0, -122), (15+2*u, -118), (19+2*u, 26, 'out'), (22+2*u, -6), (26, 0)])
    A['dish.rx'] = [(0, -22), (11, -22), (14, 34, 'in'), (16, 36), (20, -14, 'out'), (24, 3), (28, 0)]; A['dish.rz'] = [(0, -150), (15, -120), (21, 8, 'out'), (25, 0)]; A['chest.rx'] = [(0, 0), (11, -6), (14, 16, 'in'), (20, -9, 'out'), (26, 0)]; A['head.rx'] = [(0, 0), (14, 14), (20, -10, 'out'), (26, 0)]; A['lid?.rx'] = [(0, 100), (17, 100), (21, -14, 'out'), (27, 0)]
    A['lamp.s'] = [(0, -.6), (16, -.6), (20, .45, 'out'), (26, 0)]; A['skirt?.rx'] = [(0, 48), (12, 40), (16, -34, 'out'), (21, 6), (26, 0)]; A['frill?.rx'] = [(0, 40), (13, 36), (17, -36, 'out'), (22, 6), (27, 0)]; reach(A, 'R', (-.20, .10, .02), [(15, 0), (19, 1, 'out'), (27, 0)]); reach(A, 'L', (.24, .10, -.02), [(15, 0), (19, 1, 'out'), (27, 0)]); A['bigstem.s'] = [(0, -.92), (15, -.92), (21, .12, 'out'), (26, 0)]; A['lens.s'] = [(0, -.8), (14, -.8), (19, .12, 'out'), (24, 0)]; A['pal?.s'] = [(0, -.9), (15, -.9), (21, .18, 'out'), (26, 0)]; A['cape?.rx'] = [(0, 50), (13, 40), (17, -26, 'out'), (22, 6), (27, 0)]; out['deploy'] = A.clip()

    # ---- attack 24, flash on 10: shutters half close, then burst open with a push of light
    A = make(J, P, 24)
    ring(A, lambda u: [(0, 0), (7, -74), (8, -78), (10, 24, 'snap'), (13, 12), (18, -4), (22, 0)]); A['stalk.rx'] = [(0, 0), (7, -13), (8, -14), (10, 13, 'snap'), (13, 6), (20, 0)]; A['dish.rx'] = [(0, 0), (7, -12), (10, 13, 'snap'), (13, 4), (20, 0)]; A['dish.s'] = [(0, 0), (7, -.07), (10, .09, 'snap'), (14, .02), (20, 0)]; A['lamp.s'] = [(0, 0), (7, -.30), (10, .55, 'snap'), (14, .15), (21, 0)]
    A['chest.rx'] = [(0, 0), (7, -9), (10, 8, 'snap'), (14, 3), (21, 0)]; A['waist.sq'] = [(0, 0), (7, -.07), (10, .06, 'snap'), (14, 0)]; A['head.rx'] = [(0, 0), (7, 7), (10, -8, 'snap'), (15, 0)]; A['lid?.rx'] = [(0, 0), (6, 50), (8, 56), (10, -10, 'snap'), (18, 0)]; reach(A, 'R', (-.03, .02, .11), [(6, 0), (10, 1, 'snap'), (14, .8), (21, 0)]); reach(A, 'L', (.03, .02, .11), [(6, 0), (10, 1, 'snap'), (14, .8), (21, 0)]); A['bigsun.s'] = [(0, 0), (7, -.07), (10, .12, 'snap'), (14, .03), (20, 0)]; A['lens.s'] = [(0, 0), (7, -.04), (10, .09, 'snap'), (20, 0)]; A['pal?.s'] = [(6, 0), (11, .10, 'out'), (20, 0)]; out['attack'] = A.clip([10])

    # ---- hit 10: petals slap shut, the mirror ducks over her head like a hat
    A = make(J, P, 10, .7)
    ring(A, lambda u: [(0, -30), (1, -66), (4, -40), (9, 0)]); A['dish.rx'] = [(0, 8), (1, 26), (4, 10), (9, 0)]; A['stalk.rx'] = [(0, 5), (1, 14), (5, -4), (9, 0)]; A['chest.rx'] = [(0, -7), (1, -17), (4, -6), (9, 0)]; A['chest.rz'] = [(0, 3), (1, 8), (5, -3), (9, 0)]; A['head.rx'] = [(0, 5), (1, 13), (5, -5), (9, 0)]; A['chest.sq'] = [(0, -.04), (1, -.10), (4, .03), (8, 0)]; A['lid?.rx'] = [(0, 60), (1, 100), (4, 80), (8, 0)]; A['lidR.rz'] = [(0, -14), (4, -14), (8, 0)]; A['lidL.rz'] = [(0, 14), (4, 14), (8, 0)]; out['hit'] = A.clip()

    # ---- cast 36, beam on 16: works her own head like a follow-spot. Swings the mirror down in front of her, points it straight at one ally, petals shut to a long tube
    A = make(J, P, 36); rim(A, 'R', [(0, 0), (6, 1), (29, 1), (34, 0)]); rim(A, 'L', [(0, 0), (6, 1), (29, 1), (34, 0)])
    A['stalk.rx'] = [(0, 0), (6, -16, 'out'), (13, 60, 'in'), (14, 57), (16, 70, 'snap'), (19, 63), (28, 63), (34, -4), (36, 0)]; A['dish.rx'] = [(0, 0), (6, -12), (13, -46), (14, -46), (16, -52, 'snap'), (19, -48), (28, -48), (34, 3), (36, 0)]; A['dish.ry'] = [(0, 0), (6, 0), (13, 44), (28, 44), (35, 0)]
    A['dish.rz'] = [(0, 0), (6, 10), (13, -40), (15, -46), (16, -14, 'snap'), (28, -10), (35, 0)]; ring(A, lambda u: [(0, 0), (6, 16), (13, -62), (15, -58), (16, -84, 'snap'), (19, -76), (28, -76), (33, 10), (36, 0)]); A['petal*,inner*.sz'] = [(13, 0), (16, .22, 'snap'), (28, .18), (33, 0)]
    A['lamp.s'] = [(0, 0), (13, -.35), (15, -.38), (16, .45, 'snap'), (19, .22), (23, .30), (28, .22), (35, 0)]; A['hips.rx'] = [(0, 0), (6, 5), (13, -12), (15, -13), (16, 3, 'snap'), (19, -6), (28, -6), (35, 0)]; A['chest.rx'] = [(0, 0), (6, -8), (13, 6), (16, 14, 'snap'), (19, 8), (28, 8), (35, 0)]; A['hips.ty'] = [(0, 0), (13, -.035), (28, -.030), (35, 0)]; A['hips.sq'] = [(0, 0), (14, -.07), (16, .05, 'snap'), (20, 0)]
    A['head.rx'] = [(0, 0), (6, -10), (13, -14), (16, -6, 'snap'), (28, -12), (35, 0)]; A['head.ty'] = [(6, 0), (13, .03), (28, .03), (35, 0)]; A['head.ry'] = [(6, 0), (13, 16), (28, 16), (35, 0)]; A['lid?.rx'] = [(0, 0), (12, 30), (15, 38), (16, -8, 'snap'), (19, 14), (28, 14), (34, 0)]; A['skirt?.rx'] = [(6, 0), (13, 10), (16, -26, 'snap'), (28, -14), (35, 0)]; A['bigsun.s'] = [(0, 0), (13, -.12), (16, .16, 'snap'), (28, .08), (35, 0)]; A['cape?.rx'] = [(6, 0), (13, 8), (16, -30, 'snap'), (28, -14), (35, 0)]; A['pal?.rx'] = [(4, 0), (13, 9), (16, -12, 'snap'), (28, -6), (35, 0)]; A['lens.rx'] = [(0, 0), (13, 14), (28, 14), (35, 0)]; A['lens.s'] = [(13, 0), (16, .12, 'snap'), (28, .06), (35, 0)]; out['cast'] = A.clip([16])

    # ---- ultimate: 26 gathers light and stretches up on her roots; 32 loop: lighthouse, mirror held high, petals open and close as two pulses; 28 a bow
    a, b, n = 26, 58, 86; A = make(J, P, n, section=(a, b)); f = A.f; on = ((f >= a) & (f <= b))*1.; ph = np.clip(f-a, 0, 32)/32; mx = lambda k: K.curve(k, f)
    for s in 'RL': rim(A, s, [(3, 0), (12, 1), (64, 1), (70, 0)])
    A['root.sq'] = [(0, 0), (8, -.10), (17, .13, 'out'), (22, .05), (a, .06), (b, .06), (68, -.05), (76, 0), (n, 0)]; A['hips.ty'] = [(0, 0), (8, -.03), (17, .07, 'out'), (a, .06), (b, .06), (68, -.02), (n, 0)]
    A['dish.rx'] = [(0, 0), (8, 24), (17, -34, 'out'), (a, -20), (b, -20), (62, -26), (70, 44), (76, 40), (n, 0)]; A['stalk.rx'] = [(0, 0), (8, 12), (17, -13, 'out'), (a, -8), (b, -8), (70, 22), (76, 20), (n, 0)]; A['chest.rx'] = [(0, 0), (8, 14), (17, -12, 'out'), (a, -7), (b, -7), (62, -10), (70, 26), (76, 24), (n, 0)]; A['waist.rx'] = [(58, 0), (70, 16), (76, 15), (n, 0)]
    A['head.rx'] = [(0, 0), (8, 10), (17, -14), (a, -8), (b, -8), (70, 10), (76, 8), (n, 0)]; A['dish.s'] = [(8, 0), (17, .16, 'out'), (a, .14), (b, .14), (70, 0)]; A['dish.rz'] = np.interp(f, [0, 8, a, b, 68, n], [0, 30, 0, 0, -30, 0])*1.+on*30*np.sin(w2*ph)*0
    pulse = .5-.5*np.cos(w2*2*ph); A['lamp.s'] = mx([(0, 0), (8, -.4), (17, .7, 'out'), (a, .35), (b, .35), (66, -.2), (76, 0)])+on*.55*pulse; edge = mx([(0, 0), (8, 0), (a, 0)])
    ring(A, lambda u: K.curve([(0, 0), (8, -100), (17, 28, 'out'), (a, 0), (b, 0), (62, 20), (70, -96), (75, -100), (81, 12, 'out'), (n, 0)], f)+on*(14*pulse+12*(np.sin(w2*(2*ph-u))+np.sin(w2*u))))
    for i in range(6): A[f'skirt{i}.rx'] = K.curve([(8, 0), (17, -34, 'out'), (a, -24), (b, -24), (68, 0)], f)+on*8*(np.sin(w2*(2*ph-i/6))+np.sin(w2*i/6)); A[f'frill{i}.rx'] = K.curve([(8, 0), (17, -40, 'out'), (a, -28), (b, -28), (68, 0)], f)+on*9*(np.sin(w2*(2*ph-i/6-.2))+np.sin(w2*(i/6+.2)))
    A['hips.ry'] = 14*on*np.sin(w2*ph); A['chest.ry'] = 8*on*np.sin(w2*ph); A['hips.rz'] = 5*on*np.sin(w2*ph); A['hips.ty'] = .035*on*pulse; A['lid?.rx'] = [(0, 0), (8, 100), (15, 100), (20, 4, 'out'), (a, 10), (b, 10), (66, 100), (77, 100), (82, 0)]; A['skirt?.rx'] = [(64, 0), (70, -22), (76, -20), (84, 0)]
    reach(A, 'R', (-.24, .06, -.10), [(64, 0), (70, 1), (76, 1), (n, 0)]); reach(A, 'L', (.26, .06, -.16), [(64, 0), (70, 1), (76, 1), (n, 0)]); 
    A['bigsun.s'] = K.curve([(0, 0), (8, -.22), (17, .22, 'out'), (a, .12), (b, .12), (70, -.06), (n, 0)], f)+on*.09*pulse; A['bigsun.rz'] = 9*on*np.sin(w2*ph)
    for i in (1, 2): A[f'cape{i}.rx'] = K.curve([(8, 0), (17, -40, 'out'), (a, -30), (b, -30), (68, 0)], f)+on*7*(np.sin(w2*(2*ph-i/5))+np.sin(w2*i/5))
    for i in range(2): A[f'pal{i}.rz'] = 10*on*np.sin(w2*ph); A[f'pal{i}.rx'] = K.curve([(0, 0), (8, 8), (17, -13, 'out'), (a, -8), (b, -8), (70, 9), (n, 0)], f)
    out['ultimate'] = A.clip([a+8, a+24])

    # ---- death 40: the light flickers out, petals drop off one after another, the heavy mirror pulls her down to the ground
    A = make(J, P, 40, .8, rest=False); hold(A, 'R', [(0, 1), (6, 1), (14, 0)]); hold(A, 'L', [(0, 1), (6, 1), (14, 0)])
    A['lamp.s'] = [(0, 0), (2, .30, 'out'), (3, -.22, 'hold'), (5, .18, 'hold'), (7, -.24, 'hold'), (9, 0, 'hold'), (10, -.26, 'hold'), (40, -.26)]; A['lid?.rx'] = [(0, 0), (2, -10, 'out'), (8, 10), (18, 62), (24, 100), (40, 100)]; A['chest.rx'] = [(0, 0), (2, -14, 'out'), (8, -8), (22, 30, 'in'), (25, 24, 'out'), (28, 32, 'in'), (40, 33)]; A['waist.rx'] = [(0, 0), (2, -8, 'out'), (10, 0), (22, 32, 'in'), (25, 27, 'out'), (28, 34, 'in'), (40, 34)]; A['hips.rx'] = [(8, 0), (22, 14, 'in'), (40, 16)]
    A['head.rx'] = [(0, 0), (2, 12), (10, -8), (22, 18), (40, 22)]; A['head.rz'] = [(8, 0), (24, 12), (40, 14)]; A['stalk.rx'] = [(0, 0), (2, -10, 'out'), (9, 4), (22, 44, 'in'), (25, 38, 'out'), (28, 46, 'in'), (40, 47)]; A['dish.rx'] = [(0, 0), (2, -16, 'out'), (9, 10), (22, 26, 'in'), (24, 14, 'out'), (28, 24, 'in'), (40, 24)]; A['arm1?.rx'] = [(8, 0), (22, -34), (40, -36)]; A['skirt?.rx'] = [(6, 0), (24, 14)]
    A['inner*.rx'] = [(8, 0), (26, -70), (40, -84)]; order = [3, 9, 0, 6, 11, 4, 8, 1, 10, 5, 2, 7]
    for k, i in enumerate(order):
        s = 5+k*1.35; nm = f'petal{i:02d}'; p0 = POS[nm]; an = 2.399*k+.6; rr = .34+.10*(k % 3); x, z = np.sin(an)*rr, .10+np.cos(an)*rr*.9; e = s+13
        A.place(nm, [(s, p0), (s+3, p0+[x*.25, .07, z*.25], 'out'), (s+8, ((p0[0]+x)/2+.09*np.cos(k), p0[1]*.45, (p0[2]+z)/2-.08*np.sin(k))), (e, (x, .035, z), 'in'), (max(e, 32), (x, .035, z)), (40, (x, -.12, z), 'in')], [(s, 0), (s+3, 1), (40, 1)], rx=[(s, 0), (s+5, 50), (s+9, -40), (e, 0)], rz=[(s, 0), (s+6, 90*(-1)**k), (e, 170*(-1)**k)])
    A['root.ty'] = [(32, 0), (40, -.55, 'in')]; A['root.sq'] = [(32, 0), (40, -.15)]; A['bigstem.s'] = [(8, 0), (26, -.45), (40, -.6)]; A['pal?.rz'] = [(8, 0), (24, 50, 'in'), (40, 62)]; A['lens.rx'] = [(8, 0), (24, 60, 'in'), (40, 66)]; A['pal?.s'] = [(30, 0), (40, -.4)]; out['death'] = A.clip()

    # ---- victory 64: a slow pirouette, dress flaring, petals rippling, ending in a sway towards the camera
    A = make(J, P, 64, loop=True); f = A.f; A.add('root.ry', K.curve([(0, -24), (8, -44), (34, 336), (64, 336)], f)); fl = [(0, 0), (8, 10), (16, -52, 'out'), (30, -50), (38, 14), (45, -6), (52, 0), (64, 0)]; A['skirt?.rx'] = fl; A['frill?.rx'] = [(k+1, v*1.05) for k, v, *_ in fl]
    A['root.ty'] = [(0, 0), (8, 0), (14, .07, 'out'), (30, .06), (35, 0, 'in'), (64, 0)]; A['root.sq'] = [(0, 0), (8, -.09), (14, .08, 'out'), (30, .06), (35, -.08, 'in'), (40, .02), (45, 0), (64, 0)]; ring(A, lambda u: K.curve([(0, 0), (8, -34), (15, 18, 'out'), (32, 14), (38, -8), (46, 0), (64, 0)], f)+7*np.sin(w2*(f/64*3-u)))
    reach(A, 'R', (-.27, .20, -.10), [(6, 0), (14, 1, 'out'), (31, 1), (40, 0)]); reach(A, 'L', (.30, .20, -.14), [(6, 0), (14, 1, 'out'), (31, 1), (40, 0)]); A['chest.rx'] = [(0, 0), (8, 8), (15, -9), (32, -8), (37, 6), (46, 0), (64, 0)]; A['head.rx'] = [(0, 0), (8, 6), (16, -9), (32, -6), (38, 4), (46, 0), (64, 0)]; A['hips.rz'] = [(38, 0), (45, 6), (54, -5), (64, 0)]; A['head.rz'] = [(38, 0), (46, -9), (55, 8), (64, 0)]; A['dish.rz'] = [(38, 0), (46, 14), (55, -10), (64, 0)]; A['lid?.rx'] = [(0, 0), (8, 30), (14, 100), (32, 100), (38, 0), (43, 0), (46, 100), (54, 100), (60, 0), (64, 0)]; A['lamp.s'] = [(0, 0), (8, -.2), (15, .4, 'out'), (32, .3), (40, 0), (64, 0)]
    out['victory'] = A.clip(); r = out['victory'].tracks['root']['R']; r[-1] = r[0]
    return out
