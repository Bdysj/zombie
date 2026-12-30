"""Signed-distance sculpting on point sets.

Every shape is a function f(P) -> d for P of shape (N,3), metres, Blender axes:
x = character left, -y = character front, z = up. Negative is inside.
The same function drives meshing, vertex normals, texel normals and skin weights,
so the low mesh, the texture and the rig always agree with each other.
"""
import numpy as np

F = np.float32


def V(*a):
    return np.array(a, dtype=F)


def ln(a):
    return np.sqrt(np.einsum("ij,ij->i", a, a))


def clamp01(x):
    return np.clip(x, 0.0, 1.0)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return a + (b - a) * t


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def union(k, *ds):
    out = ds[0]
    for d in ds[1:]:
        out = smin(out, d, k)
    return out


def rot(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix Rz*Ry*Rx, degrees."""
    rx, ry, rz = np.radians([rx, ry, rz])
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


def local(P, c, R=None):
    Q = P - np.asarray(c, dtype=F)
    return Q if R is None else Q @ np.asarray(R, dtype=F)


def mirror(P):
    Q = P.copy()
    Q[:, 0] = -Q[:, 0]
    return Q


def absx(P):
    Q = P.copy()
    Q[:, 0] = np.abs(Q[:, 0])
    return Q


# ---------------------------------------------------------------- primitives
def ell(P, c, r, R=None):
    Q = local(P, c, R)
    r = np.asarray(r, dtype=F)
    k0 = ln(Q / r)
    k1 = ln(Q / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def ball(P, c, r):
    return ln(P - np.asarray(c, dtype=F)) - r


def cap(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a = np.asarray(a, dtype=F)
    b = np.asarray(b, dtype=F)
    ab = b - a
    t = np.clip(((P - a) @ ab) / max(float(ab @ ab), 1e-12), 0.0, 1.0)
    return ln(P - a - t[:, None] * ab) - (ra + (rb - ra) * t)


def rbox(P, c, half, r, R=None):
    Q = np.abs(local(P, c, R)) - (np.asarray(half, dtype=F) - r)
    return ln(np.maximum(Q, 0.0)) + np.minimum(Q.max(axis=1), 0.0) - r


def torus(P, c, R1, r, R=None, squash=1.0):
    """Ring around the local z axis."""
    Q = local(P, c, R)
    q = np.hypot(Q[:, 0], Q[:, 1]) - R1
    return np.hypot(q, Q[:, 2] / squash) - r


def half(P, p, n):
    """Half space: negative on the side opposite to n."""
    n = np.asarray(n, dtype=F)
    n = n / np.linalg.norm(n)
    return (P - np.asarray(p, dtype=F)) @ n


def spline(pts, sub=6):
    """Catmull-Rom through pts, returns samples (any number of columns)."""
    p = np.asarray(pts, dtype=np.float64)
    if len(p) < 3:
        t = np.linspace(0, 1, sub + 1)[:, None]
        return p[0] * (1 - t) + p[-1] * t
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(q) - 2):
        for s in range(sub):
            t = s / sub
            out.append(0.5 * ((2 * q[i]) + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t
                              + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3))
    out.append(q[-2])
    return np.array(out)


def culled(P, lo, hi, margin, fn):
    """Evaluate fn only near its bounding box; elsewhere return a safe lower bound."""
    lo = np.asarray(lo, dtype=F)
    hi = np.asarray(hi, dtype=F)
    gap = np.maximum(np.maximum(lo - P, P - hi), 0.0)
    out = ln(gap)
    near = out < margin
    if near.any():
        out[near] = fn(P[near])
    return out


def tube(P, pts, radii, sub=6, margin=0.05, want_t=False):
    """Tapered tube along a smooth curve. radii has one value per control point."""
    pr = np.column_stack([np.asarray(pts, dtype=np.float64), np.asarray(radii, dtype=np.float64)])
    s = spline(pr, sub)
    c, r = s[:, :3].astype(F), np.maximum(s[:, 3], 1e-4).astype(F)
    rm = float(r.max())
    tt = np.zeros(len(P), dtype=F)

    def inner(Q):
        best = np.full(len(Q), 1e3, dtype=F)
        bt = np.zeros(len(Q), dtype=F)
        n = len(c) - 1
        for i in range(n):
            ab = c[i + 1] - c[i]
            t = np.clip(((Q - c[i]) @ ab) / max(float(ab @ ab), 1e-12), 0.0, 1.0)
            d = ln(Q - c[i] - t[:, None] * ab) - (r[i] + (r[i + 1] - r[i]) * t)
            m = d < best
            best = np.where(m, d, best)
            if want_t:
                bt = np.where(m, (i + t) / n, bt)
        inner.t = bt
        return best

    lo, hi = c.min(0) - rm, c.max(0) + rm
    if not want_t:
        return culled(P, lo, hi, margin, inner)
    d = inner(P)
    return d, inner.t


# ---------------------------------------------------------------- noise
def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 974711) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 668265263) & 0xFFFFFFFF
    return ((n ^ (n >> 15)) & 0xFFFFFF).astype(F) * F(2.0 / 0xFFFFFF) - F(1.0)


def noise(P, freq=1.0, seed=0):
    """Smooth value noise in [-1,1]; freq is a scalar or a per-axis triple."""
    Q = P * np.asarray(freq, dtype=F) + F(1000.0)
    I = np.floor(Q)
    f = Q - I
    f = f * f * f * (f * (f * 6 - 15) + 10)
    I = I.astype(np.int64)
    out = np.zeros(len(P), dtype=F)
    for a in (0, 1):
        wa = f[:, 0] if a else 1 - f[:, 0]
        for b in (0, 1):
            wb = f[:, 1] if b else 1 - f[:, 1]
            for c in (0, 1):
                wc = f[:, 2] if c else 1 - f[:, 2]
                out += wa * wb * wc * _hash(I[:, 0] + a, I[:, 1] + b, I[:, 2] + c, seed)
    return out


def fbm(P, freq=1.0, octaves=3, seed=0, gain=0.5):
    amp, tot, out = 1.0, 0.0, 0.0
    fr = np.asarray(freq, dtype=F)
    for o in range(octaves):
        out = out + amp * noise(P, fr, seed + o * 17)
        tot += amp
        amp *= gain
        fr = fr * 2.03
    return out / tot


def ridged(P, freq, seed=0):
    """Soft fold-like ridges in [0,1]."""
    return 1.0 - np.sqrt(noise(P, freq, seed) ** 2 + 0.02)


# ---------------------------------------------------------------- calculus
def grad(f, P, eps=0.0015):
    g = np.empty_like(P)
    for a in range(3):
        e = np.zeros(3, dtype=F)
        e[a] = eps
        g[:, a] = f(P + e) - f(P - e)
    return g / (2 * eps)


def normals(f, P, eps=0.0015):
    g = grad(f, P, eps)
    return g / np.maximum(ln(g), 1e-9)[:, None]


def project(f, P, steps=3, eps=0.0015, limit=0.01):
    """Pull points onto the zero surface."""
    P = P.astype(F).copy()
    for _ in range(steps):
        d = f(P)
        g = grad(f, P, eps)
        s = d / np.maximum(np.einsum("ij,ij->i", g, g), 0.15)
        P -= np.clip(s, -limit, limit)[:, None] * g
    return P


def sample(f, P, chunk=1500000):
    if len(P) <= chunk:
        return f(P)
    return np.concatenate([f(P[i:i + chunk]) for i in range(0, len(P), chunk)])


# ---------------------------------------------------------------- meshing
def grid(f, lo, hi, h, block=4):
    """Narrow-band evaluation on a regular grid. Returns (values, origin)."""
    lo = np.asarray(lo, dtype=np.float64)
    hi = np.asarray(hi, dtype=np.float64)
    nb = np.ceil((hi - lo) / (h * block)).astype(int) + 1
    H = h * block
    ax = [lo[i] + (np.arange(nb[i]) + 0.5) * H - 0.5 * h for i in range(3)]
    C = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3).astype(F)
    dc = sample(f, C)
    near = np.abs(dc) < H * 1.5
    D = np.repeat(np.repeat(np.repeat(np.where(dc < 0, -1.0, 1.0).astype(F).reshape(nb), block, 0), block, 1), block, 2)
    ids = np.argwhere(near.reshape(nb))
    o = np.stack(np.meshgrid(*[np.arange(block)] * 3, indexing="ij"), -1).reshape(-1, 3)
    ix = (ids[:, None, :] * block + o[None]).reshape(-1, 3)
    d = sample(f, (lo + ix * h).astype(F))
    D[ix[:, 0], ix[:, 1], ix[:, 2]] = d
    return D, lo


def surface_nets(D, lo, h):
    """Quad mesh of the zero level set."""
    n = np.array(D.shape)
    s = D < 0
    acc = np.zeros(n - 1, dtype=np.int8)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                acc += s[a:n[0] - 1 + a, b:n[1] - 1 + b, c:n[2] - 1 + c]
    act = (acc > 0) & (acc < 8)
    cells = np.argwhere(act)
    idx = np.full(act.shape, -1, dtype=np.int64)
    idx[act] = np.arange(len(cells))
    pos = np.zeros((len(cells), 3))
    cnt = np.zeros(len(cells))
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    for ca in corners:
        for ax in range(3):
            if ca[ax]:
                continue
            cb = list(ca)
            cb[ax] = 1
            A = cells + ca
            B = cells + cb
            da = D[A[:, 0], A[:, 1], A[:, 2]]
            db = D[B[:, 0], B[:, 1], B[:, 2]]
            m = (da < 0) != (db < 0)
            t = np.where(m, da / np.where(m, da - db, 1), 0)
            p = np.array(ca, dtype=float) + np.outer(t, np.eye(3)[ax])
            pos[m] += p[m]
            cnt[m] += 1
    verts = lo + (cells + pos / cnt[:, None]) * h
    quads = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        sl0 = [slice(None)] * 3
        sl1 = [slice(None)] * 3
        sl0[ax] = slice(0, n[ax] - 1)
        sl1[ax] = slice(1, n[ax])
        a, b = s[tuple(sl0)], s[tuple(sl1)]
        e = np.argwhere(a != b)
        e = e[(e[:, u] > 0) & (e[:, w] > 0) & (e[:, u] < n[u] - 1) & (e[:, w] < n[w] - 1)]
        inside = a[e[:, 0], e[:, 1], e[:, 2]]
        du = np.eye(3, dtype=int)[u]
        dw = np.eye(3, dtype=int)[w]
        q = [idx[tuple((e - k).T)] for k in (0 * du, du, du + dw, dw)]
        q = np.stack(q, 1)
        q[~inside] = q[~inside][:, ::-1]
        quads.append(q)
    return verts.astype(F), np.concatenate(quads)


def mesh(f, lo, hi, h):
    D, o = grid(f, lo, hi, h)
    return surface_nets(D, o, h)
