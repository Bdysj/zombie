"""Surface language shared by all zombies: clay skin, saggy cloth, doll stitches."""
import numpy as np
from . import sdf as S
from .sdf import cap, sstep, mix, ell
from .spec import stitch, chain
from . import rig as RG

SKIN, SKIN_WARM, SKIN_DARK = (.345, .300, .485), (.440, .265, .390), (.210, .160, .300)
CLOTH, ROSE, PLUM, INK = (.700, .610, .455), (.480, .135, .205), (.135, .052, .125), (.050, .080, .175)
FLUFF, BONE, AMBER = (.105, .130, .215), (.560, .470, .320), (.950, .420, .060)
COPPER, THREAD = (.392, .127, .042), (.330, .235, .420)


def col(c, n):
    return np.tile(np.array(c, dtype=S.F), (n, 1))


def blend(c, d, m):
    return c + (np.asarray(d, dtype=S.F) - c) * np.clip(m, 0, 1)[:, None]


def flat(c, amp=.10, fr=30):
    return lambda P: col(c, len(P)) * (1 + amp * S.fbm(P, fr, 2, 2))[:, None]


def box(c, r):
    c = np.asarray(c, dtype=float)
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return c - r, c + r


def crease(phase, sharp=2.2):
    """0 on the billow, 1 in the pinch; wide soft pillows between narrow folds."""
    return np.exp(-(np.sin(phase * .5) * sharp) ** 2)


def skin_colour(P, base=SKIN):
    c = col(base, len(P))
    c = blend(c, SKIN_WARM, .45 * sstep(-.1, .7, S.fbm(P, 9, 3, 3)))
    return blend(c, SKIN_DARK, .22 * sstep(.15, .75, S.fbm(P, 16, 3, 9)))


def cloth(P, a, b, mask, seed=1, dirt=.16):
    c = blend(col(a, len(P)), b, mask)
    c = c * (1 + .12 * S.fbm(P, 6, 2, 11 + seed))[:, None]
    return blend(c, (.170, .110, .095), dirt * sstep(.35, .85, S.fbm(P, 9, 2, 21 + seed)))


def stripes(phase, w=.42):
    f = np.abs(phase % 1.0 - .5) * 2
    return sstep(w + .07, w - .07, f)


def hearts(u, v, size=.36):
    """Staggered hearts on a unit grid."""
    row = np.floor(v)
    x = ((u + .5 * (row % 2)) % 1.0 - .5) / size
    y = (v % 1.0 - .5) / size + .10
    k = (x * x + y * y - .62) ** 3 - x * x * y ** 3 * 1.1
    return sstep(.05, -.05, k)


_memo = {}


def seams(tag, f, lines, **kw):
    """Memoised stitch masks (groove, thread) for all curves of one part, seated on its surface."""
    def run(P):
        key = (tag, len(P), float(P[0, 0]), float(P[-1, 2]), float(P[len(P) // 2, 1]))
        if _memo.get("key") != key:
            N = np.zeros_like(P)
            g, h = np.zeros(len(P), dtype=S.F), np.zeros(len(P), dtype=S.F)
            for pts in lines:
                c = S.project(f, S.spline(np.asarray(pts, float), 6).astype(S.F), 8, limit=.03)
                near = np.all((P > c.min(0) - .04) & (P < c.max(0) + .04), axis=1)
                if near.any():
                    N[near] = S.normals(f, P[near], .004)
                    a, b = stitch(P, N, c, sub=2, **kw)
                    g, h = np.maximum(g, a), np.maximum(h, b)
            _memo.update(key=key, val=(g, h))
        return _memo["val"]
    return run


def sewn(colour, seam, patch=None):
    def f(P):
        g, h = seam(P)
        c = colour(P)
        if patch is not None:
            c = blend(c, patch[1](P), patch[0](P))
        return blend(blend(c, (.060, .030, .060), .75 * g), THREAD, h)
    return f


def sewn_kw(seam):
    def bump(P):
        g, h = seam(P)
        return .0026 * h - .0022 * g
    return dict(bump=bump, glow=lambda P: np.array(THREAD, dtype=S.F)[None] * (.9 * seam(P)[1])[:, None])


def amber(centre, s, look=(-.05, -1, -.10), pupil=.27):
    """Glowing iris without any white: dark rim, bright ring, small tired pupil."""
    def f(P):
        Q = P - np.asarray(centre, dtype=S.F)
        n = Q / np.maximum(S.ln(Q), 1e-6)[:, None]
        v = S.V(look[0] * s, look[1], look[2])
        a = np.arccos(np.clip(n @ (v / np.linalg.norm(v)), -1, 1))
        ray = .5 + .5 * S.noise(np.column_stack([np.arctan2(n[:, 0], n[:, 2]) * 5, a * 2, a * 0]), 1.6, 3)
        c = col(AMBER, len(P)) * (.55 + .55 * ray)[:, None]
        c = blend(c, (1.0, .72, .20), .7 * sstep(.62, .25, a))
        c = blend(c, (.230, .050, .020), sstep(.62, 1.05, a))
        return blend(c, (.020, .006, .012), sstep(pupil + .03, pupil - .03, a))
    return f


def hand_weights(B, s):
    """Forearm, palm and two bones per digit; pass a function of raw points."""
    n = "L" if s > 0 else "R"
    J = B.J

    def f(P):
        Q = B.side(P, s)
        k = B.p["hand_s"]
        K = S.local(Q, J["wrist.L"], B.hand_R)
        out = chain(K[:, 2], [("foarm." + n, -9), ("hand." + n, .004)], .024)
        best, who = np.full(len(P), 9., dtype=S.F), np.full(len(P), -1)
        for i, d in enumerate(RG.DIGITS):
            a, b, c = B.digits[d]
            e = np.minimum(cap(K, a, b, .010 * k), cap(K, b, c, .010 * k))
            m = e < best
            best, who = np.where(m, e, best), np.where(m, i, who)
        for i, d in enumerate(RG.DIGITS):
            a, b, c = (np.asarray(q) for q in B.digits[d])
            da, db = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
            w1 = sstep(-.008 * k, .009 * k, (K - a.astype(S.F)) @ da.astype(S.F)) * sstep(.010 * k, .003 * k, best) * (who == i)
            w2 = sstep(-.0065 * k, .0065 * k, (K - b.astype(S.F)) @ ((da + db) / 2).astype(S.F)) * w1
            for key in list(out):
                if key.startswith(("hand", "foarm")):
                    out[key] = out[key] * (1 - w1)
            out[d + "1." + n], out[d + "2." + n] = w1 - w2, w2
        return out
    return f


def hand_colour(B, s, base=SKIN):
    def f(P):
        Q = B.side(P, s)
        c = skin_colour(P, base)
        kn = np.zeros(len(P), dtype=S.F)
        r = .013 * B.p["hand_s"]
        for d in B.digits:
            kn = np.maximum(kn, sstep(r, r * .3, S.ln(Q - B.J[d + "2.L"].astype(S.F))))
            kn = np.maximum(kn, .8 * sstep(r * 1.1, r * .3, S.ln(Q - B.J[d + "1.L"].astype(S.F))))
        c = blend(c, (.400, .185, .270), .55 * kn)
        return blend(c, (.110, .070, .100), .85 * B.nails(Q))
    return f


def head_weights(O, hs, H):
    def f(P):
        Q = (P - O.astype(S.F)) / S.F(hs)
        x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
        wd = .004 + .046 * sstep(.72, 1.45, np.abs(x) / H.p["mouth_w"])
        jaw = sstep(-1, 1, (H.lipline(x) - z) / wd) * sstep(.045, -.045, y)
        zz = z + 1.25 * np.maximum(-y, 0)
        nk = sstep(-.085, -.150, zz)
        ch = sstep(-.150, -.215, zz) * .7
        jaw = jaw * (1 - nk)
        return {"jaw": jaw, "neck": nk * (1 - ch), "chest": nk * ch, "head": (1 - jaw) * (1 - nk)}
    return f


def ch_head(O, hs, H):
    def f(P, N):
        Q = (P - O.astype(S.F)) / S.F(hs)
        ex, ey, ez = H.p["ear_c"]
        lab = np.where(Q[:, 1] < .005 + .25 * np.abs(Q[:, 0]), 0, 1)
        ear = (np.abs(Q[:, 0]) > ex - .016) & (np.abs(Q[:, 1] - ey) < .056) & (np.abs(Q[:, 2] - ez) < .078)
        lab = np.where(ear, 2 + (N[:, 1] > .1), lab)
        return np.where((H.mouth_d(Q, .0005) < .0012) & (Q[:, 1] > H.p["mouth_y"] - .008), 4 + (Q[:, 2] < H.lipline(Q[:, 0])), lab)
    return f


def ch_hand(B, s):
    return lambda P, N: ((N * (s, 1, 1)) @ B.hand_R[:, 1] > 0).astype(int)


def ch_shell(c):
    return lambda P, N: (np.einsum("ij,ij->i", P - np.asarray(c), N) > 0).astype(int)


def ch_sole(P, N):
    return (N[:, 2] < -.45).astype(int)
