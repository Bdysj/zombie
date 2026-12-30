"""Small software renderer for contact sheets. Reads a finished .glb (artkit.glb.Model), so it shows
what is really in the file: skinning, textures, tangent-space normals. numpy + Pillow, no GPU, no Blender.
Lighting is the same for both teams: warm key with shadow, cool sky / warm ground ambient, cool rim."""
import io
import numpy as np
try: from PIL import Image
except ImportError: Image = None          # Blender's Python has no Pillow; raster() still works there
from .glb import Model

KEY_DIR = np.array([-.45, .80, .62]); KEY_DIR = KEY_DIR/np.linalg.norm(KEY_DIR)
KEY = np.array([1.0, .93, .82])*2.7
RIM_DIR = np.array([.55, .45, -.75]); RIM_DIR = RIM_DIR/np.linalg.norm(RIM_DIR)
RIM = np.array([.62, .78, 1.0])*1.5
SKY = np.array([.62, .74, .95])*.85
GROUND = np.array([.52, .47, .36])*.62


def to_lin(c): c = np.asarray(c, float); return np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
def to_srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c*12.92, 1.055*c**(1/2.4)-.055)
def tonemap(c):  # soft shoulder that keeps hue, no crushed blacks
    c = np.maximum(c, 0); return c*(1+c/6.0)/(1+c*.62)


def look(eye, at, up=(0, 1, 0)):
    eye = np.asarray(eye, float); f = np.asarray(at, float)-eye; f /= np.linalg.norm(f)
    r = np.cross(f, up); r /= np.linalg.norm(r); u = np.cross(r, f)
    return np.stack([r, u, -f]), eye


class Cam:
    def __init__(s, eye, at, fov=26, ortho=None):
        s.R, s.eye = look(eye, at); s.f = 1/np.tan(np.radians(fov)/2); s.ortho = ortho

    def project(s, p, w, h):
        c = (p-s.eye) @ s.R.T; d = -c[:, 2]; m = min(w, h)/2
        k = (1/s.ortho if s.ortho else s.f/np.maximum(d, 1e-3))
        return np.stack([w/2 + c[:, 0]*k*m, h/2 - c[:, 1]*k*m], 1), d

    def rays(s, w, h):
        y, x = np.mgrid[0:h, 0:w]+.5; m = min(w, h)/2
        a, b = (x-w/2)/m, (h/2-y)/m
        if s.ortho: return s.eye + (a[..., None]*s.R[0]+b[..., None]*s.R[1])*s.ortho, np.broadcast_to(-s.R[2], (h, w, 3))
        d = a[..., None]*s.R[0]/s.f + b[..., None]*s.R[1]/s.f - s.R[2]
        return np.broadcast_to(s.eye, (h, w, 3)), d/np.linalg.norm(d, axis=-1, keepdims=True)


def raster(xy, z, tris, w, h, cull=None):
    """returns tri index (-1 empty), barycentrics, depth for a w*h image; perspective correction is up to the caller"""
    a, b, c = (xy[tris[:, i]] for i in range(3))
    area = (b[:, 0]-a[:, 0])*(c[:, 1]-a[:, 1])-(b[:, 1]-a[:, 1])*(c[:, 0]-a[:, 0])
    lo = np.floor(np.minimum(np.minimum(a, b), c)-.5).astype(int); hi = np.ceil(np.maximum(np.maximum(a, b), c)-.5).astype(int)
    lo = np.maximum(lo, 0); hi = np.minimum(hi, [w-1, h-1])
    ok = (np.abs(area) > 1e-9) & (hi >= lo).all(1) & (z[tris].min(1) > 1e-3)
    if cull is not None: ok &= (area < 0) | cull
    ids = np.nonzero(ok)[0]
    T = np.full(w*h, -1); Z = np.full(w*h, np.inf); B = np.zeros((w*h, 3))
    if not len(ids): return T, B, Z
    ws = hi[ids, 0]-lo[ids, 0]+1; n = ws*(hi[ids, 1]-lo[ids, 1]+1)
    cs = np.cumsum(n); start = 0
    while start < len(ids):
        base = cs[start-1] if start else 0
        end = max(start+1, int(np.searchsorted(cs, base+6_000_000, 'right')))
        sel = ids[start:end]; nn = n[start:end]; rep = np.repeat(np.arange(len(sel)), nn)
        k = np.arange(nn.sum())-np.repeat(np.cumsum(nn)-nn, nn); wr = ws[start:end][rep]; t = sel[rep]
        px = lo[t, 0]+k % wr; py = lo[t, 1]+k//wr; x = px+.5; y = py+.5; ar = area[t]
        w0 = ((b[t, 0]-x)*(c[t, 1]-y)-(b[t, 1]-y)*(c[t, 0]-x))/ar
        w1 = ((c[t, 0]-x)*(a[t, 1]-y)-(c[t, 1]-y)*(a[t, 0]-x))/ar; w2 = 1-w0-w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        t, px, py, w0, w1, w2 = t[m], px[m], py[m], w0[m], w1[m], w2[m]
        iz = 1/z[tris[t]]; bz = w0*iz[:, 0]+w1*iz[:, 1]+w2*iz[:, 2]; zz = 1/bz; p = py*w+px
        o = np.argsort(-zz, kind='stable'); p, zz, t = p[o], zz[o], t[o]; bb = np.stack([w0*iz[:, 0], w1*iz[:, 1], w2*iz[:, 2]], 1)[o]*zz[:, None]
        q = np.full(w*h, -1); q[p] = np.arange(len(p)); hit = np.nonzero(q >= 0)[0]; src = q[hit]
        better = zz[src] < Z[hit]; hit, src = hit[better], src[better]
        Z[hit] = zz[src]; T[hit] = t[src]; B[hit] = bb[src]; start = end
    return T, B, Z


class Look:
    """A model with decoded textures, ready to draw any clip and time."""
    def __init__(s, path):
        s.m = Model(path); s.tex = {}; g = s.m.g
        def T(d, lin):
            if d is None: return None
            i = d['index']; k = (i, lin)
            if k not in s.tex:
                a = np.asarray(Image.open(io.BytesIO(s.m.image(i))).convert('RGB'), np.float32)/255
                s.tex[k] = to_lin(a).astype(np.float32) if lin else a
            return s.tex[k]
        s.mats = []
        for d in g.get('materials', [{}]):
            p = d.get('pbrMetallicRoughness', {})
            s.mats.append(dict(base=T(p.get('baseColorTexture'), True), bf=np.array(p.get('baseColorFactor', [1, 1, 1, 1]))[:3],
                mr=T(p.get('metallicRoughnessTexture'), False), rf=p.get('roughnessFactor', 1), mf=p.get('metallicFactor', 1),
                nm=T(d.get('normalTexture'), False), ns=d.get('normalTexture', {}).get('scale', 1), ao=T(d.get('occlusionTexture'), False),
                em=T(d.get('emissiveTexture'), True), ef=np.array(d.get('emissiveFactor', [0, 0, 0]), float), ds=d.get('doubleSided', False)))
        s.prims = s.m.prims; off = 0; tr, mi, uv, tg = [], [], [], []
        for p in s.prims:
            tr.append(p['t']+off); off += len(p['v']); mi += [p['material']]*len(p['t']); uv.append(p['uv'])
        s.tris = np.concatenate(tr); s.mat = np.array(mi); s.uv = np.concatenate(uv)
        s.cull = np.array([m['ds'] for m in s.mats])[s.mat]
        s.bounds = None

    def pose(s, clip=None, t=0.0, hide=()):
        o = s.m.posed(clip, t); v = np.concatenate([x[1] for x in o]); n = np.concatenate([x[2] for x in o])
        if hide:
            k = np.concatenate([np.full(len(x[1]), x[0]['name'] in hide) for x in o]); v = v.copy(); v[k] = (0, -99, 0)
        return v, n


def _samp(t, uv):
    h, w = t.shape[:2]; x = np.clip(uv[:, 0], 0, 1)*w-.5; y = np.clip(uv[:, 1], 0, 1)*h-.5
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x-x0)[:, None]; fy = (y-y0)[:, None]
    X0, X1, Y0, Y1 = np.clip(x0, 0, w-1), np.clip(x0+1, 0, w-1), np.clip(y0, 0, h-1), np.clip(y0+1, 0, h-1)
    return (t[Y0, X0]*(1-fx)+t[Y0, X1]*fx)*(1-fy)+(t[Y1, X0]*(1-fx)+t[Y1, X1]*fx)*fy


def _mip(t, k):
    while k > 1 and min(t.shape[:2]) > 8:
        t = (t[::2, ::2]+t[1::2, ::2]+t[::2, 1::2]+t[1::2, 1::2])/4; k //= 2
    return t


def draw(L, clip=None, t=0.0, cam=None, size=(360, 360), ss=2, bg=(.36, .47, .30), ground=True, mode='beauty', hide=(), mip=1, glow=.3):
    """mode: beauty, silhouette, clay, normal, base"""
    w, h = size[0]*ss, size[1]*ss; V, N = L.pose(clip, t, hide); xy, z = cam.project(V, w, h)
    T, B, Z = raster(xy, z, L.tris, w, h, L.cull); hit = np.nonzero(T >= 0)[0]
    bgl = to_lin(np.array(bg)); img = np.empty((w*h, 3)); ro, rd = cam.rays(w, h); ro = ro.reshape(-1, 3); rd = rd.reshape(-1, 3)
    img[:] = bgl if mode != 'silhouette' else to_lin(np.array([.86, .86, .84]))
    if mode == 'silhouette':
        img[hit] = .012; return _fin(img, w, h, ss, False)
    # shadow map
    sm = 768; c = np.array([0, .55, 0]); sc = Cam(c+KEY_DIR*6, c, ortho=1.7); sxy, sz = sc.project(V, sm, sm)
    _, _, SZ = raster(sxy, sz, L.tris, sm, sm, np.ones(len(L.tris), bool)); SZ = SZ.reshape(sm, sm)
    def shadow(P, r, bias):
        q, d = sc.project(P, sm, sm); s = np.zeros(len(P)); o = np.linspace(-r, r, 5)
        for dx in o:
            for dy in o:
                X = np.clip((q[:, 0]+dx).astype(int), 0, sm-1); Y = np.clip((q[:, 1]+dy).astype(int), 0, sm-1); s += d-bias > SZ[Y, X]
        return 1-s/25
    if ground:
        k = np.nonzero((T < 0) & (rd[:, 1] < -1e-3))[0]; tt = -ro[k, 1]/rd[k, 1]; P = ro[k]+rd[k]*tt[:, None]; r = np.hypot(P[:, 0], P[:, 2])
        near = r < 3; k, P, r = k[near], P[near], r[near]; sh = shadow(P, 5, .01); fade = np.clip(1-r/3, 0, 1)[:, None]
        img[k] = bgl*(1+.25*fade)*(.42+.58*sh)[:, None]*(1-.35*np.exp(-(r/.28)**2))[:, None]
    tri = L.tris[T[hit]]; b = B[hit][..., None]
    P = (V[tri]*b).sum(1); n = (N[tri]*b).sum(1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); uv = (L.uv[tri]*b).sum(1); vd = -rd[hit]
    col = np.zeros((len(hit), 3)); rough = np.ones(len(hit)); metal = np.zeros(len(hit)); ao = np.ones(len(hit)); em = np.zeros((len(hit), 3)); mid = L.mat[T[hit]]
    e1, e2 = V[tri[:, 1]]-V[tri[:, 0]], V[tri[:, 2]]-V[tri[:, 0]]; d1, d2 = L.uv[tri[:, 1]]-L.uv[tri[:, 0]], L.uv[tri[:, 2]]-L.uv[tri[:, 0]]
    det = d1[:, 0]*d2[:, 1]-d2[:, 0]*d1[:, 1]; det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    tg = (e1*d2[:, 1:2]-e2*d1[:, 1:2])/det; bt = -(e2*d1[:, :1]-e1*d2[:, :1])/det
    tg -= n*(tg*n).sum(1, keepdims=True); tg /= np.maximum(np.linalg.norm(tg, axis=1, keepdims=True), 1e-9)
    bs = np.cross(n, tg); bs *= np.where((bs*bt).sum(1, keepdims=True) < 0, -1, 1)
    for i, m in enumerate(L.mats):
        k = np.nonzero(mid == i)[0]
        if not len(k): continue
        u = uv[k]; g = lambda x: _samp(_mip(x, mip), u)
        col[k] = (g(m['base']) if m['base'] is not None else 1)*m['bf']
        if m['mr'] is not None: q = g(m['mr']); rough[k] = q[:, 1]*m['rf']; metal[k] = q[:, 2]*m['mf']
        else: rough[k] = m['rf']; metal[k] = m['mf']
        if m['ao'] is not None: ao[k] = g(m['ao'])[:, 0]
        em[k] = (g(m['em']) if m['em'] is not None else 1)*m['ef']*glow
        if m['nm'] is not None:
            q = g(m['nm'])*2-1; q[:, :2] *= m['ns']; nn = tg[k]*q[:, :1]+bs[k]*q[:, 1:2]+n[k]*q[:, 2:3]; n[k] = nn/np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    back = (n*vd).sum(1) < 0; n[back & L.cull[T[hit]]] *= -1
    if mode == 'clay': col[:] = .55; metal[:] = 0; rough[:] = .6; em[:] = 0
    if mode == 'base': img[hit] = col; return _fin(img, w, h, ss, False)
    if mode == 'normal': img[hit] = to_lin(n*.5+.5); return _fin(img, w, h, ss, False)
    nv = np.clip((n*vd).sum(1), 1e-3, 1); f0 = .04*(1-metal)[:, None]+col*metal[:, None]; dif = col*(1-metal)[:, None]
    sh = shadow(P+n*.012, 2.2, .012); out = np.zeros_like(col)
    def spec(l, ln):
        hv = l+vd; hv /= np.linalg.norm(hv, axis=1, keepdims=True); nh = np.clip((n*hv).sum(1), 0, 1); vh = np.clip((vd*hv).sum(1), 0, 1); a = np.maximum(rough, .08)**2
        D = a*a/(np.pi*((nh*nh)*(a*a-1)+1)**2); k = (rough+1)**2/8; G = 1/((nv*(1-k)+k)*(ln*(1-k)+k)+1e-4)/4
        return (f0+(1-f0)*((1-vh)**5)[:, None])*(D*G)[:, None]
    for d, c, s, wr in ((KEY_DIR, KEY, sh, .25), (RIM_DIR, RIM, 1.0, 0)):
        l = (n@d); ln = np.clip(l, 0, 1); wrap = np.clip((l+wr)/(1+wr), 0, 1)**1.3 if wr else ln
        s = np.asarray(s); out += (dif*.8*wrap[:, None]/1.0*.6 + spec(d[None], ln)*ln[:, None])*c*(s[..., None] if s.ndim else s)
    amb = GROUND+(SKY-GROUND)*(n[:, 1:2]*.5+.5); fr = f0+(np.maximum(1-rough[:, None], f0)-f0)*((1-nv)**5)[:, None]
    rf = 2*nv[:, None]*n-vd; env = GROUND+(SKY*1.25-GROUND)*np.clip(rf[:, 1:2]*.5+.5, 0, 1)
    out += (dif*amb+fr*env*(.35+.65*(1-rough[:, None])))*ao[:, None]+em
    img[hit] = out
    return _fin(img, w, h, ss, True)


def _fin(img, w, h, ss, tm):
    img = (tonemap(img) if tm else img).reshape(h, w, 3)
    if ss > 1: img = img.reshape(h//ss, ss, w//ss, ss, 3).mean((1, 3))
    return Image.fromarray((to_srgb(img)*255+.5).astype(np.uint8))


def orbit(yaw, pitch=12, dist=4.2, at=(0, .58, 0), fov=20):
    """yaw 0 looks at the face, 90 at the character's left side"""
    y, p = np.radians(yaw), np.radians(pitch); at = np.asarray(at, float)
    return Cam(at+dist*np.array([np.sin(y)*np.cos(p), np.sin(p), np.cos(y)*np.cos(p)]), at, fov)
