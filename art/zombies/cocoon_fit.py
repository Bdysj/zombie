"""Measures every finished zombie and writes how large the wrap has to be around its centre point."""
import glob, json, os, sys
import numpy as np
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
sys.path.insert(0, os.path.join(R, "art", "pipeline"))
from artkit import glb

out = {}
for p in sorted(glob.glob(os.path.join(R, "art", "out", "zombies", "*.glb"))):
    M = glb.Model(p)
    names = [M.nodes[j]["name"] for j in M.g["skins"][0]["joints"]]
    core = [i for i, n in enumerate(names) if n.split(".")[0] in ("hips", "spine", "chest", "belly", "armor", "clav", "hem")]
    G = M.globals("idle", 0)
    c = G[M.name2node["center"]][:3, 3]
    V = []
    for q, v, n in M.posed("idle", 0):
        w = (q["w"] * np.isin(q["j"], core)).sum(1)
        V.append(v[w > .6])
    V = np.concatenate(V)
    lo, hi = np.percentile(V, [1.5, 98.5], axis=0)
    mid = (lo + hi) / 2
    size = (hi - lo) * [1.12, 1.06, 1.14]
    inv = np.linalg.inv(G[M.name2node["center"]])
    out[os.path.basename(p)[:-4]] = dict(offset=[round(float(x), 3) for x in (inv @ [*mid, 1])[:3]], scale=[round(float(x), 3) for x in size])
f = os.path.join(R, "art", "out", "zombies", "fx", "cocoon.fit.json")
json.dump(out, open(f, "w"), indent=1)
print(json.dumps(out))
