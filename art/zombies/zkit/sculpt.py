"""python sculpt.py <character> <hi.npz> [step scale] [names] : mesh every part in parallel."""
import importlib, os, sys, time
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np
from zkit import sdf as S


def work(a):
    mod, name, scale = a
    t = time.time()
    p = next(q for q in importlib.import_module(mod).parts() if q.name == name)
    ext = float((np.asarray(p.hi) - np.asarray(p.lo)).max())
    v, q = S.mesh(p.f, p.lo, p.hi, min(p.step * scale, ext / 45))
    n = len(v)
    r = p.rough(v) if callable(p.rough) else np.full(n, p.rough)
    return name, v, q, np.clip(p.col(v), 0, 1), r, time.time() - t


if __name__ == "__main__":
    from multiprocessing import Pool
    mod, out = sys.argv[1], sys.argv[2]
    scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
    names = [p.name for p in importlib.import_module(mod).parts()]
    data = {}
    if len(sys.argv) > 4:
        data = dict(np.load(out)) if os.path.exists(out) else {}
        only = sys.argv[4].split(",")
    else:
        only = names
    with Pool(8) as p:
        res = p.map(work, [(mod, n, scale) for n in names if n in only], chunksize=1)
    for name, v, q, c, r, t in res:
        print(f"{name:14s} {len(v):7d} verts {t:5.1f}s")
        data.update({name + ".v": v, name + ".q": q, name + ".c": c, name + ".r": r})
    data = {k: d for k, d in data.items() if k in ("v", "q", "c", "r") or k.rsplit(".", 1)[0] in names}
    n, V, Q, C, R = 0, [], [], [], []
    for m in names:
        if m + ".v" in data:
            V.append(data[m + ".v"]); Q.append(data[m + ".q"] + n); C.append(data[m + ".c"]); R.append(data[m + ".r"]); n += len(V[-1])
    data.update(v=np.concatenate(V), q=np.concatenate(Q), c=np.concatenate(C), r=np.concatenate(R))
    np.savez(out, **data)
