"""python finish.py <character> <low.npz> [--tex 1024] [--anim-only] : texel shading, weights, clips, .glb, cues."""
import importlib, json, os, sys, time
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path[:0] = [os.path.join(HERE, ".."), os.path.join(HERE, "..", "..", "pipeline")]
import numpy as np
from zkit import sdf as S
from artkit import glb, paint
from artkit.render import raster
from PIL import Image

OUT = os.path.join(ROOT, "art", "out", "zombies")
TEX = os.path.join(ROOT, "art", "zombies", "_tex")


def bl(a):
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


def shade(a):
    """All texels of one part: colour, normal, orm, glow."""
    mod, name, low, size = a
    C = importlib.import_module(mod)
    p = next(q for q in C.parts() if q.name == name)
    d = np.load(low)
    v, n, uv, t, ao = (d[f"{name}.{k}"] for k in ("v", "n", "uv", "t", "ao"))
    tg = glb.tangents(v, n, uv, t)
    tri, bary, _ = raster(uv * size, np.ones(len(uv)), t, size, size, np.ones(len(t), bool))
    pix = np.nonzero(tri.reshape(-1) >= 0)[0]
    tr = t[tri.reshape(-1)[pix]]
    b = bary.reshape(-1, 3)[pix]
    g = lambda x: (x[tr] * (b[..., None] if x.ndim > 1 else b)).sum(1)
    P0, N0, T0, A0 = g(v), g(n), g(tg[:, :3]), g(ao)
    sg = tg[tr[:, 0], 3]
    P = S.project(p.f, bl(P0).astype(S.F), 5, limit=.010)     # must really arrive: a texel left inside bakes as a stain
    f = p.f if p.bump is None else (lambda Q: p.f(Q) - p.bump(Q))
    G = S.sample(lambda Q: S.normals(f, Q, p.eps), P, 400000)
    col = np.clip(S.sample(p.col, P, 400000), 0, 1).astype(float)
    if p.cavity:
        ca, d0 = 0, p.f(P)
        for h, w in ((.005, .4), (.012, .35), (.026, .25)):
            ca = ca + w * np.clip((p.f(P + G * S.F(h)) - d0) / h, 0, 1)
        ca = S.sstep(.25, 1.0, ca)
    else:
        ca = np.ones(len(P))
    occ = np.clip(A0, 0, 1) * (1 - p.cavity * .55 * (1 - ca))
    # soft drawn-in shading: creases and the vertical fall-off asked for by the art bible
    grad = C.GRADIENT(P) if hasattr(C, "GRADIENT") else 1.0
    shadow = (1 - .34 * (1 - occ))
    tint = np.array([1.0, .93, 1.04])
    col = col * (shadow[:, None] ** (2 - tint)) * (np.asarray(grad)[..., None] if np.ndim(grad) else grad)
    # tangent space normal
    n3 = np.stack([G[:, 0], G[:, 2], -G[:, 1]], 1).astype(float)
    N = N0 / np.maximum(np.linalg.norm(N0, axis=1, keepdims=True), 1e-9)
    T = T0 - N * (T0 * N).sum(1, keepdims=True)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    Bt = np.cross(N, T) * sg[:, None]
    ts = np.stack([(n3 * T).sum(1), (n3 * Bt).sum(1), np.maximum((n3 * N).sum(1), .05)], 1)
    ts[:, :2] *= 1.35                # forms are drawn a little stronger than sculpted
    ts /= np.linalg.norm(ts, axis=1, keepdims=True)
    k = len(P)
    ro = p.rough(P) if callable(p.rough) else np.full(k, p.rough)
    me = p.metal(P) if callable(p.metal) else np.full(k, p.metal)
    gl = p.glow(P) if p.glow is not None else np.zeros((k, 3))
    return name, pix, col, ts, np.stack([occ, ro, me], 1), np.clip(gl, 0, 1)


def pad(img, ok, rounds=10):
    for _ in range(rounds):
        acc = np.zeros_like(img)
        cnt = np.zeros(ok.shape)
        for s in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            q = np.roll(ok, s, (0, 1))
            acc += np.roll(img, s, (0, 1)) * q[..., None]
            cnt += q
        new = ~ok & (cnt > 0)
        img[new] = acc[new] / cnt[new][:, None]
        ok = ok | new
    return img, ok


def textures(pool, mod, low, size, ss):
    C = importlib.import_module(mod)
    groups = {}
    for p in C.parts():
        groups.setdefault("body" if p.mat == "eyes" else p.mat, []).append(p.name)
    os.makedirs(TEX, exist_ok=True)
    big = size * ss
    for g, names in groups.items():
        im = {k: np.zeros((big, big, 3), np.float32) for k in ("base", "normal", "orm", "glow")}
        ok = np.zeros((big, big), bool)
        for name, pix, c, n, o, e in pool.imap_unordered(shade, [(mod, m, low, big) for m in names]):
            y, x = pix // big, pix % big
            ok[y, x] = True
            for k, a in (("base", c), ("normal", n), ("orm", o), ("glow", e)):
                im[k][y, x] = a
        base = os.path.join(TEX, f"{C.ID}_{g}")
        for k, a in im.items():
            a, full = pad(a, ok.copy(), 10)
            # average the supersampled texels in linear space
            a = a.reshape(size, ss, size, ss, 3).mean((1, 3))
            if k == "normal":
                l = np.linalg.norm(a, axis=-1, keepdims=True)
                a = np.where(l > .1, a / np.maximum(l, 1e-6), [0, 0, 1]) * .5 + .5
            elif k in ("base", "glow"):
                a = paint.srgb(a)
            if k == "glow" and not a.any():
                if os.path.exists(f"{base}_glow.png"):
                    os.remove(f"{base}_glow.png")
                continue
            Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f"{base}_{k}.png", optimize=True)
        print(f"[tex] {base}  coverage {ok.mean()*100:.0f}%", flush=True)


def lowest(joints, parts, tracks, n, skip=()):
    """Lowest vertex of the skinned mesh in every frame."""
    idx = {j.name: i for i, j in enumerate(joints)}
    LT, LR = glb.rest_local(joints)
    G = np.zeros((len(joints), n, 4, 4))
    for i, j in enumerate(joints):
        tr = tracks.get(j.name, {})
        m = glb.mat(tr.get("T", np.tile(LT[i], (n, 1))), tr.get("R", np.tile(LR[i], (n, 1))), tr.get("S", np.ones((n, 3))))
        G[i] = m if j.parent is None else G[idx[j.parent]] @ m
    out = np.full(n, 9.0)
    pos = np.array([j.pos for j in joints])
    for p in parts:
        if p.name in skip or p.name.startswith("star"):       # hidden at 1 star, must not lift the character
            continue
        jj, ww = glb.limit4(p.joints, p.weights)
        for k in range(n):
            R, T = G[:, k, 1, :3], G[:, k, 1, 3]                     # the y row is all that matters
            y = (((p.verts[:, None] - pos[jj]) * R[jj]).sum(-1) + T[jj]) * ww
            out[k] = min(out[k], y.sum(1).min())
    return out


def main():
    from multiprocessing import Pool
    mod, low = sys.argv[1], sys.argv[2]
    size = int(sys.argv[sys.argv.index("--tex") + 1]) if "--tex" in sys.argv else 1024
    C = importlib.import_module(mod)
    t0 = time.time()
    if "--anim-only" not in sys.argv:
        with Pool(8) as pool:
            textures(pool, mod, low, size, 1 if "--draft" in sys.argv else 2)
        print("textures", round(time.time() - t0, 1), "s", flush=True)
    d = np.load(low)
    rig = C.rig()
    names = [j[0] for j in rig.joints]
    joints = [glb.Joint(n, p, tuple(x)) for n, p, x in rig.joints]
    mats, midx = [], {}
    for p in C.parts():
        if p.mat not in midx:
            midx[p.mat] = len(mats)
            b = os.path.join(TEX, f"{C.ID}_" + ("body" if p.mat == "eyes" else p.mat))
            mats.append(glb.Material(p.mat, base=b + "_base.png", normal=b + "_normal.png", orm=b + "_orm.png", emissive=b + "_glow.png" if os.path.exists(b + "_glow.png") else None))
    acc = {}
    for p in C.parts():
        v = d[p.name + ".v"]
        w = p.W(bl(v).astype(S.F))
        M = np.zeros((len(v), len(names)))
        for k, a in w.items():
            M[:, names.index(k)] += a
        s = M.sum(1)
        assert s.min() > .5, (p.name, "unweighted vertices", s.min())
        acc.setdefault((p.node, p.mat), []).append((v, d[p.name + ".n"], d[p.name + ".uv"], d[p.name + ".t"], M / s[:, None]))
    parts = []
    for (node, m), L in acc.items():
        off = np.cumsum([0] + [len(x[0]) for x in L])
        M = np.concatenate([x[4] for x in L])
        o = np.argsort(-M, 1)[:, :4]
        parts.append(glb.Part(node + ("" if m != "eyes" else "_eyes"), *(np.concatenate([x[i] for x in L]) for i in range(3)),
                              np.concatenate([x[3] + off[i] for i, x in enumerate(L)]), o, np.take_along_axis(M, o, 1), midx[m], group=node))
    clips = C.clips(rig)
    attach = C.attach()
    k = getattr(C, "SCALE", 1.0)            # final size, so proportions can be tuned without touching the sculpt
    if k != 1.0:
        joints = [glb.Joint(j.name, j.parent, tuple(np.array(j.pos, float) * k)) for j in joints]
        for p in parts:
            p.verts = p.verts * k
        attach = {n: (j, tuple(np.array(x, float) * k)) for n, (j, x) in attach.items()}
        for c in clips.values():
            for tr in c["tracks"].values():
                if "T" in tr:
                    tr["T"] = tr["T"] * k
    for name, c in clips.items():
        n = int(round(c["length"] * 30)) + 1
        if c.get("ground"):
            a, b = c["ground"]
            y = lowest(joints, parts, c["tracks"], n, c.get("skip", ()))
            w = np.clip((np.arange(n) - a + 3) / 3, 0, 1) * (np.arange(n) <= b)
            c["tracks"]["root"]["T"] = c["tracks"]["root"]["T"] - np.stack([0 * y, y * w, 0 * y], 1)
        y = lowest(joints, parts, c["tracks"], n)
        print(f"[floor] {name:9s} lowest {y.min()*100:+5.1f} cm at {y.argmin():2d}, highest gap {y.max()*100:+5.1f} cm at {y.argmax():2d}")
    if getattr(C, "MIRROR", False):
        # author right-handed, ship left-handed: in battle the camera looks at the left side of the zombies
        fl = np.array([-1.0, 1, 1])
        sw = lambda n: n if n is None else n[:-2] + (".R" if n.endswith(".L") else ".L") if n.endswith((".L", ".R")) else n
        joints = [glb.Joint(sw(j.name), sw(j.parent), tuple(np.array(j.pos) * fl)) for j in joints]
        for p in parts:
            p.verts, p.normals, p.tris = p.verts * fl, p.normals * fl, p.tris[:, ::-1]
        attach = {k: (sw(j), tuple(np.array(x, float) * fl)) for k, (j, x) in attach.items()}
        for c in clips.values():
            c["tracks"] = {sw(j): {k: a * (fl if k == "T" else [1, -1, -1, 1] if k == "R" else 1) for k, a in tr.items()} for j, tr in c["tracks"].items()}
    dest = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(OUT, getattr(C, "SUB", ""))
    path = os.path.join(dest, C.ID + ".glb")
    glb.write(path, joints, parts, mats, {k: glb.Clip(c["length"], loop=c["loop"], hits=c["hits"], section=c["section"], hold=c.get("hold"), tracks=c["tracks"]) for k, c in clips.items()}, attach)
    side = path[:-4] + ".cues.json"             # extra repeatable parts agreed with the engine
    if any(c.get("cues") for c in clips.values()):
        q = json.load(open(side, encoding="utf-8"))
        for k, c in clips.items():
            q.setdefault(k, {}).update(c["cues"]) if c.get("cues") else None
        json.dump(q, open(side, "w", encoding="utf-8"), ensure_ascii=False)
    print("total", round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    main()
