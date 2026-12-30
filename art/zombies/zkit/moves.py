"""Shared acting tools: long props held in the right fist, props left behind in the world, decaying shivers."""
import numpy as np
from artkit.glb import qrot, qfrommat, qaxis
from .anim import euler
from .rig import gl


def stick_frame(phi, side, psi):
    """s along the prop (thumb side), d finger direction, n palm normal of the right hand.
    phi turns s in the vertical plane: 0 forward, 90 up, 180 backward; side leans it to the left, psi turns everything about the vertical."""
    p = np.radians(phi)
    s = np.stack([side, np.sin(p), np.cos(p)], 1)
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    d = np.stack([0 * p, -np.cos(p), np.sin(p)], 1)
    d -= s * (s * d).sum(1, keepdims=True)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    q = euler(np.stack([0 * psi, psi, 0 * psi], 1))
    s, d = qrot(q, s), qrot(q, d)
    return s, d, np.cross(s, d)


class Stick:
    """rest: dict(G=, phi=, side=, psi=) used wherever a key value is None."""
    def __init__(self, HK, rest):
        self.HK, self.rest = HK, rest

    def hold(self, t, G=None, phi=None, side=None, psi=None, world=None, W=None):
        r = self.rest

        def k(ch, keys):
            if keys is None:
                return np.full(t.n + 1, float(r[ch]))
            t.key(ch, *[(a[0], r[ch] if a[1] is None else a[1], *a[2:]) for a in keys])
            return t.c.pop(ch)[:, 0]
        s, d, n = stick_frame(k("phi", phi), k("side", side), k("psi", psi))
        t.key("hand.R", *[(a[0], r["G"] if a[1] is None else a[1], *a[2:]) for a in (G or [(0, None)])])
        t.c["hand.R"] = t.c["hand.R"] - (d * .072 + n * .026) * self.HK
        t.c["fing.R"], t.c["palm.R"] = d, n
        if world:                       # fist fixed in the world instead of relative to the shoulder
            t.key("reach.R", *W)
            t.c["reach.R"] = t.c["reach.R"] - (d * .072 + n * .026) * self.HK
            t.key("world.R", *world)
        return t


def planted(R, C, pos, up=(0, 1, 0), face=(0, 0, 1)):
    """Hook for a prop standing on its own: pos is the world position of the grip point, up the direction of its thumb side."""
    B0 = np.stack([gl(C.BU), gl(C.BD), np.cross(gl(C.BU), gl(C.BD))], 1)
    s = np.asarray(up, float) / np.linalg.norm(up)
    d = np.asarray(face, float)
    d = d - s * (d @ s)
    d /= np.linalg.norm(d)
    q = qfrommat(np.stack([s, d, np.cross(s, d)], 1) @ B0.T)
    return lambda P, Q: (np.tile(np.asarray(pos, float), (len(P["root"]), 1)), np.tile(q, (len(P["root"]), 1)))


def shiver(t, ch, f0, amp, n=12, rate=2.2):
    """Adds a decaying shake to a channel, starting at frame f0."""
    f = t.f
    u = np.maximum(f - f0, 0)
    e = np.where(f >= f0, np.exp(-u / (n * .32)) * np.clip((t.n - f) / 4, 0, 1), 0)
    a = np.asarray(amp, float)
    return t.add(ch, lambda _: np.stack([a[i] * e * np.cos(u * rate + i * 1.3) for i in range(len(a))], 1))
