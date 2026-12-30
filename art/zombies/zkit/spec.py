"""What a character file has to provide: a list of Part and the joints they hang on."""
from dataclasses import dataclass, field
import numpy as np
from . import sdf as S


@dataclass
class Part:
    name: str
    f: object                 # sdf(P) -> d
    col: object               # colour(P) -> linear rgb
    lo: object
    hi: object
    tris: int
    W: object                 # weights(P) -> {joint: (n,)}
    rough: object = .6        # float or fn(P)
    metal: object = 0.0       # float or fn(P)
    glow: object = None       # fn(P) -> linear rgb
    bump: object = None       # fn(P) -> height in metres, fine detail only
    step: float = .0040
    density: float = 1.0
    node: str = "body"
    mat: str = "body"
    eps: float = .0016        # sampling width of the texel normal
    chart: object = None      # fn(centres, normals) -> int label per triangle, one uv island each
    uvs: dict = field(default_factory=dict)   # label -> texture density
    cavity: float = 1.0       # how much the creases darken


def chain(u, items, width=.03):
    """Partition of unity along a coordinate. items: [(joint, start), ...] in order; width scalar or per item."""
    out = {}
    n = len(items)
    w = [width] * n if np.isscalar(width) else width
    prev = np.ones(len(u), dtype=S.F)
    for i, (name, start) in enumerate(items):
        nxt = S.sstep(items[i + 1][1] - w[i + 1], items[i + 1][1] + w[i + 1], u) if i + 1 < n else 0.0
        cur = prev - np.minimum(nxt, prev)
        out[name] = out.get(name, 0) + cur
        prev = np.minimum(nxt, prev) if i + 1 < n else prev
    return out


def blendw(a, b, m):
    """a*(1-m) + b*m for weight dictionaries."""
    out = {}
    for k, v in a.items():
        out[k] = out.get(k, 0) + v * (1 - m)
    for k, v in b.items():
        out[k] = out.get(k, 0) + v * m
    return out


def rigid(name):
    return lambda P: {name: np.ones(len(P), dtype=S.F)}


def stitch(P, N, pts, pitch=.022, thread=.0058, length=.024, sub=5):
    """Doll seam along a curve on the surface: returns (groove 0..1, thread 0..1)."""
    c = S.spline(np.asarray(pts, dtype=float), sub)
    seg = np.diff(c, axis=0)
    L = np.linalg.norm(seg, axis=1)
    acc = np.concatenate([[0], np.cumsum(L)])
    best = np.full(len(P), 1e3, dtype=np.float64)
    arc = np.zeros(len(P))
    lat = np.zeros(len(P))
    lo, hi = c.min(0) - .05, c.max(0) + .05
    k = np.nonzero(np.all((P > lo) & (P < hi), axis=1))[0]
    if len(k):
        Q, M = P[k].astype(float), N[k].astype(float)
        b, a, l = best[k], arc[k], lat[k]
        for i in range(len(seg)):
            t = np.clip(((Q - c[i]) @ seg[i]) / max(L[i] ** 2, 1e-12), 0, 1)
            D = Q - c[i] - t[:, None] * seg[i]
            d = np.linalg.norm(D, axis=1)
            side = np.cross(seg[i] / max(L[i], 1e-9), M)
            m = d < b
            b = np.where(m, d, b)
            a = np.where(m, acc[i] + t * L[i], a)
            l = np.where(m, np.einsum("ij,ij->i", D, side), l)
        best[k], arc[k], lat[k] = b, a, l
    near = best < .03
    al = np.abs(lat)
    groove = np.exp(-(al / .0042) ** 2) * near
    n = max(1, round(acc[-1] / pitch))
    p = acc[-1] / n
    da = np.abs((arc / p) % 1.0 - .5) * p
    slant = np.abs(((arc + lat * .35) / p) % 1.0 - .5) * p
    th = S.sstep(thread * .62, thread * .36, slant) * S.sstep(length * .56, length * .44, al) * near
    ends = (arc > 1e-4) & (arc < acc[-1] - 1e-4)
    return (groove * ends).astype(S.F), (th * ends).astype(S.F)
