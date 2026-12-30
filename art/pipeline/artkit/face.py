"""Eyes and eyelids that fit, for both teams.

An upper lid is a cap that turns over the eyeball. It only stays on the eyeball when the ball is ROUND in the plane it turns in
(up/down and in/out); width is free. Flat, disc-like eyes make the lid stab through, so eye() does not let you build them:
you give width and height, the ball gets the depth it needs and is sunk into the head so that only 'bulge' of it stands out.

    from artkit import face
    E = face.eye('R', surface_point, look_dir, w=.120, h=.146, bulge=.045)      # surface_point: on the skin, in the middle of the eye
    shapes += E.shapes                                                          # eyeR lidR lowR
    J += E.joints('head')                                                       # eyeR lidR, both turn about the middle of the ball
    face.weights(E)
    ... paint 'eyeR' and face.paint_lids(canvas, 'R', 'L', skin='#ecdca0', lash='#2f1d16')
    A = Anim(...); face.attach(A)                                               # shut lids sink into the face instead of standing out like egg shells
    A['lid?.rx'] = ...      -55 wide open, 0 half shut, +44 shut                # lidR.rz > 0 with lidL.rz < 0: kind or sad, the other way round: focused or angry
"""
from dataclasses import dataclass
import numpy as np
from . import geo as G, rig as K, paint as C
from .glb import qrot, qfromto

COVER, LOW = .53, .30


@dataclass
class Eye:
    side: str; c: np.ndarray; dir: np.ndarray; h: float; shapes: list

    def joints(s, parent): return [K.joint('eye'+s.side, parent, s.c, dir=s.dir), K.joint('lid'+s.side, parent, s.c, dir=s.dir)]


def _cap(name, c, r, d, up, cover, density):
    s = G.ball(name, (0, 0, 0), (r[0], r[2], r[1]), 20, 18, axis=(0, up, 0), density=density); k = s.a['polar']; s.t = s.t[(k[s.t] < cover).all(1)]; G._compact(s)
    s.v = qrot(qfromto((0, 0, 1), d), s.v)+c; s.n = G.normals(s.v, s.t); return s


def eye(side, p, d, w, h, bulge=.04, density=2.0, lower=True, gap=.0035):
    d = np.asarray(d, float); d = d/np.linalg.norm(d); r = np.array([w/2, h/2, h/2]); c = np.asarray(p, float)+d*(bulge-h/2)
    b = G.ball('eye'+side, c, r, 20, 14, axis=d, density=density); k = b.a['polar']; b.t = b.t[(k[b.t] < .62).all(1)]; G._compact(b)
    sh = [b, _cap('lid'+side, c, r+gap*1.3, d, 1, COVER, .8)]
    if lower: sh.append(_cap('low'+side, c, r+gap*.7, d, -1, LOW, .5))
    return Eye(side, c, d, h, sh)


def weights(*eyes, head='head'):
    for e in eyes:
        for s in e.shapes: K.rigid(s, 'eye'+e.side if s.name.startswith(('eye', 'low')) else s.name)


def attach(A, sides='RL', shut=33, sink=.016):
    """a shut lid stops at 'shut' degrees, where its lash line meets the lower lid and stays visible; the whole eye sinks into the face by 'sink' metres"""
    def fix(A):
        for s in sides:
            rx = A.ch.get((f'lid{s}', 'rx'), 0)*np.ones(A.nf); A.ch[(f'lid{s}', 'rx')] = np.where(rx > 0, shut*np.clip(rx/44, 0, 1)**.8, rx); q = -sink*K.smooth(0, 45, rx)
            for n in ('eye', 'lid'): A.ch[(n+s, 'tz')] = A.ch.get((n+s, 'tz'), 0)+q
    A.post.append(fix)


def paint_lids(c, *sides, skin='#ecdca0', lash='#2f1d16', rough=.52, under=None):
    """skin-coloured lids; the edge carries a dark lash line, so a shut eye reads as one curved line.
    Give 'lid?' and 'low?' their own group in geo.occlusion, otherwise they carry the dark of the socket with them."""
    m = c.sel(*['lid'+s for s in sides]); e = COVER; m.col = C.ramp(m.polar, [(0, skin), (e-.095, skin), (e-.062, C.mix(C.lin(skin), C.lin(lash), .22)), (e-.050, lash), (e, lash)]); m.rough = rough; m.put()
    if any(x.name.startswith('low') for x in c.shapes): m = c.sel(*['low'+s for s in sides]); m.col = C.ramp(m.polar, [(0, under or skin), (LOW-.03, under or skin), (LOW, C.mix(C.lin(under or skin), C.lin(lash), .25))]); m.rough = rough; m.put()
