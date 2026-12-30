"""Cut stone for the arena: prisms with chamfered corners, blocks, gems, rods. Few triangles; big faces keep flat shading
because normals are weighted by area, the chamfers carry the highlight."""
import numpy as np
from artkit import geo as G

V = lambda *a: np.array(a, float)
U = lambda v: np.asarray(v, float)/np.linalg.norm(v)


def flat_normals(v, t, weld=1e-5):
    k = np.round(v/weld).astype(np.int64); _, inv = np.unique(k, axis=0, return_inverse=True); w = inv.reshape(-1)[t]; f = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); n = np.zeros((inv.max()+1, 3))
    for i in range(3): np.add.at(n, w[:, i], f)
    n = n[inv.reshape(-1)]; return n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def shape(name, v, t, uv, **kw):
    t = G._clean(v, np.asarray(t)); return G.Shape(name, v, t, flat_normals(v, t), uv, **kw)


def chamfer(prof, b=.015):
    """cuts every inner corner of a (radius, y) profile"""
    p = [np.array(q, float) for q in prof]; out = [p[0]]
    for a, q, c in zip(p, p[1:], p[2:]):
        la, lc = np.linalg.norm(a-q), np.linalg.norm(c-q); d1, d2 = (a-q)/max(la, 1e-9), (c-q)/max(lc, 1e-9)
        if d1 @ d2 < -.97: out.append(q)
        else: out += [q+d1*min(b, la*.45), q+d2*min(b, lc*.45)]
    return [tuple(x) for x in out+[p[-1]]]


def outline(n, r, c, phase):
    """regular n-gon with cut corners, circumradius r, c = size of the cut relative to the side"""
    a = phase+np.arange(n)*2*np.pi/n; p = np.stack([np.cos(a), np.sin(a)], 1); q = np.roll(p, -1, 0); o = np.roll(p, 1, 0); return np.stack([p+(o-p)*c, p+(q-p)*c], 1).reshape(-1, 2)*r


def prism(name, prof, n=6, c=.12, phase=0., cap=True, floor=False, at=(0, 0, 0), warp=None, **kw):
    """turned n-gon. prof: [(circumradius, y), ...] from bottom to top. warp(v) moves the vertices before the normals are made"""
    prof = [(max(r, 1e-4), y) for r, y in prof]; m = len(prof); ring = outline(n, 1., c, phase); ring = np.vstack([ring, ring[:1]]); M = len(ring); per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))]; L = np.r_[0, np.cumsum([np.hypot(b[0]-a[0], b[1]-a[1]) for a, b in zip(prof, prof[1:])])]
    v = np.array([[x*r, y, z*r] for r, y in prof for x, z in ring]); R = np.array([r for r, _ in prof]); uv = np.array([[per[j]*R.mean(), -L[i]] for i in range(m) for j in range(M)])
    k = np.arange(m-1)[:, None]*M+np.arange(M-1); a, b, c2, d = k.ravel(), k.ravel()+1, k.ravel()+M+1, k.ravel()+M; t = np.concatenate([np.stack([a, c2, b], 1), np.stack([a, d, c2], 1)]); V_, U_, T_ = [v], [uv], [t]; off = len(v); ux = per[-1]*R.mean()+.03
    for on, (r, y), s in ((cap, prof[-1], 1), (floor, prof[0], -1)):
        if not on or r < .01: continue
        w = np.array([[x*r, y, z*r] for x, z in ring[:-1]]+[[0, y, 0]]); j = np.arange(M-1); f = np.stack([j, (j+1) % (M-1), np.full(M-1, M-1)], 1); V_.append(w); U_.append(np.stack([w[:, 0]+r+ux, w[:, 2]-r], 1)); T_.append((f[:, ::-1] if s > 0 else f)+off); off += len(w); ux += 2*r+.03
    v = np.concatenate(V_); v = warp(v) if warp else v; return shape(name, v+np.asarray(at, float), np.concatenate(T_), np.concatenate(U_), **kw)


def block(name, size, at=(0, 0, 0), yaw=0., b=.02, jitter=0., seed=0, top=1., bottom=False, **kw):
    """box with cut edges standing on y = at.y; top < 1 narrows it. jitter moves the corners a little so that no two stones are alike"""
    x, y, z = np.asarray(size, float)/2; rng = np.random.default_rng(seed); b = min(b, x*.45, z*.45, y*.9); lv = [(1, 0, 1, 0.), (1, 2*y-b, 1, 0.), (1, 2*y, 1, b)]; P = []
    for _, h, _, ins in lv:
        k = 1+(top-1)*h/(2*y); X, Z = x*k-ins, z*k-ins; P += [(-X+b, h, -Z), (X-b, h, -Z), (X, h, -Z+b), (X, h, Z-b), (X-b, h, Z), (-X+b, h, Z), (-X, h, Z-b), (-X, h, -Z+b)]
    P = np.array(P); J = rng.normal(0, jitter, (4, 3)) if jitter else np.zeros((4, 3)); q = (P[:, 0] > 0)*1+(P[:, 2] > 0)*2; P = P+J[q]*np.where(P[:, 1:2] > 0, 1, [[1, 0, 1]]); t = []
    for i in range(2):
        for j in range(8): a, c = i*8+j, i*8+(j+1) % 8; t += [(a, a+8, c+8), (a, c+8, c)]
    t += [(16, 16+j+1, 16+j)[::1] for j in range(1, 7)]
    c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw)); v = np.stack([P[:, 0]*c+P[:, 2]*s, P[:, 1], -P[:, 0]*s+P[:, 2]*c], 1)+np.asarray(at, float); T = np.array(t)
    # one island: seen from above with the sides folded out, so painting by position works everywhere
    f = 1+(P[:, 1:2].max()-P[:, 1:2])*np.array([[1/max(x, .01), 1/max(z, .01)]]); return shape(name, v, T, P[:, [0, 2]]*f, **kw)


def gem(name, n, rings, top, bottom, at=(0, 0, 0), jitter=0., seed=0, phase=0., **kw):
    """cut stone with really flat facets. rings: [(radius, y, twist in facets)]; attributes: facet 0..1 random per facet"""
    rng = np.random.default_rng(seed); R = [np.array([[np.cos(a)*r*(1+rng.normal(0, jitter)), y, np.sin(a)*r*(1+rng.normal(0, jitter))] for a in phase+(np.arange(n)+tw)*2*np.pi/n]) for r, y, tw in rings]; F = []
    for j in range(n): F.append([V(*bottom), R[0][j], R[0][(j+1) % n]]); F.append([V(*top), R[-1][(j+1) % n], R[-1][j]])
    for a, b, ra, rb in zip(R, R[1:], rings, rings[1:]):
        for j in range(n):
            if abs((rb[2]-ra[2]) % 1-.5) < .01: F += [[a[j], b[j], a[(j+1) % n]], [a[(j+1) % n], b[j], b[(j+1) % n]]]
            else: F += [[a[j], b[j], b[(j+1) % n]], [a[j], b[(j+1) % n], a[(j+1) % n]]]
    v, uv, nr, fc = [], [], [], []; x0 = 0.
    for f in F:
        f = np.array(f); e = U(f[1]-f[0]); m = U(np.cross(f[1]-f[0], f[2]-f[0])); mid = f.mean(0)
        if m @ (mid*[1, .2, 1]) < 0: f = f[[0, 2, 1]]; m = -m; e = U(f[1]-f[0])
        o = np.cross(m, e); q = np.stack([(f-f[0]) @ e, (f-f[0]) @ o], 1); q -= q.min(0); q[:, 0] += x0; x0 = q[:, 0].max()+.02; v += list(f); uv += list(q); nr += [m]*3; fc += [rng.random()]*3
    v = np.array(v); t = np.arange(len(v)).reshape(-1, 3); return G.Shape(name, v+np.asarray(at, float), t, np.array(nr), np.array(uv), dict(facet=np.array(fc), bx=np.tile([1., 0, 0], len(F)), by=np.tile([0, 1., 0], len(F))), **kw)


def rod(name, a, b, r, r2=None, sides=4, **kw): return G.tube(name, [a, (np.asarray(a)+np.asarray(b))/2, b], [(0, r), (1, r if r2 is None else r2)], sides, 1 if r2 is None else 2, **kw)


def ring(name, c, R, r, axis=(0, 1, 0), seg=28, sides=6, flat=1., a0=0., a1=2*np.pi, taper=False, **kw):
    """torus, or a tapering crescent"""
    from artkit.glb import qfromto, qrot
    s = np.linspace(a0, a1, seg+1); w = np.linspace(0, 2*np.pi, sides+1); k = np.sin(np.pi*np.linspace(0, 1, seg+1))**.6 if taper else np.ones(seg+1); P, T, W = [], [], []
    for i, q in enumerate(s):
        for x in w: o = R+np.cos(x)*r*k[i]; P.append((o*np.cos(q), np.sin(x)*r*flat*k[i], o*np.sin(q))); W.append((q*R, x*r))
    for i in range(seg):
        for j in range(sides): a = i*(sides+1)+j; T += [(a, a+1, a+sides+2), (a, a+sides+2, a+sides+1)]
    v = np.array(P); t = np.array(T); f = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); cen = v[t].mean(1); mid = np.stack([cen[:, 0], 0*cen[:, 1], cen[:, 2]], 1); mid = mid/np.maximum(np.linalg.norm(mid, axis=1, keepdims=True), 1e-9)*R
    if (f*(cen-mid)).sum() < 0: t = t[:, ::-1]
    v = qrot(qfromto((0, 1, 0), axis), v)+np.asarray(c, float); t = G._clean(v, t); return G.Shape(name, v, t, None, np.array(W), {}, **kw)


def facing(P, n=6, phase=0.):
    """for painting: which face of an n-gon a point belongs to, metres sideways from the middle of the face, distance from the axis measured across the face"""
    a = np.arctan2(P[:, 2], P[:, 0]); f = np.floor((a-phase)/(2*np.pi/n)); m = phase+(f+.5)*2*np.pi/n; return (f % n).astype(int), -P[:, 0]*np.sin(m)+P[:, 2]*np.cos(m), P[:, 0]*np.cos(m)+P[:, 2]*np.sin(m)
