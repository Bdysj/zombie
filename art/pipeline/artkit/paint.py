"""Painting per texel. You get, for every covered texel, its rest position, normal and all vertex attributes of the shape,
and write colour, height, roughness, glow as numpy expressions. Normal map, padding and png files are made for you.

    c = Canvas(shapes, 1024)
    m = c.sel('leaf1', 'leaf2')              # texels of these shapes (wildcards * and ? work)
    m.col = ramp(m.t, [(0,'#2f6b2a'), (1,'#a8cf4f')]);  m.height = .002*veins(m.s, m.t);  m.rough = .45
    m.put()
    c.save('art/out/plants/_tex/pea')        # pea_base.png pea_normal.png pea_orm.png pea_glow.png
"""
import fnmatch, os, struct, zlib
import numpy as np


def lin(c):
    if isinstance(c, str): c = [int(c.lstrip('#')[i:i+2], 16)/255 for i in (0, 2, 4)]
    c = np.asarray(c, float); return np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c*12.92, 1.055*c**(1/2.4)-.055)


_M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]])
_M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]])
def to_ok(c): return np.cbrt(np.maximum(lin(c) if isinstance(c, str) else c, 0) @ _M1.T) @ _M2.T
def from_ok(l): return np.maximum(((l @ np.linalg.inv(_M2).T)**3) @ np.linalg.inv(_M1).T, 0)


def mix(a, b, t):
    """perceptual blend of two linear colours (or hex strings)"""
    a = to_ok(a); b = to_ok(b); t = np.clip(np.asarray(t, float), 0, 1)[..., None]; return from_ok(a+(b-a)*t)


def ramp(x, stops):
    p = np.array([s[0] for s in stops], float); c = np.stack([to_ok(s[1]) for s in stops]); return from_ok(np.stack([np.interp(x, p, c[:, i]) for i in range(3)], -1))


def step(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def bump(x, c, w): """smooth 0..1..0 around c"""; return step(1, 0, np.abs(x-c)/w)
def hsv(c, sat=1.0, val=1.0): l = to_ok(c); return from_ok(l*[val, sat, sat])


def _h(i, seed):
    n = (i[..., 0]*374761393+i[..., 1]*668265263+i[..., 2]*2147483647+seed*1274126177).astype(np.int64); n = (n ^ (n >> 13))*1274126177; n &= 0x7fffffff; return ((n ^ (n >> 16)) & 0xffff)/65535.


def noise(P, f=10., seed=0):
    p = np.asarray(P, float)*f; i = np.floor(p).astype(np.int64); u = p-i; u = u*u*u*(u*(u*6-15)+10); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): r = r+_h(i+[dx, dy, dz], seed)*(u[..., 0] if dx else 1-u[..., 0])*(u[..., 1] if dy else 1-u[..., 1])*(u[..., 2] if dz else 1-u[..., 2])
    return r


def fbm(P, f=6., o=4, seed=0):
    r = 0; a = 1; n = 0
    for k in range(o): r = r+noise(P, f*2**k, seed+k)*a; n += a; a *= .5
    return r/n


def veins(s, t, n=7, slant=.55, width=.045, curve=.25):
    """0..1 leaf vein mask in leaf coordinates: midrib plus n curved side veins that taper towards the edge"""
    a = np.abs(s); mid = step(1, 0, a/(width*1.7*(1.15-t))); x = (t-slant*a*.55-curve*a*a*.35)*n; d = np.abs(x-np.round(x))/n; k = (np.round(x) > 0) & (np.round(x) < n)
    side = step(1, 0, d/(width*(1-.65*a)*.55))*k*step(1.02, .8, a); return np.maximum(mid, side*.8)


class Sel:
    def __init__(s, c, idx): s._c, s._i = c, idx; s.P, s.N = c.P[idx], c.N[idx]; s.n = len(idx); s.col = s.rough = s.metal = s.height = s.glow = None
    def __getattr__(s, k):
        if k.startswith('_'): raise AttributeError(k)
        return s._c.A[k][s._i]
    def put(s):
        c, i = s._c, s._i
        for k in ('col', 'rough', 'metal', 'height', 'glow'):
            v = getattr(s, k)
            if v is not None: getattr(c, k)[i] = v if not isinstance(v, str) else lin(v)
        return s


class Canvas:
    def __init__(s, shapes, size=1024):
        from .render import raster
        s.size = size; s.shapes = shapes; keys = sorted({k for x in shapes for k in x.a}); off = 0; UV, T, SID = [], [], []
        for i, x in enumerate(shapes): UV.append(x.uv*size); T.append(x.t+off); SID += [i]*len(x.t); off += len(x.v)
        UV = np.concatenate(UV); T = np.concatenate(T); SID = np.array(SID); tri, B, _ = raster(UV, np.ones(len(UV)), T, size, size, np.ones(len(T), bool))
        s.pix = np.nonzero(tri >= 0)[0]; tr = T[tri[s.pix]]; b = B[s.pix]; s.sid = SID[tri[s.pix]]; g = lambda a: (a[tr]*(b[..., None] if a.ndim > 1 else b)).sum(1)
        s.P = g(np.concatenate([x.v for x in shapes])); s.N = g(np.concatenate([x.n for x in shapes])); s.N /= np.maximum(np.linalg.norm(s.N, axis=1, keepdims=True), 1e-9)
        s.A = {k: g(np.concatenate([x.a.get(k, np.zeros(len(x.v))) for x in shapes])) for k in keys}
        p = np.concatenate([x.v for x in shapes])[T]; u = UV[T]; e1, e2 = p[:, 1]-p[:, 0], p[:, 2]-p[:, 0]; a3 = np.linalg.norm(np.cross(e1, e2), axis=1); d1, d2 = u[:, 1]-u[:, 0], u[:, 2]-u[:, 0]
        s.mpp = np.sqrt(a3/np.maximum(np.abs(d1[:, 0]*d2[:, 1]-d1[:, 1]*d2[:, 0]), 1e-9))[tri[s.pix]]        # metres per texel
        from . import glb
        s.bend = np.zeros((len(s.pix), 2))                                                   # tangent-space slope of sculpted detail
        for i, x in enumerate(shapes):
            if x.sdf is None: continue
            from .geo import grad
            k = np.nonzero(s.sid == i)[0]; p = s.P[k]; n0 = s.N[k]
            for _ in range(3): p = p-n0*np.clip(x.sdf(p), -.006, .006)[:, None]
            h = np.concatenate([grad(x.sdf, p[j:j+60000], .0025) for j in range(0, len(p), 60000)]); full = np.zeros((len(UV), 4)); o = sum(len(y.v) for y in shapes[:i]); full[o:o+len(x.v)] = glb.tangents(x.v, x.n, x.uv, x.t)
            tg = g(full)[k]; T3 = tg[:, :3]-n0*(tg[:, :3]*n0).sum(1, keepdims=True); T3 /= np.maximum(np.linalg.norm(T3, axis=1, keepdims=True), 1e-9); B3 = np.cross(n0, T3)*np.where(tg[:, 3:] < 0, -1, 1); z = np.maximum((h*n0).sum(1), .25); s.bend[k] = np.stack([(h*T3).sum(1)/z, (h*B3).sum(1)/z], 1)
        n = len(s.pix); s.col = np.full((n, 3), .5); s.rough = np.full(n, .5); s.metal = np.zeros(n); s.height = np.zeros(n); s.glow = np.zeros((n, 3))

    def sel(s, *names):
        k = [i for i, x in enumerate(s.shapes) if any(fnmatch.fnmatchcase(x.name, q) for q in names)]; assert k, names; return Sel(s, np.nonzero(np.isin(s.sid, k))[0])

    def _full(s, a, fill):
        """image with the islands padded outwards"""
        z = s.size; im = np.zeros((z*z, a.shape[1])); im[s.pix] = a; ok = np.zeros(z*z, bool); ok[s.pix] = True; im = im.reshape(z, z, -1); ok = ok.reshape(z, z)
        for _ in range(10):
            acc = np.zeros_like(im); cnt = np.zeros((z, z))
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                q = np.roll(ok, (dy, dx), (0, 1)); r = np.roll(im, (dy, dx), (0, 1)); acc += r*q[..., None]; cnt += q
            new = ~ok & (cnt > 0); im[new] = acc[new]/cnt[new][:, None]; ok |= new
        im[~ok] = fill; return im

    def save(s, base, ao_strength=1.0, glow=True):
        z = s.size; os.makedirs(os.path.dirname(os.path.abspath(base)), exist_ok=True); H = np.full(z*z, np.nan); H[s.pix] = s.height; H = H.reshape(z, z); mp = np.ones(z*z); mp[s.pix] = s.mpp; mp = mp.reshape(z, z)
        def d(ax):
            f = np.roll(H, -1, ax)-H; b = H-np.roll(H, 1, ax); r = np.where(np.isnan(f), b, np.where(np.isnan(b), f, (f+b)/2)); return np.nan_to_num(r)/mp
        gx, gy = d(1), d(0); n = np.stack([-gx, gy, np.ones_like(gx)], -1).reshape(-1, 3)[s.pix]; n[:, :2] += s.bend; n /= np.linalg.norm(n, axis=-1, keepdims=True)
        ao = s.A.get('ao', np.ones(len(s.pix))); png(base+'_base.png', srgb(s._full(s.col, .2))); png(base+'_normal.png', s._full(n*.5+.5, (.5, .5, 1)))
        png(base+'_orm.png', s._full(np.stack([1-(1-ao)*ao_strength, s.rough, s.metal], 1), (1, .6, 0)))
        if glow: png(base+'_glow.png', srgb(s._full(s.glow, 0)))
        return base


def png(path, a):
    a = (np.clip(a, 0, 1)*255+.5).astype(np.uint8); h, w = a.shape[:2]; f = np.zeros((h, w*3+1), np.uint8); f[:, 1:] = a[..., :3].reshape(h, -1)
    f[1:, 1:] = f[1:, 1:]-a[:-1, :, :3].reshape(h-1, -1); f[1:, 0] = 2                                                                         # "up" filter
    ch = lambda t, d: struct.pack('>I', len(d))+t+d+struct.pack('>I', zlib.crc32(t+d))
    with open(path, 'wb') as o: o.write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))+ch(b'IDAT', zlib.compress(f.tobytes(), 6))+ch(b'IEND', b''))
