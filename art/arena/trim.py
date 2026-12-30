"""Static scenery is only ever seen from the game cameras, so triangles that face away from all of them are dropped."""
import numpy as np

def eyes():
    """every place the camera can stand: board and battle view, all distances, narrow windows, the small push-in of a five star"""
    out = []
    for pitch in (35, 42, 46):
        for d in (12., 20., 26., 44.):
            for x in (-6., 0., 6.): q = np.radians(pitch); out.append((x, np.sin(q)*d, np.cos(q)*d+.4))
    return np.array(out)

def trim(shapes, slack=.04):
    """removes the hidden triangles in place; returns how many are left"""
    E = eyes(); left = 0
    for s in shapes:
        p = s.v[s.t]; f = np.cross(p[:, 1]-p[:, 0], p[:, 2]-p[:, 0]); f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-15); c = p.mean(1); see = np.zeros(len(c), bool)
        for e in E: d = e-c; see |= (f*d).sum(1) > -slack*np.linalg.norm(d, axis=1)
        s.t = s.t[see]; u, inv = np.unique(s.t, return_inverse=True); s.v, s.n, s.uv = s.v[u], s.n[u], s.uv[u]; s.a = {k: a[u] for k, a in s.a.items()}; s.t = inv.reshape(-1, 3); left += len(s.t)
    return left
