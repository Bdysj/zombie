"""Pose-to-pose animation with IK limbs and spring overlap. glTF axes: x = character left, y up, z front.

A Take holds one array per channel, one row per frame at 30 fps. Keys are (frame, value[, ease]); ease is how the
motion ARRIVES at that key: s smooth, l linear, i accelerating (blows), o decelerating (settling), b overshoot, h hold.
"""
import numpy as np
from artkit.glb import qmul, qinv, qnorm, qaxis, qrot, qfrommat, qfromto, qslerp
from .rig import gl, DIGITS


def euler(e):
    """(n,3) degrees nod x, turn y, tilt z -> quaternions; tilt first, then nod, then turn."""
    e = np.radians(np.atleast_2d(np.asarray(e, float))) / 2
    z = np.zeros(len(e))
    qx = np.stack([np.sin(e[:, 0]), z, z, np.cos(e[:, 0])], 1)
    qy = np.stack([z, np.sin(e[:, 1]), z, np.cos(e[:, 1])], 1)
    qz = np.stack([z, z, np.sin(e[:, 2]), np.cos(e[:, 2])], 1)
    return qmul(qy, qmul(qx, qz))


def ease(t, k):
    if k == "l":
        return t
    if k == "i":
        return t ** 2.4
    if k == "o":
        return 1 - (1 - t) ** 2.4
    if k == "b":
        c = 1.9
        return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2
    if k == "h":
        return (t >= 1).astype(float)
    return t * t * (3 - 2 * t)


def basis(d, u):
    d = d / max(np.linalg.norm(d), 1e-9)
    s = np.cross(u, d)
    l = np.linalg.norm(s)
    if l < 1e-6:
        s = np.cross((.1, .2, 1.0), d)
        l = np.linalg.norm(s)
    s = s / l
    return np.stack([s, np.cross(d, s), d], 1)


class Rig:
    def __init__(self, jointlist, B, springs=(), second=None):
        self.second = second              # where the left hand grips the prop held in the right one
        self.joints = [(n, p, gl(x)) for n, p, x in jointlist]
        # solved below the pelvis, exported below the unanimated "aim" joint, so the game can turn the upper body
        i = [j[0] for j in self.joints].index("spine")
        self.joints[i] = ("spine", "aim", self.joints[i][2])
        self.joints.insert(1, ("aim", "root", np.zeros(3)))
        self.names = [j[0] for j in self.joints]
        self.pos = {n: x for n, p, x in self.joints}
        self.par = {n: p for n, p, x in self.joints}
        self.par["spine"] = "hips"
        self.springs = springs
        assert len(self.names) == len(set(self.names)) and len(self.names) <= 64, len(self.names)
        self.hand = {}
        for n, s in (("L", 1), ("R", -1)):
            m = np.array([s, 1, 1])
            u, nn, d = (gl(B.hand_R[:, i] * m) for i in range(3))
            self.hand[n] = (u, nn, d)


DEFAULTS = {"grip": 1, "spread": 1, "jaw": 1, "lid": 1}


class Take:
    def __init__(self, rig, n, loop=False, section=None, base=None):
        self.rig, self.n, self.loop, self.section = rig, n, loop, section
        self.c = {}
        self.base = base or {}
        self.f = np.arange(n + 1, dtype=float)
        self.warp = None                # ([old frames], [new frames]): retimes every key of the take
        self.hooks = {}                 # joint -> (fn(P, R) -> world position, world rotation; weight per frame)

    def width(self, ch):
        return 1 if ch.split(".")[0] in ("jaw", "lid", "grip", "world", "spread", "couple", "slide", "stretch", "phi", "side", "psi", "square") else 3

    def get(self, ch):
        if ch not in self.c:
            w = self.width(ch)
            v = np.asarray(self.base.get(ch, np.zeros(w)), float).reshape(-1)
            self.c[ch] = np.tile(v, (self.n + 1, 1))
        return self.c[ch]

    def key(self, ch, *keys, rel=False):
        """Absolute keys; None as value means the base pose. rel adds the keys on top of the base pose."""
        b = np.asarray(self.base.get(ch, np.zeros(self.width(ch))), float).reshape(-1)
        ks = []
        for k in keys:
            v = b if k[1] is None else np.asarray(k[1], float).reshape(-1) + (b if rel else 0)
            ks.append((float(k[0]) if self.warp is None else float(np.interp(k[0], *self.warp)), v, k[2] if len(k) > 2 else "s"))
        ks.sort(key=lambda k: k[0])
        if self.loop:
            a, z = ks[0], ks[-1]
            if a[0] > 0:
                ks = [(z[0] - self.n, z[1], "s")] + ks
            if z[0] < self.n:
                ks = ks + [(a[0] + self.n, a[1], a[2])]
        out = np.zeros((self.n + 1, len(b)))
        f = self.f
        out[:] = ks[0][1]
        for (fa, va, _), (fb, vb, e) in zip(ks, ks[1:]):
            m = (f >= fa) & (f <= fb)
            t = ease((f[m] - fa) / max(fb - fa, 1e-9), e)[:, None]
            out[m] = va + (vb - va) * t
        out[f > ks[-1][0]] = ks[-1][1]
        self.c[ch] = out
        return self

    def add(self, ch, fn):
        """fn(frame array) -> (n,) or (n,k) added on top."""
        a = np.asarray(fn(self.f), float)
        self.c[ch] = self.get(ch) + (a if a.ndim == 2 else a[:, None])
        return self

    def wave(self, ch, amp, cycles=1, phase=0.0):
        w = np.sin(2 * np.pi * (self.f / self.n * cycles + phase))[:, None]
        self.c[ch] = self.get(ch) + np.asarray(amp, float) * w
        return self

    def turn(self, j, axis, *keys):
        """Rotation of an extra joint about one fixed axis (degrees)."""
        self.key("side", *keys)
        self.c[j + ".q"] = np.stack([qaxis(axis, a) for a in self.c.pop("side")[:, 0]])
        return self

    def gait(self, s, start, swing, front, speed, lift, yaw=0.0, toe=18.0, heel=-16.0, drag=0.0, side=0.0):
        """Foot cycle for a walk on the spot. The planted foot travels back at `speed` metres per frame."""
        n = self.n
        t = (self.f - start) % n
        stance = n - swing
        back = front - speed * stance
        u = np.clip(t / swing, 0, 1)
        sw = t < swing
        z = np.where(sw, back + (front - back) * (u * u * (3 - 2 * u)), front - speed * (t - swing))
        y = np.where(sw, lift * np.sin(np.pi * u ** .8) ** 1.3, 0)
        k = np.clip((t - swing) / 4, 0, 1)
        pre = np.clip((t - (n - 5)) / 5, 0, 1)
        p = np.where(sw, toe * (1 - u) ** 1.5 * (1 - drag) + drag * toe * (1 - u ** 4) + heel * u ** 3, heel * (1 - k) + toe * pre * pre)
        x = np.where(sw, side * np.sin(np.pi * u), 0)
        self.c["foot." + s] = np.stack([x, y, z], 1) + np.asarray(self.base.get("foot." + s, (0, 0, 0)), float) * (1, 1, 0)
        self.c["foot." + s + ".r"] = np.stack([p, 0 * p + yaw, 0 * p], 1)
        return self

    # ---------------------------------------------------------------- solve
    def close_section(self):
        """The repeating part must end exactly as it began: spread any leftover over the loop, let it fade afterwards."""
        a, b = self.section
        for ch, c in self.c.items():
            d = c[b] - c[a]
            if ch == "root.r" and np.allclose(d % 360, 0):
                continue
            if np.abs(d).max() < 1e-9 or ch.endswith(".q"):
                continue
            c = c.copy()
            c[a:b + 1] -= d * np.linspace(0, 1, b - a + 1)[:, None]
            m = min(8, self.n - b)
            c[b + 1:b + 1 + m] -= d * (1 - np.arange(1, m + 1) / (m + 1))[:, None]
            self.c[ch] = c

    def solve(self):
        if self.section:
            self.close_section()
        rig, n = self.rig, self.n + 1
        g = self.get
        P, R = {}, {}                     # world position and rotation per frame
        L = {j: {"T": None, "R": None, "S": None} for j in rig.names}
        rest = rig.pos

        def put(j, local, offset=None):
            p = rig.par[j]
            o = rest[j] - (rest[p] if p else 0)
            t = np.tile(o, (n, 1)) + (0 if offset is None else offset)
            if p is None:
                P[j], R[j] = t, qnorm(local)
            else:
                P[j], R[j] = P[p] + qrot(R[p], t), qnorm(qmul(R[p], local))
            L[j]["R"] = qnorm(local)
            if offset is not None:
                L[j]["T"] = t

        put("root", euler(g("root.r")), g("root.t"))
        put("aim", euler(np.zeros((n, 3))))
        put("hips", euler(g("hips.r")), g("hips.t"))
        for j in ("spine", "chest", "neck", "head"):
            put(j, euler(g(j + ".r")), g(j + ".t"))
        put("jaw", euler(np.pad(g("jaw"), ((0, 0), (0, 2)))), g("jaw.t") if "jaw.t" in self.c else None)
        if "belly" in rig.pos:
            put("belly", euler(g("belly.r")), g("belly.t"))
            L["belly"]["S"] = 1 + g("belly.s")
        for s in ("L", "R"):
            if "eye." + s in rest:
                put("eye." + s, euler(g("look")))
                put("lid." + s, euler(np.pad(g("lid." + s), ((0, 0), (0, 2)))))
                b = g("brow." + s)              # (lift in cm, tilt, unused)
                off = np.zeros((n, 3))
                off[:, 1] = b[:, 0] * .01
                put("brow." + s, euler(np.stack([0 * b[:, 1], 0 * b[:, 1], b[:, 1]], 1)), off)
        for s, sg in (("L", 1.0), ("R", -1.0)):
            self._leg(P, R, L, s, sg, put)
        # the right arm first: a second hand can be coupled to what the first one holds
        for s, sg in (("R", -1.0), ("L", 1.0)):
            put("clav." + s, euler(g("clav." + s)))
            self._arm(P, R, L, s, sg, put)
        for j in rig.names:
            sprung = {b for c in rig.springs for b in c["bones"]}
            if j not in P and j not in sprung and rig.par[j] not in sprung:
                ch = j + ".r"
                if j in self.hooks:             # prop taken over by something else than its parent
                    fn, w = self.hooks[j]
                    p, q = fn(P, R)
                    par = rig.par[j]
                    p0 = P[par] + qrot(R[par], rest[j] - rest[par])
                    p = p0 * (1 - w[:, None]) + p * w[:, None]
                    q = np.stack([qslerp(a, b, float(c)) for a, b, c in zip(R[par], q, w)])
                    inv = qinv(R[par])
                    put(j, qnorm(qmul(inv, q)), qrot(inv, p - P[par]) - (rest[j] - rest[par]))
                    continue
                if j in ("howdah", "bed"):      # a load on the body stays half upright when he bends over
                    H, on = self._heading(R), rig.par[j]
                    rel = qmul(qinv(H), R[on])
                    keep = np.stack([qslerp(np.array([0, 0, 0, 1.0]), q, self.base.get(j + ".follow", .38)) for q in rel])
                    put(j, qmul(qinv(R[on]), qmul(H, keep)))
                    continue
                put(j, self.c[j + ".q"] if j + ".q" in self.c else euler(g(ch)), g(j + ".t") if j + ".t" in self.c or j + ".t" in self.base else None)
                if j + ".s" in self.c:
                    L[j]["S"] = 1 + g(j + ".s")
        self._springs(P, R, L)
        for c in rig.springs:                  # world pose of the springs, then whatever hangs on them
            for b in c["bones"]:
                put(b, L[b]["R"])
        for j in rig.names:
            if j not in P:
                put(j, euler(g(j + ".r")))
        inv = qinv(R["root"])
        L["spine"]["T"], L["spine"]["R"] = qrot(inv, P["spine"] - P["root"]), qnorm(qmul(inv, R["spine"]))
        L["aim"]["R"] = None
        self.P, self.R = P, R
        return {j: {k: v for k, v in d.items() if v is not None} for j, d in L.items()}

    def _two_bone(self, A, T, pole, l1, l2):
        n = len(A)
        D = T - A
        d = np.linalg.norm(D, axis=1)
        l1, l2 = np.broadcast_to(l1, d.shape), np.broadcast_to(l2, d.shape)
        mx = (l1 + l2) * .9985
        # soft limit so that a straightening limb does not pop
        soft = (l1 + l2) * .04
        k = d > mx - soft
        d2 = np.where(k, mx - soft * np.exp(-(d - (mx - soft)) / soft), d)
        d2 = np.maximum(d2, np.abs(l1 - l2) * 1.02 + 1e-4)
        u = D / np.maximum(d, 1e-9)[:, None]
        E = A + u * d2[:, None]
        a = (l1 * l1 - l2 * l2 + d2 * d2) / (2 * d2)
        h = np.sqrt(np.maximum(l1 * l1 - a * a, 0))
        q = pole - u * np.einsum("ij,ij->i", pole, u)[:, None]
        q /= np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]
        return A + u * a[:, None] + q * h[:, None], E, q

    def _limb(self, P, R, put, names, T, pole, rpole, stretch=None):
        a, b, c = names
        rest = self.rig.pos
        A = P[self.rig.par[a]] + qrot(R[self.rig.par[a]], rest[a] - rest[self.rig.par[a]])
        k = 1.0 if stretch is None else 1 + stretch
        l1, l2 = np.linalg.norm(rest[b] - rest[a]) * k, np.linalg.norm(rest[c] - rest[b]) * k
        K, E, q = self._two_bone(A, T, pole, l1, l2)
        for j, p0, p1, r0, r1 in ((a, A, K, rest[a], rest[b]), (b, K, E, rest[b], rest[c])):
            Br = basis(r1 - r0, rpole)
            W = np.stack([qfrommat(basis(y - x, w) @ Br.T) for x, y, w in zip(p0, p1, q)])
            put(j, qmul(qinv(R[self.rig.par[j]]), W), None if stretch is None or j == a else (rest[b] - rest[a]) * stretch[:, None])

    def _heading(self, R):
        """Root orientation plus the turn of the chest, without its nod and tilt: arms are aimed in this space."""
        f = qrot(qmul(qinv(R["root"]), R["chest"]), np.tile([0, 0, 1.0], (self.n + 1, 1)))
        y = np.degrees(np.unwrap(np.arctan2(f[:, 0], f[:, 2])))
        y = y * (1 - self.get("square")[:, 0])          # 1: arms are aimed straight ahead whatever the chest does
        return qmul(R["root"], euler(np.stack([0 * y, y, 0 * y], 1)))

    def _arm(self, P, R, L, s, sg, put):
        rig, rest = self.rig, self.rig.pos
        n = self.n + 1
        names = ("uparm." + s, "foarm." + s, "hand." + s)
        # target: offset from the shoulder in chest space, or world position when world.<s> is 1
        w = self.get("world." + s)
        cl = "clav." + s
        sh = P[cl] + qrot(R[cl], rest["uparm." + s] - rest[cl])
        H = self._heading(R)
        T = (sh + qrot(H, self.get("hand." + s))) * (1 - w) + self.get("reach." + s) * w
        pole = qrot(H, self.get("elbow." + s))
        cp = self.get("couple") if s == "L" and rig.second else None
        if cp is not None:
            rh = R["hand.R"]
            g2 = P["hand.R"] + qrot(rh, rig.second["pos"] - rest["hand.R"] + rig.second["axis"] * self.get("slide"))
            T = T * (1 - cp) + g2 * cp
        rp = rest[names[1]] - (rest[names[0]] + rest[names[2]]) / 2
        st = self.get("stretch." + s)[:, 0] if "stretch." + s in self.c else None
        self._limb(P, R, put, names, T, pole, rp, st)
        u, nn, d = rig.hand[s]
        fd, fn = self.get("fing." + s), self.get("palm." + s)
        Br = basis(d, nn)
        loc = np.stack([qfrommat(basis(a, b) @ Br.T) for a, b in zip(fd, fn)])
        W = qmul(H, loc)
        if cp is not None:
            q2 = qmul(R["hand.R"], rig.second["rot"])
            W = np.stack([qslerp(a, b, float(c)) for a, b, c in zip(W, q2, cp[:, 0])])
        put("hand." + s, qmul(qinv(R["foarm." + s]), W), None if st is None else (rest["hand." + s] - rest["foarm." + s]) * st[:, None])
        grip, spread = self.get("grip." + s)[:, 0], self.get("spread." + s)
        ax = np.cross(d, nn)
        for k, name in enumerate(DIGITS):
            a = rest[name + "2." + s] - rest[name + "1." + s]
            a = a / np.linalg.norm(a)
            if name == "thumb":
                cu = np.cross(a, nn * .8 - u * .8)
                cu /= np.linalg.norm(cu)
                ang = (34 * grip, 46 * grip)
            else:
                cu = ax
                lag = (0, .06, .12)[k]
                ang = (62 * (grip + lag * np.minimum(grip, 1)), 84 * grip)
            fan = (1, 0, -1, 1.2)[k] * spread[:, 0]
            q1 = np.stack([qaxis(cu, x) for x in ang[0]])
            q1 = qmul(np.stack([qaxis(np.cross(d, u), x) for x in fan]), q1)
            put(name + "1." + s, q1)
            put(name + "2." + s, np.stack([qaxis(cu, x) for x in ang[1]]))

    def _leg(self, P, R, L, s, sg, put):
        rig, rest = self.rig, self.rig.pos
        names = ("thigh." + s, "shin." + s, "foot." + s)
        F = self.get("foot." + s)                      # offset of the ankle from rest, world
        fr = euler(self.get("foot." + s + ".r"))
        # pivot the foot on the sole instead of the ankle: heel for negative pitch, ball for positive
        ang = self.get("foot." + s + ".r")
        ank, ball = rest[names[2]], rest["toe." + s]
        up = np.maximum(ang[:, 0], 0)
        piv = np.where(ang[:, :1] > 0, np.array([[0, 0, ball[2]]]), np.array([[0, 0, ank[2] - .045]]))
        arm = np.array([[0, ank[1], ank[2]]]) - piv
        off = qrot(euler(np.stack([ang[:, 0], 0 * up, 0 * up], 1)), arm) - arm
        yw = euler(np.stack([0 * up, ang[:, 1], 0 * up], 1))
        T = ank + F + qrot(yw, off)
        T = qrot(R["root"], T) + P["root"]
        W = qmul(R["root"], fr)
        yaw = self.get("foot." + s + ".r")[:, 1]
        pole = qrot(R["root"], np.stack([np.sin(np.radians(yaw * .6)) + .10 * sg, 0 * yaw, np.ones_like(yaw)], 1) + self.get("knee." + s))
        self._limb(P, R, put, names, T, pole, np.array([.10 * sg, 0, 1.0]))
        put("foot." + s, qmul(qinv(R["shin." + s]), W))
        flat = np.clip(1 - F[:, 1] / .05, 0, 1)
        put("toe." + s, euler(self.get("toe." + s) + np.stack([-up * flat, 0 * up, 0 * up], 1)))

    # ---------------------------------------------------------------- springs
    def _springs(self, P, R, L):
        rig, rest, n = self.rig, self.rig.pos, self.n + 1
        if self.loop:
            order = np.concatenate([np.arange(self.n)] * 4 + [[0]])
            keep = np.arange(3 * self.n, 4 * self.n + 1)
        elif self.section:
            a, b = self.section
            order = np.concatenate([np.arange(a), np.arange(a, b), np.arange(a, b), np.arange(a, b), np.arange(b, n)])
            keep = np.concatenate([np.arange(a), a + 2 * (b - a) + np.arange(b - a), a + 3 * (b - a) + np.arange(n - b)])
        else:
            order = np.concatenate([np.zeros(12, int), np.arange(n)])
            keep = 12 + np.arange(n)
        for ch in rig.springs:
            bones, k, damp, grav = ch["bones"], ch.get("k", .22), ch.get("damp", .72), np.array(ch.get("g", (0, -.004, 0)), float)
            tips = [np.asarray(ch["tips"][i], float) for i in range(len(bones))]
            anchor = rig.par[bones[0]]
            lim = np.radians(ch.get("limit", 60))
            pos = vel = None
            res = {b: np.zeros((len(order), 4)) for b in bones}
            for i, f in enumerate(order):
                pp, pr = P[anchor][f], R[anchor][f]
                org = pp + qrot(pr, rest[bones[0]] - rest[anchor])
                if pos is None:
                    pos, vel, o, r = [], [], org, pr
                    for b, t in zip(bones, tips):
                        e = o + qrot(r, t - rest[b])
                        pos.append(e); vel.append(np.zeros(3)); o = e
                o, r = org, pr
                for j, (b, t) in enumerate(zip(bones, tips)):
                    v0 = t - rest[b]
                    ln = np.linalg.norm(v0)
                    goal = o + qrot(r, v0)
                    for sub in range(2):            # two substeps keep fast blows stable
                        vel[j] = (vel[j] + (goal - pos[j]) * k * .5 + grav * .5) * damp ** .5
                        pos[j] = pos[j] + vel[j] * .5
                    dv = pos[j] - o
                    dv = dv / max(np.linalg.norm(dv), 1e-9)
                    gd = (goal - o) / ln
                    c = float(np.clip(dv @ gd, -1, 1))
                    an = np.arccos(c)
                    if an > lim:
                        q = qslerp(np.array([0, 0, 0, 1.0]), qfromto(gd, dv), lim / an)
                        dv = qrot(q, gd)
                        vel[j] *= .5
                    if "ball" in ch:                 # keep the tail outside the head
                        bj, bc, br = ch["ball"]
                        cen = P[bj][f] + qrot(R[bj][f], np.asarray(bc) - rest[bj])
                        e = o + dv * ln - cen
                        l = np.linalg.norm(e)
                        if l < br:
                            dv = cen + e / max(l, 1e-9) * br - o
                            dv /= max(np.linalg.norm(dv), 1e-9)
                    pos[j] = o + dv * ln
                    floor = ch.get("floor")
                    if floor is not None and pos[j][1] < floor:
                        pos[j][1] = floor
                        dv = (pos[j] - o) / max(np.linalg.norm(pos[j] - o), 1e-9)
                    q = qfromto(gd, dv)
                    nr = qmul(q, r)
                    res[b][i] = qmul(qinv(r), nr)
                    o, r = o + dv * ln, qnorm(nr)
            for b in bones:
                a = res[b][keep]
                for i in range(1, len(a)):
                    if a[i] @ a[i - 1] < 0:
                        a[i] *= -1
                if self.loop:
                    a[-1] = a[0]
                if self.section:
                    s0, s1 = self.section
                    # intro hands over to the settled loop; the loop closes on itself
                    tgt = a[s1].copy()
                    for m, w in ((s1, None),):
                        for i in range(8):
                            t = (i + 1) / 8
                            a[s1 - 8 + i + 1] = qslerp(a[s1 - 8 + i + 1], a[s0], t * t * (3 - 2 * t))
                        for i in range(8):
                            t = 1 - (i + 1) / 8
                            a[s0 - 1 - i] = qslerp(a[s0 - 1 - i], a[s0], t * t * .8)
                        for i in range(6):
                            t = 1 - (i + 1) / 6
                            a[s1 + 1 + i] = qslerp(a[s1 + 1 + i], a[s0], t * t)
                for x, y in getattr(self, "loops", ()):      # settled end pose at both ends of every repeating stretch
                    tgt = a[y].copy()
                    m = min(6, (y - x) // 2)
                    for i in range(m + 1):
                        w = 1 - i / m
                        w = w * w * (3 - 2 * w)
                        a[x + i] = qslerp(a[x + i], tgt, w)
                        if x - i >= 0 and i:
                            a[x - i] = qslerp(a[x - i], tgt, w)
                L[b]["R"] = qnorm(a)


def clip(take, name, loop, hits=(), ground=None):
    """ground=(first, last): the exporter sets the lowest vertex exactly on the floor in these frames."""
    return dict(ground=ground, length=take.n / 30, loop=loop, hits=[int(h) for h in hits], section=take.section, tracks=take.solve())


def merge(base, **kw):
    out = dict(base)
    for k, v in kw.items():
        out[k.replace("_", ".")] = v
    return out
