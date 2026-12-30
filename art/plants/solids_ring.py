"""closed ring, lying flat"""
import numpy as np
from artkit import geo as G


def ring_tube(name, c, R, r, seg=30, sides=5, **kw):
    a, b = np.meshgrid(np.linspace(0, 2*np.pi, seg+1), np.linspace(0, 2*np.pi, sides+1), indexing='ij'); o = R+np.cos(b)*r; v = np.stack([o*np.sin(a), np.sin(b)*r, o*np.cos(a)], -1).reshape(-1, 3)+np.asarray(c, float); k = np.arange(seg)[:, None]*(sides+1)+np.arange(sides); i = k.ravel(); t = np.concatenate([np.stack([i, i+1, i+sides+2], 1), np.stack([i, i+sides+2, i+sides+1], 1)])
    f = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); m = v[t].mean(1)-np.asarray(c, float); h = np.stack([m[:, 0], 0*m[:, 1], m[:, 2]], 1); h = h/np.linalg.norm(h, axis=1, keepdims=True)*R
    if (f*(m-h)).sum() < 0: t = t[:, ::-1]
    return G.Shape(name, v, t, None, np.stack([(a*R).ravel(), (b*r).ravel()], 1), dict(s=(b/(2*np.pi)).ravel(), t=(a/(2*np.pi)).ravel()), **kw)
