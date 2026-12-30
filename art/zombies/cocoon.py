"""Generic burial wrap for the night before a zombie blooms. One clip "close": its time IS the progress (0 loose, 1 shut).
Eight cloth bands hang round the body as limp ribbons; one after another, from the hips up, they rise, widen and pull tight,
so the number of closed bands can be read like a bar. Unit size: 1 m tall, 1 m wide, centred; scaled by cocoon.fit.json.
Hands, feet, weapon and face stay outside. Blender axes here."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, sstep, mix, tube, ball, ell
from zkit.spec import Part, rigid
from zkit.common import *

ID, SUB = "cocoon", "fx"
N = 8
Z = np.linspace(-.420, .420, N)                 # height of each band
TILT = [(-1) ** i * (7 + 3 * ((i * 5) % 3)) for i in range(N)]
TURN = [i * 137.5 for i in range(N)]            # where each ribbon ends, spread like leaves
W = .0840                                       # half width: neighbours overlap when shut
LINEN, LINEN_D = (.560, .470, .350), (.300, .225, .240)


def radius(z):
    """Bundle profile: narrow at the knees, full at the chest, drawn in below the chin."""
    u = np.clip((z + .5), 0, 1)
    return .500 * (np.sin(np.pi * np.clip(.16 + .74 * u, 0, 1)) ** .62) * (.93 + .07 * u)


def frame(P, i):
    R = S.rot(TILT[i], TILT[(i + 3) % N] * .6, TURN[i])
    L = S.local(P, (0, 0, Z[i]), R)
    return L, np.arctan2(L[:, 0], -L[:, 1])


def band(i):
    r0 = float(radius(np.float32(Z[i])))

    def f(P):
        L, th = frame(P, i)
        rho = np.hypot(L[:, 0], L[:, 1])
        zw = Z[i] + L[:, 2]
        # overlapping start and end of the ribbon make one long diagonal step
        lap = .020 * (sstep(-np.pi, np.pi, th)) - .010
        prof = radius(np.clip(zw, -.5, .5)) + .010 * (i % 2) + lap
        fold = .0100 * crease(L[:, 2] * 74 + 2.4 * np.sin(th * 2 + i) + 2.0 * S.noise(P, 3.2, 5 + i), 1.8)
        w = W + .010 * np.sin(th * 3 + i * 1.7) + .006 * S.noise(P, 11, 9 + i)
        d = smax(np.abs(rho - prof + fold) - .0165, np.abs(L[:, 2]) - w, .012)
        d = d - .0060 * np.exp(-((np.abs(L[:, 2]) - w + .012) / .010) ** 2)                      # rolled hem
        # the loose end sticks out and hangs
        c, s = np.cos(np.pi * .97), np.sin(np.pi * .97)
        a = np.array([r0 * s, -r0 * c, .01])
        d2 = tube(L, [a, a * 1.12 + (.050, 0, -.050), a * 1.16 + (.085, 0, -.150)], [.030, .032, .020])
        q = np.abs((L[:, 0] * c + L[:, 1] * s) - (a[0] * c + a[1] * s))
        return smin(d, d2, .020)
    return f


def stitches(i):
    """Running stitch along the middle of the ribbon: the part that glows."""
    def f(P):
        L, th = frame(P, i)
        n = 26
        u = np.abs((th * n / (2 * np.pi)) % 1 - .5) * 2
        z = L[:, 2] + .25 * W * np.sin(th * 2 + i)
        out = np.hypot(L[:, 0], L[:, 1]) > radius(np.clip(Z[i] + L[:, 2], -.5, .5)) - .004
        return sstep(.62, .50, u) * sstep(.0135, .0085, np.abs(z)) * out
    return f


def colour(i):
    st = stitches(i)

    def f(P):
        L, th = frame(P, i)
        c = col(LINEN, len(P)) * (1.0 + .16 * S.fbm(P, 4, 2, 3 + i))[:, None] * (1.06 if i % 2 else .94)
        c = blend(c, LINEN_D, .65 * sstep(.62 * W, 1.02 * W, np.abs(L[:, 2])))
        c = blend(c, (.210, .120, .150), .45 * sstep(.15, .55, S.fbm(P, 3.4, 2, 20 + i)))
        c = blend(c, (.110, .055, .120), .80 * (np.hypot(L[:, 0], L[:, 1]) < radius(np.clip(Z[i] + L[:, 2], -.5, .5)) - .012))
        return blend(c, (.560, .380, .860), st(P))
    return f


SEAL = np.array([0, -.520, .080])


def seal(P):
    """Wax moon that snaps on last."""
    L = S.local(P, SEAL, S.rot(-4, 0, 0))
    r = np.hypot(L[:, 0], L[:, 2])
    a = np.arctan2(L[:, 0], L[:, 2])
    d = smax(r - .108 - .012 * np.sin(a * 7 + 1) - .006 * np.sin(a * 3), np.abs(L[:, 1]) - .026, .020)
    d = smin(d, np.hypot(r - .088, L[:, 1] + .024) - .013, .008)
    moon = np.maximum(np.hypot(L[:, 0], L[:, 2]) - .062, .056 - np.hypot(L[:, 0] - .034, L[:, 2] - .018))
    return smin(d, smax(moon, np.abs(L[:, 1] + .024) - .014, .006), .006)


def seal_moon(P):
    L = S.local(P, SEAL, S.rot(-4, 0, 0))
    return sstep(.004, -.003, np.maximum(np.hypot(L[:, 0], L[:, 2]) - .062, .056 - np.hypot(L[:, 0] - .034, L[:, 2] - .018))) * (L[:, 1] < -.024)


def seal_colour(P):
    return blend(col((.330, .060, .130), len(P)) * (1 + .2 * S.fbm(P, 9, 2, 3))[:, None], (.620, .440, .900), seal_moon(P))


class R0:
    pass


def gl(p):
    return np.array([p[0], p[2], -p[1]], float)


def rig():
    r = R0()
    r.joints = [("root", None, np.zeros(3))] + [(f"band{i}", "root", gl((0, 0, Z[i]))) for i in range(N)] + [("seal", "root", gl(SEAL))]
    return r


def attach():
    return {"center": ("root", (0., 0., 0.))}


def clips(r):
    from zkit.anim import euler, ease
    from artkit.glb import qmul, qaxis
    n = 60
    f = np.arange(n + 1) / n
    tr = {}
    for i in range(N):
        a, b = .02 + .094 * i, .02 + .094 * i + .19
        k = ease(np.clip((f - a) / (b - a), 0, 1), "b")
        # before its turn a ribbon sags more and more slowly swings; it never stands completely still
        idle = np.sin(f * 21 + i * 1.9) * (1 - np.clip(k, 0, 1))
        o = 1 - k
        T = np.stack([0 * f, r.joints[i + 1][2][1] - (.050 + .055 * (i / N)) * o, 0 * f], 1)
        q = euler(np.stack([(16 * (-1) ** i) * o + 2.5 * idle, 0 * f, (13 if i % 3 else -15) * o + 2 * idle], 1))
        wide = 1 + (.135 + .02 * (i % 2)) * o
        tr[f"band{i}"] = dict(T=T, R=q, S=np.stack([wide, 1 - .70 * np.clip(o, 0, 1), wide], 1))
    k = ease(np.clip((f - .90) / .10, 0, 1), "b")
    s = np.maximum(k, .001)
    tr["seal"] = dict(T=r.joints[-1][2] + np.stack([0 * f, 0 * f, .14 * (1 - k)], 1), R=np.stack([qaxis((0, 0, 1), 140 * (1 - x)) for x in k]), S=np.stack([s] * 3, 1))
    return {"close": dict(length=n / 30, loop=False, hits=[], section=None, tracks=tr)}


def ch_band(i):
    def f(P, N_):
        L, th = frame(P, i)
        R = S.rot(TILT[i], TILT[(i + 3) % N] * .6, TURN[i])
        M = N_ @ R
        out = (M[:, 0] * np.sin(th) - M[:, 1] * np.cos(th)) > -.05
        return np.where(out, (np.abs(th) > np.pi / 2).astype(int), 2 + (np.abs(th) > np.pi / 2))
    return f


def parts():
    out = []
    for i in range(N):
        st = stitches(i)
        r = float(radius(np.float32(Z[i]))) + .16
        out.append(Part(f"band{i}", band(i), colour(i), (-r, -r, Z[i] - .30), (r, r, Z[i] + .24), 430, rigid(f"band{i}"), .94, chart=ch_band(i), uvs={2: .3, 3: .3},
                        step=.0095, eps=.003, glow=lambda P, st=st: np.array((.560, .380, .860), dtype=S.F)[None] * st(P)[:, None], bump=lambda P, st=st: .006 * st(P)))
    out.append(Part("seal", seal, seal_colour, SEAL - (.15, .06, .15), SEAL + (.15, .06, .15), 380, rigid("seal"), .45, step=.0050, density=1.6, node="seal",
                    glow=lambda P: np.array((.620, .440, .900), dtype=S.F)[None] * seal_moon(P)[:, None]))
    return out
