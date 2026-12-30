"""Motion templates shared by the plants. They expect the usual joints: root aim hips waist chest head eyeR/L lidR/L (arms arm1 arm2 hand).
Templates only lay the ground; add the character's own keys on top (values add up).

    A = stand(J, 60, STANCE, SOFT, loop=True);  breathe(A);  blink(A, 14, 50)
    A = stand(J, 26, STANCE, SOFT, .7);         burst(A, folded={'leaf*.rx': -70}, open_at=15)      # deploy
    A = stand(J, 9, STANCE, SOFT, .8);          flinch(A, 1.0)                                       # hit
    sink(A, 32, 40)                                                                                  # last frames of a death
"""
import numpy as np
from artkit import rig as K, face


def stand(J, n, stance, soft=(), k=1.0, **kw):
    """soft: [(names, hz, damping), ...] parts that follow through"""
    A = K.Anim(J, n, stance=stance, **kw); face.attach(A)
    for p, hz, d in soft: A.spring(p, hz, d, k)
    return A


def blink(A, *at, hold=2, close=100):
    for f in at: A['lid?.rx'] = [(f-3, 0), (f, close, 'out'), (f+hold, close), (f+hold+5, 0)]


def breathe(A, k=1.0, cycles=1, sway=1.0):
    A.wave('chest.sq', .022*k, cycles); A.wave('waist.sq', .016*k, cycles, phase=.04); A.wave('chest.rx', 1.8*k, cycles, phase=-.08); A.wave('head.rx', -2.2*k, cycles, phase=-.16)
    A.wave('hips.rz', 2.2*sway, phase=.1); A.wave('waist.rz', -1.7*sway, phase=.02); A.wave('head.rz', -2.0*sway, phase=-.05)


def burst(A, folded=None, open_at=15, depth=1.42, jump=.12, stagger=0, squash=.10, stretch=.12):
    """deploy: soil bulges 0-6, shoots out stretched 7-12, squashes 13-18, folded parts snap open after open_at with overshoot"""
    A['root.ty'] = [(0, -depth), (6, -depth*.90), (11, jump, 'out'), (14, 0, 'in')]; A['root.sq'] = [(0, 0), (7, stretch), (11, stretch), (14, -squash, 'in'), (18, .04), (22, 0)]
    A['chest.rx'] = [(0, 0), (11, -6), (14, 15, 'in'), (19, -7, 'out'), (25, 0)]; A['head.rx'] = [(0, 0), (11, -8), (15, 13), (20, -8, 'out'), (26, 0)]; A['lid?.rx'] = [(0, 100), (open_at+1, 100), (open_at+4, -16, 'out'), (open_at+9, 0)]
    for key, v in (folded or {}).items(): A.add(key, [(0, v), (open_at, v*.95), (open_at+4, -v*.22, 'out'), (open_at+7, v*.06), (open_at+10, 0)], delay=stagger)


def flinch(A, k=1.0, side=1.0, eyes=True):
    """hit: worst on frame 1, upper body only, back on guard at the end"""
    e = A.nf-1; A['chest.rx'] = [(0, -7*k), (1, -18*k), (4, -7*k), (6, 3*k), (e, 0)]; A['chest.rz'] = [(0, 3*side*k), (1, 8*side*k), (5, -3*side*k), (e, 0)]; A['chest.sq'] = [(0, -.04), (1, -.10), (4, .035), (e-1, 0)]; A['head.rx'] = [(0, 6*k), (1, 17*k), (4, -6*k), (e, 0)]
    A['head.rz'] = [(0, -4*side*k), (1, -11*side*k), (5, 4*side*k), (e, 0)]
    if not eyes: return
    A['lid?.rx'] = [(0, 70), (1, 104), (4, 90), (e-1, 0)]; A['lidR.rz'] = [(0, -10), (4, -10), (e-1, 0)]; A['lidL.rz'] = [(0, 10), (4, 10), (e-1, 0)]


def sink(A, a, b, depth=.55):
    A['root.ty'] = [(a, 0), (b, -depth, 'in')]; A['root.sq'] = [(a, 0), (b, -.18)]
