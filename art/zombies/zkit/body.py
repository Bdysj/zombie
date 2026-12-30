"""Humanoid puppet base: joints plus SDF limbs. The left side is modelled, the right side mirrored."""
import numpy as np
from . import sdf as S
from .sdf import smin, smax, ell, cap, tube, ball, rbox

DEFAULT = dict(
    hips=(0, .015, .500), spine=(0, .012, .590), chest=(0, .018, .700), neck=(0, .012, .820), head=(0, -.020, .880),
    head_o=(0, -.055, 1.000),
    clav=(.045, .012, .795), shoulder=(.128, .018, .785), elbow=(.232, .036, .640), wrist=(.330, .000, .500),
    hip=(.070, .018, .450), knee=(.088, -.012, .265), ankle=(.092, .030, .078), toe=(.100, -.075, .024),
    arm_r=(.040, .034, .036, .027), leg_r=(.060, .046, .044, .032), hand_s=1.18, foot_s=1.12,
)


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.linalg.norm(v)


class Body:
    def __init__(self, **kw):
        self.p = dict(DEFAULT)
        self.p.update(kw)
        p = self.p
        self.J = {k: np.array(p[k], dtype=np.float64) for k in ("hips", "spine", "chest", "neck", "head")}
        for k in ("clav", "shoulder", "elbow", "wrist", "hip", "knee", "ankle", "toe"):
            v = np.array(p[k], dtype=np.float64)
            self.J[k + ".L"] = v
            self.J[k + ".R"] = v * (-1, 1, 1)
        self.head_o = np.array(p["head_o"], dtype=np.float64)
        d = unit(self.J["wrist.L"] - self.J["elbow.L"])
        s = np.array([.10, -1.0, .10])
        s = unit(s - d * (s @ d))
        n = np.cross(s, d)
        if n[0] > 0:
            n = -n
        self.hand_R = np.stack([s, n, d], 1)   # columns: thumb side, palm normal, finger direction
        k = p["hand_s"]
        fan = p.get("finger_fan", .16)
        self.digits = {}
        for name, u, l in (("index", .024, .060), ("middle", .000, .068), ("ring", -.024, .058)):
            self.digits[name] = [np.array(q) * k for q in ((u, -.002, .070), (u * (1 + fan), .002, .070 + l * .52), (u * (1 + 2 * fan), .013, .070 + l))]
        self.digits["thumb"] = [np.array(q) * k for q in ((.026, .006, .020), (.052, .012, .044), (.062, .022, .072))]
        for name, pts in self.digits.items():
            for i, q in enumerate(pts[:2]):
                w = self.J["wrist.L"] + self.hand_R @ q
                self.J[f"{name}{i + 1}.L"] = w
                self.J[f"{name}{i + 1}.R"] = w * (-1, 1, 1)

    def side(self, P, s):
        return P if s > 0 else S.mirror(P)

    # all limb functions take points already on the left side
    def hand(self, P):
        k = self.p["hand_s"]
        Q = S.local(P, self.J["wrist.L"], self.hand_R) / S.F(k)
        d = rbox(Q, (.001, 0, .040), (.035, .0165, .038), .0155)
        d = smin(d, ell(Q, (.022, .010, .028), (.017, .013, .024), S.rot(0, 22, 0)), .010)
        d = smin(d, ell(Q, (-.022, .009, .030), (.013, .011, .026)), .010)
        for name, r in (("index", .0132), ("middle", .0138), ("ring", .0126), ("thumb", .0142)):
            a, b, c = (np.array(q) / k for q in self.digits[name])
            f = tube(Q, [a - (b - a) * .3, a, (a + b) / 2, b, (b + c) / 2, c], [r * .9, r * 1.0, r * .90, r * 1.05, r * .90, r * .98], sub=2)
            d = smin(d, f, .0065)
        d = smin(d, cap(Q, (0, 0, -.05), (0, 0, .016), self.p["arm_r"][3] / k * .98, .0215), .016)
        return d * S.F(k)

    def nails(self, P):
        """Positive mask on the back of the finger tips."""
        k = self.p["hand_s"]
        Q = S.local(P, self.J["wrist.L"], self.hand_R) / S.F(k)
        m = np.zeros(len(P), dtype=S.F)
        for name in self.digits:
            a, b, c = (np.array(q) / k for q in self.digits[name])
            dr = unit(c - b)
            back = np.array([0, -1, 0]) if name != "thumb" else unit((.4, -1, 0))
            e = ell(Q, c + dr * .0045 + back * .0115, (.0088, .0060, .0100), None)
            m = np.maximum(m, S.sstep(.0015, -.0012, e))
        return m

    def arm(self, P):
        J, r = self.J, self.p["arm_r"]
        a, b, c = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        d = tube(P, [a, (a + b) / 2, b, b + (c - b) * .35, c], [r[0], r[0] * .92, r[1], r[2], r[3]], sub=4)
        return smin(d, ball(P, b + (.004, .014, -.004), r[1] * .72), .02)

    def leg(self, P):
        J, r = self.J, self.p["leg_r"]
        a, b, c = J["hip.L"], J["knee.L"], J["ankle.L"]
        d = tube(P, [a, (a + b) / 2, b, b + (c - b) * .35 + (0, .012, 0), c], [r[0], r[0] * .9, r[1], r[2], r[3]], sub=4)
        return smin(d, ell(P, b + (0, -.022, .004), (r[1] * .66, r[1] * .5, r[1] * .7)), .02)

    def foot(self, P, toes=True):
        J, k = self.J, self.p["foot_s"]
        A = J["ankle.L"]
        x, y = A[0], A[1]
        t = J["toe.L"]
        d = tube(P, [(x, y, A[2] + .02), (x, y + .006, .046 * k)], [self.p["leg_r"][3], .030 * k])
        d = smin(d, ell(P, (x, y + .020, .030 * k), (.031 * k, .034 * k, .032 * k)), .02)
        d = smin(d, tube(P, [(x, y + .004, .040 * k), (x + .002, y - .045, .036 * k), (t[0], t[1], .024 * k)], [.034 * k, .033 * k, .030 * k]), .022)
        d = smin(d, ell(P, (t[0] + .001, t[1] + .004, .021 * k), (.045 * k, .034 * k, .021 * k)), .016)
        d = smin(d, ball(P, (x + .030, y, A[2] - .004), .012 * k), .012)
        d = smin(d, ball(P, (x - .030, y - .004, A[2] + .002), .012 * k), .012)
        if toes:
            for dx, ln, r in ((-.030, .046, .0195), (-.002, .040, .0145), (.021, .031, .0130), (.040, .019, .0120)):
                a = np.array([t[0] + dx * k, t[1] - .006, r * k + .002])
                b = a + np.array([dx * .10, -ln * k, .004 if r > .018 else -.001])
                d = smin(d, tube(P, [a, (a + b) / 2, b], [r * .92 * k, r * .82 * k, r * 1.08 * k], sub=2), .0065)
        return smax(d, .002 - P[:, 2], .008)

    def toenails(self, P):
        k, t = self.p["foot_s"], self.J["toe.L"]
        m = np.zeros(len(P), dtype=S.F)
        for dx, ln, r in ((-.030, .046, .0195), (-.002, .040, .0145), (.021, .031, .0130), (.040, .019, .0120)):
            c = np.array([t[0] + dx * k * 1.1, t[1] - .006 - ln * k - r * .35, r * 2 * k + .003])
            m = np.maximum(m, S.sstep(.002, -.0015, ell(P, c, (r * .72 * k, r * .75 * k, r * .55 * k))))
        return m


def tube_frame(P, a, b, up=(0, -1, 0)):
    """Angle around and distance along the axis a->b."""
    d = unit(np.asarray(b) - np.asarray(a))
    u = np.asarray(up, dtype=np.float64)
    u = unit(u - d * (u @ d))
    w = np.cross(d, u)
    Q = P - np.asarray(a, dtype=S.F)
    return np.arctan2(Q @ w.astype(S.F), Q @ u.astype(S.F)), Q @ d.astype(S.F)
