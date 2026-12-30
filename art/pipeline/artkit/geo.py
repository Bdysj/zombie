"""Shapes for organic characters. Runs inside Blender (openvdb, decimate, UV tools, BVH). All data in glTF axes.

SDF sculpting:   f(P) -> signed distance for points P (n,3); combine with smin/smax, carve openings with lip(),
                 then sculpt(f, lo, hi, tris=...) gives a smooth low mesh whose vertices sit exactly on the surface
                 and whose normals come from the field, so the shading is free of facets.
Sheets:          leaf() for leaves, petals, cloth-like flaps: real thickness, cupping, curl, ruffles
Tubes:           tube() for stems, tendrils, horns
Finish:          atlas(shapes) packs one UV square, occlusion(shapes) ray-traces AO per vertex
"""
import numpy as np
from dataclasses import dataclass, field


# ---------------------------------------------------------------- sdf
def _L(v): return np.sqrt((v*v).sum(-1))
def sphere(P, c, r): return _L(P-np.asarray(c, float))-r


def ellipsoid(P, c, r, q=None):
    from .glb import qrot, qinv
    p = P-np.asarray(c, float)
    if q is not None: p = qrot(qinv(np.asarray(q, float)), p)
    r = np.asarray(r, float); k0 = _L(p/r); k1 = _L(p/(r*r)); return np.where(k1 > 1e-9, k0*(k0-1)/np.maximum(k1, 1e-9), -r.min())


def capsule(P, a, b, ra, rb=None):
    a = np.asarray(a, float); b = np.asarray(b, float); rb = ra if rb is None else rb; d = b-a
    h = np.clip(((P-a) @ d)/max(d @ d, 1e-12), 0, 1); return _L(P-a-h[..., None]*d)-(ra+(rb-ra)*h)


def smin(a, b, k):
    h = np.clip(.5+.5*(b-a)/k, 0, 1); return b+(a-b)*h-k*h*(1-h)
def smax(a, b, k): return -smin(-a, -b, k)
def lip(d1, d2, r): """tube along the intersection curve of two surfaces: clean rims for mouths, sockets, cuts"""; return np.sqrt(d1*d1+d2*d2)-r


def curve(pts, n, closed=False):
    """Catmull-Rom through pts, resampled to n points of equal arc length"""
    p = np.asarray(pts, float); q = np.vstack([2*p[0]-p[1], p, 2*p[-1]-p[-2]]); out = []
    for i in range(1, len(q)-2):
        t = np.linspace(0, 1, 40, endpoint=i == len(q)-3)[:, None]; a, b, c, d = q[i-1], q[i], q[i+1], q[i+2]
        out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    o = np.vstack(out); s = np.r_[0, np.cumsum(_L(np.diff(o, axis=0)))]; u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, o[:, i]) for i in range(o.shape[1])], 1)


def interp(t, stops):
    """smooth (monotone cubic) interpolation through [(t, value), ...]"""
    x = np.array([s[0] for s in stops], float); y = np.array([s[1] for s in stops], float); t = np.clip(t, x[0], x[-1])
    h = np.diff(x); d = np.diff(y)/h; m = np.zeros(len(x)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x)-1): m[i] = 0 if d[i-1]*d[i] <= 0 else 2*d[i-1]*d[i]/(d[i-1]+d[i])
    i = np.clip(np.searchsorted(x, t, 'right')-1, 0, len(h)-1); s = (t-x[i])/h[i]
    return (2*s**3-3*s**2+1)*y[i]+(s**3-2*s**2+s)*h[i]*m[i]+(-2*s**3+3*s**2)*y[i+1]+(s**3-s**2)*h[i]*m[i+1]


class Spine:
    """Curve with a radius profile. dist() returns distance to the swept surface and the position t along the curve."""
    def __init__(s, pts, radius, n=48): s.p = curve(pts, n); s.t = np.linspace(0, 1, n); s.r = radius if callable(radius) else (lambda t: interp(t, radius))

    def near(s, P):
        sh = P.shape[:-1]; P = P.reshape(-1, 3); best = np.full(len(P), np.inf); bt = np.zeros(len(P)); a = s.p[:-1]; d = np.diff(s.p, axis=0); dd = (d*d).sum(1)
        for i in range(len(a)):
            q = P-a[i]; h = np.clip((q @ d[i])/dd[i], 0, 1); e = q-h[:, None]*d[i]; e = (e*e).sum(1); k = e < best
            best[k] = e[k]; bt[k] = (s.t[i]+h*(s.t[1]-s.t[0]))[k]
        return np.sqrt(best).reshape(sh), bt.reshape(sh)

    def dist(s, P): d, t = s.near(P); return d-s.r(t), t
    def at(s, t): return np.stack([np.interp(t, s.t, s.p[:, i]) for i in range(3)], -1)
    def dir(s, t, e=.01): v = s.at(np.clip(t+e, 0, 1))-s.at(np.clip(t-e, 0, 1)); return v/np.maximum(_L(v)[..., None], 1e-9)


# ---------------------------------------------------------------- mesh container
@dataclass
class Shape:
    name: str
    v: np.ndarray
    t: np.ndarray
    n: np.ndarray = None
    uv: np.ndarray = None                 # islands in metres before atlas(), 0..1 with v down after it
    a: dict = field(default_factory=dict) # per-vertex attributes for painting and weights
    density: float = 1.0                  # texture resolution relative to the other shapes
    W: dict = field(default_factory=dict) # joint name -> (n,) weight
    part: str = 'body'                    # mesh node in the file
    mat: int = 0
    sdf: object = None                    # when set, Canvas bakes its fine detail into the normal map

    def __post_init__(s):
        if s.n is None: s.n = normals(s.v, s.t)

    def moved(s, fn, name=None):
        """copy with vertices mapped through fn(v); normals recomputed"""
        import copy; o = copy.deepcopy(s); o.v = fn(s.v); o.n = normals(o.v, o.t); o.name = name or s.name; return o

    def mirrored(s, name=None):
        import copy; o = copy.deepcopy(s); o.v = s.v*[-1, 1, 1]; o.n = s.n*[-1, 1, 1]; o.t = s.t[:, ::-1].copy(); o.name = name or s.name
        o.W = {(_flip(k)): w for k, w in s.W.items()}; return o


def _flip(k): return k[:-1]+'R' if k.endswith('L') else k[:-1]+'L' if k.endswith('R') else k


def normals(v, t, weld=1e-5):
    k = np.round(v/weld).astype(np.int64); _, inv = np.unique(k, axis=0, return_inverse=True); inv = inv.reshape(-1); w = inv[t]
    e1 = v[t[:, 1]]-v[t[:, 0]]; e2 = v[t[:, 2]]-v[t[:, 0]]; f = np.cross(e1, e2); n = np.zeros((inv.max()+1, 3))
    fu = f/np.maximum(_L(f)[:, None], 1e-15)
    for i in range(3):
        a = v[t[:, (i+1) % 3]]-v[t[:, i]]; b = v[t[:, (i+2) % 3]]-v[t[:, i]]; ang = np.arccos(np.clip((a*b).sum(1)/np.maximum(_L(a)*_L(b), 1e-15), -1, 1)); np.add.at(n, w[:, i], fu*ang[:, None])
    n = n[inv]; return n/np.maximum(_L(n)[:, None], 1e-12)


# ---------------------------------------------------------------- sculpt
def grad(f, P, e=1e-3):
    g = np.stack([f(P+np.eye(3)[i]*e)-f(P-np.eye(3)[i]*e) for i in range(3)], -1); return g/np.maximum(_L(g)[..., None], 1e-12)


def _decimate(v, t, target):
    import bpy
    from .blender import to_gl, new_mesh
    o = new_mesh('dec', v, t); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, target/len(t)); m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
    vv = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', vv); tt = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('vertices', tt)
    e.to_mesh_clear(); d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d); return to_gl(vv.reshape(-1, 3)), tt.reshape(-1, 3)


def _cache(tag, *arrays):
    """path of a cached result keyed by the data itself, so changing any number in a shape recomputes only that shape"""
    import hashlib, os, tempfile
    h = hashlib.sha1(); [h.update(np.ascontiguousarray(np.round(np.asarray(a, float), 7)).tobytes()) for a in arrays]
    d = os.path.join(os.environ.get('ART_TMP') or os.path.join(tempfile.gettempdir(), 'zombie-art'), 'cache'); os.makedirs(d, exist_ok=True); return os.path.join(d, f'{tag}-{h.hexdigest()[:20]}.npz')


def sculpt(name, f, lo, hi, tris=3000, vox=.008, density=1.0, keep_largest=True, unwrap=True, detail=False, **kw):
    """detail=True: furrows and folds finer than the triangles survive as a normal map baked from f.
    detail=g: bake g instead, a version of f with stronger relief, so that the silhouette stays smooth"""
    if detail: kw['sdf'] = detail if callable(detail) else f
    import openvdb, os
    probe = np.asarray(lo, float)+np.random.default_rng(1).random((20000, 3))*(np.asarray(hi, float)-lo); ck = _cache('sculpt', np.clip(f(probe), -.1, .1), lo, hi, [tris, vox, keep_largest, unwrap])
    if os.path.exists(ck): z = np.load(ck); return Shape(name, z['v'], z['t'], z['n'], z['uv'] if unwrap else None, density=density, **kw)
    lo = np.asarray(lo, float); hi = np.asarray(hi, float); N = np.ceil((hi-lo)/vox).astype(int)+1; D = np.empty(N, np.float32); ax = [lo[i]+vox*np.arange(N[i]) for i in range(3)]
    for i in range(0, N[0], 16): D[i:i+16] = f(np.stack(np.meshgrid(ax[0][i:i+16], ax[1], ax[2], indexing='ij'), -1).reshape(-1, 3)).reshape(-1, N[1], N[2])
    D = np.clip(D, -4*vox, 4*vox); D[[0, -1]] = D[:, [0, -1]] = D[:, :, [0, -1]] = 4*vox
    g = openvdb.FloatGrid(4*vox); g.copyFromArray(D); v, q = g.convertToQuads(0.0); v = lo+np.asarray(v, float)*vox; q = np.asarray(q, int); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    def snap(v, k=3):
        for _ in range(k): v = v-grad(f, v)*np.clip(f(v), -vox, vox)[:, None]*.9
        return v
    v = snap(v, 2)
    if keep_largest: v, t = _largest(v, t)
    c = v[t].mean(1); fn = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])
    if (fn*grad(f, c)).sum() < 0: t = t[:, ::-1]
    v, t = _decimate(v, t, tris); v = snap(v)
    fn = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); t = t[_L(fn) > 1e-12]
    n = grad(f, v, vox*.35); s = Shape(name, v, t, n, density=density, **kw)
    if unwrap: smart_uv(s)
    np.savez(ck, v=s.v, t=s.t, n=s.n, uv=s.uv if unwrap else 0); return s


def _largest(v, t):
    p = np.arange(len(v))
    while True:                                   # label propagation with pointer jumping
        m = p[t].min(1); q = p.copy()
        for i in range(3): np.minimum.at(q, t[:, i], m)
        q = q[q]
        if (q == p).all(): break
        p = q
    l, c = np.unique(p[t[:, 0]], return_counts=True); k = p[t[:, 0]] == l[c.argmax()]; t = t[k]; u, inv = np.unique(t, return_inverse=True); return v[u], inv.reshape(-1, 3)


def smart_uv(s, angle=62):
    """automatic islands; splits vertices at the seams"""
    import bpy, bmesh
    from .blender import new_mesh
    o = new_mesh('uv', s.v, s.t); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=.0, area_weight=.3, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data; vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); uv = np.empty(len(vi)*2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d); _resplit(s, vi, uv)
    a3 = _L(np.cross(s.v[s.t[:, 1]]-s.v[s.t[:, 0]], s.v[s.t[:, 2]]-s.v[s.t[:, 0]])).sum(); e1 = s.uv[s.t[:, 1]]-s.uv[s.t[:, 0]]; e2 = s.uv[s.t[:, 2]]-s.uv[s.t[:, 0]]; a2 = np.abs(e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]).sum()
    s.uv *= np.sqrt(a3/max(a2, 1e-12))


def _resplit(s, vi, uv):
    key = np.concatenate([vi[:, None], np.round(uv*65536).astype(np.int64)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); src = vi[first]
    s.v, s.n = s.v[src], s.n[src]; s.a = {k: x[src] for k, x in s.a.items()}; s.W = {k: x[src] for k, x in s.W.items()}; s.uv = uv[first].copy(); s.t = inv.reshape(-1, 3)


# ---------------------------------------------------------------- sheets and tubes
def frames(p, up):
    """tangent, normal, side along a polyline; up is a vector or (n,3)"""
    T = np.gradient(p, axis=0); T /= np.maximum(_L(T)[:, None], 1e-12); U = np.broadcast_to(np.asarray(up, float), p.shape); N = U-T*(U*T).sum(1, keepdims=True); N /= np.maximum(_L(N)[:, None], 1e-9); return T, N, np.cross(N, T)


def petal_width(w, base=.5, shoulder=.52):
    """broad petal with a truly round end"""
    return lambda t: w*np.where(t < shoulder, base+(1-base)*np.sin(np.clip(t/shoulder, 0, 1)*np.pi/2), np.sqrt(np.clip(1-((t-shoulder)/(1-shoulder))**2, 0, 1)))


def leaf(name, pts, width, up=(0, 1, 0), nu=8, nv=16, thick=.012, cup=.25, fold=0.0, ruffle=0.0, waves=3, phase=0.0, droop=0.0, twist=0.0, bulge=0.0, density=1.0, notch=0.0, tip=1.35, edge=3.0, tipthick=.3, **kw):
    """Thick leaf or petal along a midrib. width: [(t, half width), ...] or a function of t, e.g. petal_width(.07). tip > 1 puts more rings near the tip so that it stays round.
    edge 3 is thin at the rim, 6 is blunt and fleshy; tipthick is the thickness left at the tip. up: side of the upper face.
    cup > 0 lifts the edges, fold makes a V along the midrib, ruffle waves the edge, bulge puffs the blade between the veins.
    attributes: s -1..1 across, t 0..1 along, side 1 upper 0 lower, w local half width in metres"""
    t = 1-(1-np.linspace(0, 1, nv+1))**tip; fine = curve(pts, 200); m = np.stack([np.interp(t, np.linspace(0, 1, 200), fine[:, i]) for i in range(3)], 1); T, N, S = frames(m, up); w = np.maximum(interp(t, width) if not callable(width) else width(t), 1e-4)
    if twist: 
        a = np.radians(twist)*t; N, S = N*np.cos(a)[:, None]+S*np.sin(a)[:, None], S*np.cos(a)[:, None]-N*np.sin(a)[:, None]
    s = np.sin(np.linspace(-1, 1, nu+1)*np.pi/2*.92)/np.sin(np.pi/2*.92); s2, t2 = np.meshgrid(s, t); W = w[:, None]
    gt = np.gradient(m, t, axis=0); T = gt/np.maximum(_L(gt)[:, None], 1e-12); N = N-T*(N*T).sum(1, keepdims=True); N /= np.maximum(_L(N)[:, None], 1e-9); S = np.cross(N, T)
    h = cup*W*(s2**2)+fold*W*np.abs(s2)+ruffle*W*np.sin(t2*waves*2*np.pi+phase+np.sign(s2)*.6)*np.abs(s2)**2.2-droop*W*np.abs(s2)**3
    back = notch*W*np.abs(s2)**1.5                                      # sweeps the edge towards the tip
    P = m[:, None]+S[:, None]*(s2*W)[..., None]+N[:, None]*h[..., None]+T[:, None]*back[..., None]
    gu = np.gradient(P, axis=1); gv = np.gradient(P, axis=0); n = np.cross(gv, gu); l = _L(n)[..., None]; n = np.where(l > 1e-9, n/np.maximum(l, 1e-9), N[:, None]); n *= np.sign((n*N[:, None]).sum(-1, keepdims=True)+1e-9)
    th = (thick*(1-np.abs(s2)**edge)*np.minimum(1, W/(thick*1.5)))*np.interp(t2, [0, .06, .8, 1], [1, 1, .5+.5*max(tipthick, .5) if tipthick != .3 else .75, tipthick]); pf = bulge*W*np.cos(s2*np.pi/2)*np.abs(np.sin(s2*np.pi))
    top, bot = P+n*(th*.5+pf)[..., None], P-n*(th*.5-pf*.8)[..., None]
    k = np.arange(nv)[:, None]*(nu+1)+np.arange(nu); a, b, c, d = k.ravel(), k.ravel()+1, k.ravel()+nu+2, k.ravel()+nu+1; tt = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]); M = (nv+1)*(nu+1)
    v = np.concatenate([top.reshape(-1, 3), bot.reshape(-1, 3)]); tr = np.concatenate([tt, tt[:, ::-1]+M])
    if (np.cross(v[tt[:, 1]]-v[tt[:, 0]], v[tt[:, 2]]-v[tt[:, 0]])*n.reshape(-1, 3)[tt[:, 0]]).sum() < 0: tr = tr[:, ::-1]
    L = np.r_[0, np.cumsum(_L(np.diff(m, axis=0)))]; uv = np.stack([(s2*W).ravel(), np.broadcast_to(L[:, None], s2.shape).ravel()], 1); off = np.array([w.max()*2.1, 0])
    A = dict(s=np.tile(s2.ravel(), 2), t=np.tile(t2.ravel(), 2), side=np.r_[np.ones(M), np.zeros(M)], w=np.tile(np.broadcast_to(W, s2.shape).ravel(), 2))
    return Shape(name, v, _clean(v, tr), None, np.concatenate([uv, uv*[-1, 1]+off]), A, density, **kw)


def tube(name, pts, radius, seg=12, rings=24, up=(0, 0, 1), density=1.0, flat=1.0, wobble=None, **kw):
    """Round stem along a curve, closed at both ends when the radius goes to 0. attributes: s 0..1 around, t 0..1 along"""
    m = curve(pts, rings+1); t = np.linspace(0, 1, rings+1); r = np.maximum(interp(t, radius) if not callable(radius) else radius(t), 1e-5)
    T = np.gradient(m, axis=0); T /= _L(T)[:, None]; N = np.empty_like(m); u = np.asarray(up, float); u = u-T[0]*(u @ T[0]); N[0] = u/np.linalg.norm(u)
    from .glb import qfromto, qrot
    for i in range(1, len(m)): N[i] = qrot(qfromto(T[i-1], T[i]), N[i-1])
    S = np.cross(T, N); a = np.linspace(0, 2*np.pi, seg+1); s2, t2 = np.meshgrid(a, t); R = r[:, None]*(1 if wobble is None else wobble(s2, t2))
    P = m[:, None]+N[:, None]*(np.cos(s2)*R)[..., None]+S[:, None]*(np.sin(s2)*R*flat)[..., None]
    k = np.arange(rings)[:, None]*(seg+1)+np.arange(seg); a_, b, c, d = k.ravel(), k.ravel()+1, k.ravel()+seg+2, k.ravel()+seg+1; tr = np.concatenate([np.stack([a_, b, c], 1), np.stack([a_, c, d], 1)]); v = P.reshape(-1, 3)
    L = np.r_[0, np.cumsum(_L(np.diff(m, axis=0)))]; uv = np.stack([(s2/(2*np.pi)*2*np.pi*max(r.max()*.8, 1e-3)).ravel(), np.broadcast_to(L[:, None], s2.shape).ravel()], 1)
    return Shape(name, v, _clean(v, tr), None, uv, dict(s=(s2/(2*np.pi)).ravel(), t=t2.ravel()), density, **kw)


def ball(name, c, r, seg=20, rings=12, axis=(0, 0, 1), squash=None, density=1.0, **kw):
    """UV sphere with its pole along axis (texture centre = the pole facing the viewer). attributes: polar 0 at the pole..1, ang radians, lx ly position on the unit disc seen from the pole. r = (x, y, along the pole)"""
    from .glb import qfromto, qrot
    ph = np.linspace(0, np.pi, rings+1); th = np.linspace(0, 2*np.pi, seg+1); a, p = np.meshgrid(th, ph); d = np.stack([np.sin(p)*np.cos(a), np.sin(p)*np.sin(a), np.cos(p)], -1).reshape(-1, 3); rr = np.asarray(r, float)*np.ones(3); v = d*rr
    q = qfromto((0, 0, 1), axis); v = qrot(q, v)+np.asarray(c, float); k = np.arange(rings)[:, None]*(seg+1)+np.arange(seg); A, B, C, D = k.ravel(), k.ravel()+1, k.ravel()+seg+2, k.ravel()+seg+1
    tr = np.concatenate([np.stack([A, D, C], 1), np.stack([A, C, B], 1)]); pr = p.ravel(); hemi = pr <= np.pi/2+1e-6; R = rr.max(); e = np.where(hemi, pr, np.pi-pr)*R
    # two discs: front and back hemisphere
    ring = rings//2; front = (np.repeat(np.arange(rings), seg) < ring); tr2 = np.concatenate([tr[:len(tr)//2][front], tr[len(tr)//2:][front]]); trb = np.concatenate([tr[:len(tr)//2][~front], tr[len(tr)//2:][~front]])
    uvf = np.stack([np.cos(a.ravel())*pr*R, np.sin(a.ravel())*pr*R], 1); uvb = np.stack([np.cos(a.ravel())*(np.pi-pr)*R*-1+3.3*R, np.sin(a.ravel())*(np.pi-pr)*R], 1); M = len(v)
    v2 = np.concatenate([v, v]); s = Shape(name, v2, _clean(v2, np.concatenate([tr2, trb+M])), None, np.concatenate([uvf, uvb]), dict(polar=np.tile(pr/np.pi, 2), ang=np.tile(a.ravel(), 2), lx=np.tile(d[:, 0], 2), ly=np.tile(d[:, 1], 2)), density, **kw); return _compact(s)


def lathe(name, prof, c=(0, 0, 0), axis=(0, 0, 1), seg=36, split=None, density=1.0, **kw):
    """Turned shape. prof [(radius, height along axis), ...] from the front centre over the rim to the back centre; split = index of the profile point where the front texture ends (default: largest radius).
    attributes: r radius, ang radians, k profile position 0..1, front 1/0, lx ly metres in the plane"""
    from .glb import qfromto, qrot
    p = np.asarray(prof, float); m = len(p); sp = int(p[:, 0].argmax()) if split is None else split; L = np.r_[0, np.cumsum(_L(np.diff(p, axis=0)))]; a = np.linspace(0, 2*np.pi, seg+1); out = []; q = qfromto((0, 0, 1), axis); off = 0; V, T, U, A = [], [], [], []
    for lo, hi, fr in ((0, sp, 1), (sp, m-1, 0)):
        n = hi-lo+1; pp = p[lo:hi+1]; x = pp[:, None, 0]*np.cos(a); y = pp[:, None, 0]*np.sin(a); z = np.broadcast_to(pp[:, None, 1], x.shape); v = np.stack([x, y, z], -1).reshape(-1, 3); R = (L[lo:hi+1] if fr else L[-1]-L[lo:hi+1])[:, None]; u = np.stack([R*np.cos(a), R*np.sin(a)*(1 if fr else -1)], -1).reshape(-1, 2)
        k = np.arange(n-1)[:, None]*(seg+1)+np.arange(seg); i0, i1, i2, i3 = k.ravel(), k.ravel()+1, k.ravel()+seg+2, k.ravel()+seg+1; T.append(np.concatenate([np.stack([i0, i3, i2], 1), np.stack([i0, i2, i1], 1)])+off); off += len(v); V.append(v); U.append(u+(0 if fr else [L[sp]+L[-1]-L[sp]+.02, 0]))
        A.append(np.stack([np.broadcast_to(pp[:, None, 0], x.shape).ravel(), np.broadcast_to(a, x.shape).ravel(), np.broadcast_to(L[lo:hi+1, None]/L[-1], x.shape).ravel(), np.full(len(v), fr), x.ravel(), y.ravel()], 1))
    v = np.concatenate(V); t = _clean(v, np.concatenate(T)); A = np.concatenate(A); w = qrot(q, v)+np.asarray(c, float); return _compact(Shape(name, w, t, None, np.concatenate(U), dict(zip(('r', 'ang', 'k', 'front', 'lx', 'ly'), A.T)), density, **kw))


def _clean(v, t):
    a = _L(np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])); return t[a > 1e-11]


def _compact(s):
    u, inv = np.unique(s.t, return_inverse=True); s.v, s.n, s.uv = s.v[u], s.n[u], s.uv[u]; s.a = {k: x[u] for k, x in s.a.items()}; s.t = inv.reshape(-1, 3); return s


# ---------------------------------------------------------------- atlas and occlusion
def atlas(shapes, margin=.004):
    """packs all shapes into one 0..1 square, in place. Afterwards v points down as glTF wants."""
    import bpy
    from .blender import new_mesh
    off = 0; V, T, U = [], [], []
    for s in shapes: V.append(s.v); T.append(s.t+off); U.append(s.uv*np.sqrt(s.density)*.2); off += len(s.v)
    U = np.concatenate(U); U[:, 1] = 1-U[:, 1]; o = new_mesh('atlas', np.concatenate(V), np.concatenate(T), U); o.data.validate()
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data; vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); uv = np.empty(len(vi)*2); me.uv_layers.active.data.foreach_get('uv', uv); R = np.zeros((off, 2)); R[vi] = uv.reshape(-1, 2); R[:, 1] = 1-R[:, 1]
    d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d); i = 0; used = 0
    for s in shapes:
        s.uv = np.clip(R[i:i+len(s.v)], 0, 1); i += len(s.v); e1 = s.uv[s.t[:, 1]]-s.uv[s.t[:, 0]]; e2 = s.uv[s.t[:, 2]]-s.uv[s.t[:, 0]]; used += np.abs(e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]).sum()/2
    print(f'[atlas] {len(shapes)} shapes, {used*100:.0f}% of the texture used')


def occlusion(shapes, rays=64, dist=.45, groups=None, bias=.004):
    """stores attribute 'ao' (0 dark..1 open) and 'thin' (0 thick..1 thin) per vertex.
    groups: list of name lists; parts that move against each other go into different groups, otherwise a dark patch stays behind when they separate. Unlisted shapes form one more group."""
    if groups:
        import fnmatch
        left = list(shapes)
        for g in groups:
            now = [s for s in left if any(fnmatch.fnmatchcase(s.name, p) for p in g)]; left = [s for s in left if not any(s is x for x in now)]
            if now: occlusion(now, rays, dist, None, bias)
        if left: occlusion(left, rays, dist, None, bias)
        return
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    import os
    ck = _cache('ao', *[s.v for s in shapes], *[s.t for s in shapes], [rays, dist, bias, 2])
    if os.path.exists(ck):
        z = np.load(ck)
        for i, s in enumerate(shapes): s.a['ao'], s.a['thin'] = z[f'a{i}'], z[f'b{i}']
        return
    off = 0; V, T = [], []
    for s in shapes: V.append(s.v); T.append(s.t+off); off += len(s.v)
    bv = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist(), all_triangles=True)
    i = np.arange(rays)+.5; z = np.sqrt(1-i/rays); ph = i*np.pi*(3-5**.5); H = np.stack([np.sqrt(1-z*z)*np.cos(ph), np.sqrt(1-z*z)*np.sin(ph), z], 1)
    for s in shapes:
        ao = np.ones(len(s.v)); thin = np.zeros(len(s.v)); k = np.round(s.v/1e-5).astype(np.int64); _, first, inv = np.unique(np.concatenate([k, np.round(s.n*20).astype(np.int64)], 1), axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); A = np.ones(len(first)); B = np.zeros(len(first))
        for m, vi in enumerate(first):
            n = s.n[vi]; a = np.array([1., 0, 0]) if abs(n[0]) < .8 else np.array([0, 1., 0]); x = np.cross(a, n); x /= np.linalg.norm(x); y = np.cross(n, x); D = H @ np.stack([x, y, n]); o = Vector(s.v[vi]+n*bias); hit = 0.
            for d in D:
                r = bv.ray_cast(o, Vector(d), dist)
                if r[0] is not None: hit += 1-r[3]/dist*.75
            A[m] = 1-hit/rays; r = bv.ray_cast(Vector(s.v[vi]-n*bias), Vector(-n), .12); B[m] = 0 if r[0] is None else max(0, 1-r[3]/.12)
        s.a['ao'] = A[inv]; s.a['thin'] = B[inv]
    for s in shapes:                                                   # one smoothing pass removes single dark vertices in tight folds
        k = np.round(s.v/1e-5).astype(np.int64); _, inv = np.unique(k, axis=0, return_inverse=True); inv = inv.reshape(-1); m = inv.max()+1; e = inv[np.concatenate([s.t[:, [0, 1]], s.t[:, [1, 2]], s.t[:, [2, 0]]])]
        for n in ('ao', 'thin'):
            x = np.bincount(inv, s.a[n], m)/np.bincount(inv, minlength=m)
            for _ in range(2): q = np.bincount(e[:, 0], x[e[:, 1]], m)+np.bincount(e[:, 1], x[e[:, 0]], m); c = np.bincount(e[:, 0], minlength=m)+np.bincount(e[:, 1], minlength=m); x = np.where(c > 0, .5*x+.5*q/np.maximum(c, 1), x)
            s.a[n] = x[inv]
    np.savez(ck, **{f'a{i}': s.a['ao'] for i, s in enumerate(shapes)}, **{f'b{i}': s.a['thin'] for i, s in enumerate(shapes)})
