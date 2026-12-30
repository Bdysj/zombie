"""Blender stage: decimate the sculpt, seat it on the sdf, unwrap, pack, bake occlusion.
blender -b --factory-startup -P lowpoly.py -- <character> <hi.npz> <low.npz>"""
import importlib, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, ".."), os.path.join(HERE, "..", "..", "pipeline")]
import numpy as np
from zkit import sdf as S
from artkit import geo


def charts(P, N, t, part, given=None):
    """One label per triangle: from the part, or front/back; small islands join their neighbours."""
    c, n = P[t].mean(1), N[t].mean(1)
    lab = given if given is not None else np.asarray(part.chart(c, n)).astype(int) if part.chart else (n[:, 1] > 0).astype(int)
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    f = np.tile(np.arange(len(t)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, f = e[o], f[o]
    s = np.nonzero((e[1:] == e[:-1]).all(1))[0]
    A, Bb = f[s], f[s + 1]

    def comps():
        p = np.arange(len(t))
        k = lab[A] == lab[Bb]
        a, b = A[k], Bb[k]
        while True:
            m = np.minimum(p[a], p[b])
            q = p.copy()
            np.minimum.at(q, a, m)
            np.minimum.at(q, b, m)
            q = q[q]
            if (q == p).all():
                return p
            p = q
    for _ in range(0 if given is not None else 6):          # smooth the border
        votes = np.zeros((len(t), lab.max() + 1))
        np.add.at(votes, (A, lab[Bb]), 1)
        np.add.at(votes, (Bb, lab[A]), 1)
        top = votes.argmax(1)
        flip = votes.max(1) >= 2
        lab = np.where(flip, top, lab)
    for _ in range(12):         # absorb crumbs
        p = comps()
        ids, cnt = np.unique(p, return_counts=True)
        size = dict(zip(ids, cnt))
        small = np.array([size[i] for i in p]) < (1 if given is not None else max(10, len(t) * .012))
        k = small[A] & ~small[Bb] & (lab[A] != lab[Bb])
        j = small[Bb] & ~small[A] & (lab[A] != lab[Bb])
        if not (k.any() or j.any()):
            break
        lab[A[k]] = lab[Bb[k]]
        lab[Bb[j]] = lab[A[j]]
    return lab, comps()


def unwrap(s, P, N, part):
    """Try the charts as given; every island that cannot be flattened is cut in two across its widest spread of normals."""
    lab, comp = charts(P, N, s.t, part)
    dens = {int(l): part.uvs.get(int(l), 1.0) for l in np.unique(lab)}
    for attempt in range(16):
        best, score, ids, how, a3 = flatten(s, comp)
        bad = [i for i in range(len(ids)) if score[i] > .08]
        if not bad:
            break
        if attempt > 5:
            print(f"LOW   {part.name} attempt {attempt}: {len(bad)} bad islands of", sorted(int((comp == ids[i]).sum()) for i in bad)[-6:], "triangles", flush=True)
        fn = np.cross(s.v[s.t[:, 1]] - s.v[s.t[:, 0]], s.v[s.t[:, 2]] - s.v[s.t[:, 0]])
        fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
        lab = lab.copy()
        for i in bad:
            k = np.nonzero(comp == ids[i])[0]
            n = fn[k] - fn[k].mean(0)
            w, V = np.linalg.eigh(n.T @ n)
            side = n @ V[:, 2] > 0
            if attempt > 3 and attempt % 2:          # normals did not separate it: cut across its longest extent
                c = s.v[s.t[k]].mean(1)
                c = c - c.mean(0)
                w, V = np.linalg.eigh(c.T @ c)
                side = c @ V[:, 2] > np.median(c @ V[:, 2])
            if side.all() or not side.any():
                c = s.v[s.t[k]].mean(1)
                side = c[:, 0] > np.median(c[:, 0])
            new = int(lab.max()) + 1
            dens[new] = dens[int(lab[k[0]])]
            lab[k[side]] = new
        lab, comp = charts(P, N, s.t, part, lab)
    else:
        raise AssertionError((part.name, "unwrap failed", score.max()))
    p3 = s.v[s.t]
    out, shift = np.zeros_like(best), 0.0
    for i, c in enumerate(ids):
        k = comp == c
        q = best[k]
        a = (q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 1, 1] - q[:, 0, 1]) * (q[:, 2, 0] - q[:, 0, 0])
        q = q * np.sqrt(a3[k].sum() / max(np.abs(a).sum(), 1e-12)) * dens[int(np.bincount(lab[k]).argmax())]
        if a.sum() < 0:
            q = q * [-1, 1]
        lo, hi = q.reshape(-1, 2).min(0), q.reshape(-1, 2).max(0)
        out[k] = q - lo + [shift, 0]
        shift += (hi - lo)[0] + .01
    vals, cnt = np.unique(how, return_counts=True)
    print(f"LOW   {len(ids)} islands, worst damage {score.max()*100:.1f}%, " + " ".join(f"{a}:{b}" for a, b in zip(vals, cnt)), flush=True)
    vi = s.t.reshape(-1)
    geo._resplit(s, vi, out.reshape(-1, 2))


def folded(T, w):
    """Share of an island lying on top of itself: two places on the body would then share one piece of paint."""
    n = len(T)
    if n < 2:
        return 0.0
    e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    D = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    ok = np.abs(D) > 1e-14
    D = np.where(ok, D, 1)
    hit = np.zeros(n, bool)
    for bc in ((1/3, 1/3, 1/3), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8)):
        p = np.einsum("j,ijk->ik", np.array(bc), T)
        for a in range(0, n, 512):
            d = p[a:a + 512, None] - T[None, :, 0]
            u = (d[..., 0] * e2[:, 1] - d[..., 1] * e2[:, 0]) / D
            v = (e1[:, 0] * d[..., 1] - e1[:, 1] * d[..., 0]) / D
            m = (u > 1e-3) & (v > 1e-3) & (u + v < 1 - 1e-3) & ok
            k = np.arange(a, min(a + 512, n))
            m[np.arange(len(k)), k] = False
            hit[k] |= m.any(1)
    return float((w * hit).sum() / max(w.sum(), 1e-12))


def flatten(s, comp):
    import bpy
    from artkit.blender import new_mesh
    o = new_mesh("uv", s.v, s.t)
    me = o.data
    ek = {}
    fe = np.sort(np.concatenate([s.t[:, [0, 1]], s.t[:, [1, 2]], s.t[:, [2, 0]]]), 1)
    for (a, b), c in zip(fe, np.tile(comp, 3)):
        ek.setdefault((int(a), int(b)), set()).add(int(c))
    for e in me.edges:
        e.use_seam = len(ek.get(tuple(sorted(e.vertices)), ())) != 1
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    vi = np.empty(len(me.loops), int)
    me.loops.foreach_get("vertex_index", vi)
    p3 = s.v[s.t]
    fn = np.cross(p3[:, 1] - p3[:, 0], p3[:, 2] - p3[:, 0])
    a3 = np.linalg.norm(fn, axis=1)
    ids, inv = np.unique(comp, return_inverse=True)
    A3 = np.bincount(inv, a3)

    def area(T):
        d1, d2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
        return d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]

    def judge(T):
        """Share of each island that is flipped, collapsed or blown up; and the sign of the island."""
        a = np.nan_to_num(area(np.nan_to_num(T)))
        a[np.abs(a) > 1e6] = 0
        sg = np.sign(np.bincount(inv, a))
        r = a * sg[inv] / np.maximum(a3, 1e-12)
        med = np.array([np.median(np.abs(r[inv == i])) for i in range(len(ids))])
        q = r / np.maximum(med[inv], 1e-12)
        worst = np.array([q[inv == i].max() for i in range(len(ids))])
        bad = np.bincount(inv, a3 * ((q < .10) | (q > 8))) / A3 + (worst > 40) * .5 + (med < 1e-9) * 1.0
        bad = bad + np.array([folded(np.nan_to_num(T[inv == i]), a3[inv == i]) for i in range(len(ids))]) * 8
        return bad, sg

    best, score, sign, how = None, None, None, None
    for method in ("MINIMUM_STRETCH", "ANGLE_BASED", "CONFORMAL", "FLAT"):
        if method == "FLAT":            # last resort: look at the island along its mean normal
            T = np.zeros((len(s.t), 3, 2))
            for i in range(len(ids)):
                k = inv == i
                n = fn[k].sum(0)
                n /= max(np.linalg.norm(n), 1e-12)
                x = np.cross((0, 1.0, 0) if abs(n[1]) < .9 else (1.0, 0, 0), n)
                x /= np.linalg.norm(x)
                T[k] = np.stack([p3[k] @ x, p3[k] @ np.cross(n, x)], -1)
        else:
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.unwrap(method=method, fill_holes=True, margin=0.0)
            bpy.ops.object.mode_set(mode="OBJECT")
            uv = np.empty(len(vi) * 2)
            me.uv_layers.active.data.foreach_get("uv", uv)
            T = uv.reshape(-1, 3, 2).copy()
        b, g = judge(T)
        T = np.nan_to_num(T)
        if best is None:
            best, score, sign, how = T, b, g, [method] * len(ids)
        else:
            for i in np.nonzero(b < score - .02)[0]:
                best[inv == i], score[i], sign[i], how[i] = T[inv == i], b[i], g[i], method
        if score.max() < .02:
            break
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return best, score, ids, how, a3 / 2


mod, src, out = sys.argv[sys.argv.index("--") + 1:][:3]
C = importlib.import_module(mod)
hi = np.load(src)
shapes = {}
for p in C.parts():
    v, q = hi[p.name + ".v"].astype(np.float64), hi[p.name + ".q"]
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    # to glTF axes for the shared kit
    g = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    if p.tris and len(t) > p.tris:
        g, t = geo._decimate(g, t, p.tris)
    for k in (1.5, 2.1, 2.8):        # pinched gaps jam the decimation: sculpt again on a coarser grid until it obeys
        if not p.tris or len(t) <= p.tris * 1.12 + 20:
            break
        cv, cq = S.mesh(p.f, p.lo, p.hi, p.step * k)
        ct = np.concatenate([cq[:, [0, 1, 2]], cq[:, [0, 2, 3]]])
        cg, ct = geo._decimate(np.stack([cv[:, 0], cv[:, 2], -cv[:, 1]], 1).astype(float), ct, p.tris)
        print(f"LOW   {p.name}: {len(t)} instead of {p.tris}, coarser grid gives {len(ct)}", flush=True)
        if len(ct) < len(t):
            g, t = cg, ct
    # loose splinters left by the decimation float beside the body: drop them
    q = np.arange(len(g))
    while True:
        r = q.copy()
        for i in range(3):
            np.minimum.at(r, t[:, i], q[t].min(1))
        r = r[r]
        if (r == q).all():
            break
        q = r
    ids, inv, cnt = np.unique(q[t[:, 0]], return_inverse=True, return_counts=True)
    if (cnt < 12).any() and not (cnt < 12).all():
        print(f"LOW   {p.name}: dropped {int((cnt < 12).sum())} splinters", flush=True)
        t = t[cnt[inv.reshape(-1)] >= 12]
        u, k = np.unique(t, return_inverse=True)
        g, t = g[u], k.reshape(-1, 3)
    b = np.stack([g[:, 0], -g[:, 2], g[:, 1]], 1).astype(S.F)
    b = S.project(p.f, b, 3)
    n = S.normals(p.f, b, .0028)
    g = np.stack([b[:, 0], b[:, 2], -b[:, 1]], 1).astype(float)
    ng = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1).astype(float)
    fn = np.cross(g[t[:, 1]] - g[t[:, 0]], g[t[:, 2]] - g[t[:, 0]])
    t = t[np.linalg.norm(fn, axis=1) > 1e-10]
    s = geo.Shape(p.name, g, t, ng, density=p.density, part=p.node)
    unwrap(s, b, n, p)
    shapes.setdefault(p.mat if p.mat != "eyes" else "body", []).append(s)
    print("LOW", p.name, len(s.t), flush=True)
every = [s for L in shapes.values() for s in L]
rest = getattr(C, "AO_ALONE", ())
geo.occlusion(every, rays=48, dist=.32, groups=rest)
data = {}
for m, L in shapes.items():
    geo.atlas(L, margin=.0035)
    for s in L:
        for k in ("v", "n", "uv", "t"):
            data[s.name + "." + k] = getattr(s, k)
        data[s.name + ".ao"] = s.a["ao"]
np.savez(out, **data)
print("LOWPOLY total tris", sum(len(s.t) for s in every))
