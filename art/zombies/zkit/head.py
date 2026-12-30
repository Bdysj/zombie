"""Parametric puppet head. Head space: origin between the ears, z up, -y front, metres.

Head(params) returns closures for skin, eyes, lids, brows, teeth, tongue and hair.
"""
import numpy as np
from . import sdf as S
from .sdf import V, smin, smax, ell, cap, tube, ball

DEFAULT = dict(
    cranium=(.118, .128, .125), cranium_c=(0, .022, .072),
    face=(.122, .112, .105), face_c=(0, -.018, -.018),
    jowl=(.074, .086, .070), jowl_c=(.066, -.026, -.092),
    chin=(.092, .070, .050), chin_c=(0, -.074, -.128),
    eye_c=(.053, -.101, .020), eye_r=.0345, socket=.045,
    brow_z=.062, brow_out=.020,
    nose=[(0, -.122, .030), (0, -.146, .000), (0, -.172, -.030)], nose_r=[.013, .019, .030], nostril=.0085,
    mouth_z=-.082, mouth_w=.082, mouth_h=.017, mouth_sag=.020, mouth_y=-.105, mouth_deep=.105, mouth_skew=.006,
    lip=.0085, ear=(.017, .044, .060), ear_c=(.134, .026, .004), ear_yaw=32, ear_tilt=-12, ear_notch=True,
    neck_r=.050, neck_to=(0, .040, -.260),
)


class Head:
    def __init__(self, **kw):
        self.p = dict(DEFAULT)
        self.p.update(kw)
        p = self.p
        self.eye = {s: V(s * p["eye_c"][0], p["eye_c"][1], p["eye_c"][2]) for s in (1, -1)}
        self.hinge = V(0, p.get("hinge_y", .012), p.get("hinge_z", -.052))

    # the line where the lips meet; z as a function of x
    def lipline(self, x):
        p = self.p
        u = x / p["mouth_w"]
        return p["mouth_z"] - p["mouth_sag"] * u * u + p["mouth_skew"] * u

    def mouth_d(self, P, grow=0.0):
        """Slit volume running back into the skull."""
        p = self.p
        x = P[:, 0]
        u = np.clip(np.abs(x) / p["mouth_w"], 0, 1.4)
        hgt = p["mouth_h"] * np.sqrt(np.clip(1 - u * u, .02, 1)) + grow
        dz = (P[:, 2] - self.lipline(x))
        back = np.maximum(P[:, 1] - (p["mouth_y"] + p["mouth_deep"]), 0)
        # the cavity widens behind the lips so the jaw has room
        deep = S.sstep(p["mouth_y"] - .02, p["mouth_y"] + .05, P[:, 1])
        hgt = hgt + deep * .016 * np.clip(1.15 - u, 0, 1)
        dx = np.abs(x) - (p["mouth_w"] + grow)
        q = np.hypot(np.maximum(np.abs(dz) - hgt, 0), np.maximum(np.maximum(dx, 0), back))
        inn = np.maximum(np.maximum(np.abs(dz) - hgt, dx), P[:, 1] - (p["mouth_y"] + p["mouth_deep"]))
        return np.where(q > 0, q, inn)

    def bulk(self, P):
        p = self.p
        A = S.absx(P)
        d = ell(P, p["cranium_c"], p["cranium"])
        d = smin(d, ell(P, p["face_c"], p["face"]), .045)
        d = smin(d, ell(A, p["jowl_c"], p["jowl"], S.rot(0, 12, 0)), .040)
        d = smin(d, ell(P, p["chin_c"], p["chin"]), .035)
        d = smin(d, tube(P, [(0, .03, -.09), (0, .036, -.16), p["neck_to"]], [p["neck_r"] * 1.1, p["neck_r"], p["neck_r"]]), .030)
        # cheekbones carry the bags
        d = smin(d, ell(A, (p["eye_c"][0] + .018, p["eye_c"][1] + .012 + (1 - p.get("cheek", 1.0)) * .03, p["eye_c"][2] - .050), (.036, .026, .022), S.rot(0, 20, 0)), .022)
        return d

    def skin(self, P):
        p = self.p
        A = S.absx(P)
        ex, ey, ez = p["eye_c"]
        d = self.bulk(P)
        # sockets first, then the brow roll hangs over them
        d = smax(d, -ell(A, (ex, ey - .022, ez + .002), (p["socket"], .036, p["socket"] * .92)), .020)
        d = smin(d, tube(A, [(.0, -.118, p["brow_z"] - .010), (ex * .9, ey - .020, p["brow_z"] + .004), (ex + .046, ey + .030, p["brow_z"] - .012)],
                         [p["brow_out"] * .8, p["brow_out"], p["brow_out"] * .55]), .020)
        # two heavy bags under each eye
        r = p["eye_r"]
        for k, (dz, rr) in enumerate(((-.88, .0085), (-1.28, .0075))):
            d = smin(d, tube(A, [(ex - r * .95, ey - .004, ez + r * (dz + .45)), (ex, ey - .030 + .006 * k, ez + r * dz), (ex + r * 1.05, ey + .006, ez + r * (dz + .5))],
                             [rr * .5, rr, rr * .5], sub=10), .013)
        # nose: a drooping bulb with wings
        d = smin(d, tube(P, p["nose"], p["nose_r"], sub=14), .017)
        tip = np.array(p["nose"][-1])
        nr = p["nose_r"][-1]
        d = smin(d, ball(A, tip + (nr * .72, nr * .42, -.002), nr * .60), .010)
        d = smax(d, -ell(A, tip + (nr * .42, -nr * .10, -nr * .92), (p["nostril"], p["nostril"] * 1.3, p["nostril"] * 1.5), S.rot(20, 18, 0)), .006)
        # lips are a roll around the slit, thicker below
        w = p["mouth_w"]
        xs = np.linspace(-1, 1, 9)
        for up, th in ((1, p["lip"]), (-1, p["lip"] * 1.35)):
            pts = []
            for u in xs:
                h = p["mouth_h"] * np.sqrt(max(1 - u * u, 0))
                y = self.front_y(u * w * 1.02, self.lipline(u * w) + up * (h + th * .6))
                pts.append((u * w * 1.02, y + th * .35, self.lipline(u * w) + up * (h + th * .55)))
            d = smin(d, tube(P, pts, [th * (.55 + .45 * np.sqrt(max(1 - abs(u) ** 3, 0))) for u in xs], sub=3), .010)
        # smile folds run from the nose to the jowls
        d = smax(d, -tube(A, [(.030, -.150, -.020), (.066, -.122, -.052), (.098, -.082, -.098)], [.002, .0055, .002]), .012)
        d = smax(d, -self.mouth_d(P), .007)
        d = self.ears(P, d)
        extra = p.get("skin_extra")
        return extra(self, P, d) if extra else d

    def front_y(self, x, z):
        """March to the face from the front; used to seat lips, teeth and seams."""
        y = np.linspace(-.24, .0, 241)
        Q = np.column_stack([np.full_like(y, x), y, np.full_like(y, z)]).astype(S.F)
        d = self.bulk(Q)
        i = np.argmax(d < 0)
        return float(y[i]) if (d < 0).any() else -.05

    def ears(self, P, d):
        p = self.p
        for s in (1, -1):
            Q = P if s > 0 else S.mirror(P)
            R = S.rot(0, p["ear_tilt"] * (1 if s > 0 else 1.5), p["ear_yaw"])
            c = np.array(p["ear_c"]) + (0, 0, 0 if s > 0 else .004)
            L = S.local(Q, c, R)
            rx, ry, rz = p["ear"]

            def ear(L=L, rx=rx, ry=ry, rz=rz, s=s):
                z0 = L[:, 2]
                wid = np.stack([L[:, 0], L[:, 1] * (1 - .28 * z0 / rz), z0], 1)
                e = ell(wid, (0, 0, 0), (rx, ry, rz))
                bowl = ell(wid, (rx * .95, .003, .004), (rx * .85, ry * .66, rz * .70))
                e = smax(e, -bowl, .006)
                e = smin(e, tube(L, [(rx * .3, -.018, .024), (rx * .35, .010, .020), (rx * .3, .014, -.012), (rx * .2, -.004, -.024)], [.0035, .0055, .0055, .003]), .006)
                if s < 0 and p["ear_notch"]:
                    e = smax(e, -cap(L, (-.03, ry * .86, rz * .52), (.03, ry * .86, rz * .52), .0125), .003)
                    e = smax(e, -cap(L, (-.03, ry * 1.02, rz * .22), (.03, ry * 1.02, rz * .22), .0085), .003)
                return e
            d = smin(d, S.culled(L, (-rx, -ry, -rz), (rx, ry, rz), .06, lambda Q, f=None: 0 * Q[:, 0]) + 1e3 if False else ear(), .014)
        return d

    # ------------------------------------------------------------ face parts
    def eyeball(self, P, s):
        return ball(P, self.eye[s], self.p["eye_r"])

    def lid(self, P, s, upper=True, gap=.0012, th=.0060):
        """Fleshy half shell around the eyeball; modelled closed to the equator, rotates on the eye centre."""
        r = self.p["eye_r"]
        Q = P - self.eye[s]
        l = S.ln(Q)
        shell = smax(l - (r + gap + th), (r + gap) - l, .002)
        sgn = 1 if upper else -1
        # rim thickened into a soft roll
        cut = -sgn * Q[:, 2] 
        d = smax(shell, cut, .003)
        rim = np.hypot(np.hypot(Q[:, 0], Q[:, 1]) - (r + gap + th * .55), Q[:, 2] - sgn * .003) - th * .62
        return smin(d, rim, .004)

    def teeth(self, P, specs):
        """specs: (x, up(+1)/down(-1), width, length, tilt, yaw offset)"""
        d = np.full(len(P), 1.0, dtype=S.F)
        p = self.p
        for x, up, w, l, tilt in specs:
            h = p["mouth_h"] * np.sqrt(max(1 - (x / p["mouth_w"]) ** 2, 0))
            z = self.lipline(x) + up * (h + .004)
            y = self.front_y(x, z) + .017
            yaw = np.degrees(np.arctan2(x, .11)) * .8
            R = S.rot(0, tilt, 0) @ S.rot(0, 0, yaw)
            L = S.local(P, (x, y, z - up * l * .28), R)
            taper = 1 - .22 * np.clip(-up * L[:, 2] / l, -.6, .8)
            L2 = np.stack([L[:, 0] / taper, L[:, 1] / taper, L[:, 2]], 1)
            d = np.minimum(d, S.rbox(L2, (0, 0, 0), (w * .5, w * .36, l * .72), w * .30))
        return d

    def tongue_pts(self, out=.0, side=.012, drop=.0):
        p = self.p
        z = p["mouth_z"] - p["mouth_h"] - .004
        yf = p["mouth_y"]
        return [(0, yf + .085, z - .002), (side * .4, yf + .035, z + .005), (side, yf - .012 - out * .4, z + .004), (side * 1.3, yf - .022 - out, z - .010 - drop)]

    def tongue(self, P, **kw):
        pts = self.tongue_pts(**kw)
        Q = P.copy()
        d = 1.0
        for dx in (-.013, 0, .013):
            d = smin(d, tube(Q, [(a + dx, b, c) for a, b, c in pts], [.011, .012, .012, .0095]), .012) if np.ndim(d) else tube(Q, [(a + dx, b, c) for a, b, c in pts], [.011, .012, .012, .0095])
        return smax(d, -tube(P, [(a, b - .002, c + .012) for a, b, c in pts], [.001, .003, .003, .001]), .006)

    def brow(self, P, s, lift=.0, tilt=0.0, r=.0125, length=.046):
        p = self.p
        ex, ey, ez = p["eye_c"]
        z = p["brow_z"] + .010 + lift
        a = np.array([s * (ex - length * .75), ey - .030, z - .004 - tilt])
        b = np.array([s * ex, ey - .036, z + .006])
        c = np.array([s * (ex + length * .85), ey - .004, z - .010 + tilt])
        d = tube(P, [a, b, c], [r * .75, r, r * .35])
        # combed clay grooves
        g = np.sin((P[:, 0] * s * 520) + P[:, 2] * 260) * .0011
        return d + g
