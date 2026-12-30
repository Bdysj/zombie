"""Make room for ornament faces within CONTRACT.md §13. Work on the copy only.

Collapse short, flat interior edges between vertices with identical skinning.
No seam vertices, UV flips, weight changes, repeated edits of one triangle,
or moves across a crease. Leave the eyes, individual props and star parts alone.
"""
import re
import numpy as np


def count_faces(model, extra):
    result = np.zeros(5, dtype=int)
    for p in model.prims:
        part = re.fullmatch(r"star([1-5])(?:to([1-5]))?", p["name"])
        lo,hi = (int(part[1])-1, int(part[2] or 5)) if part else (0,5)
        result[lo:hi] += len(p["t"])
        if p["material"] == 0:
            result[lo:hi] += len(extra.get(p["name"], ()))
    return result


def cross2(a,b):
    return a[:,0]*b[:,1] - a[:,1]*b[:,0]


def compact(model, extra):
    over = count_faces(model, extra) - [14000,18000,18000,18000,18000]
    if over.max() <= 0:
        return {}
    needed = (over.max()+1)//2
    p = model.prims[0]
    v,n,t,u,j,w = [p[k] for k in ("v","n","t","uv","j","w")]
    raw = np.vstack([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]])
    edges, counts = np.unique(np.sort(raw,axis=1),axis=0,return_counts=True)
    seam = np.unique(edges[counts != 2])
    a,b = edges[np.isin(edges,seam,invert=True).all(1)].T
    distance = np.linalg.norm(v[a]-v[b],axis=1)
    cosine = (n[a]*n[b]).sum(1)
    valid = (j[a]==j[b]).all(1) & (w[a]==w[b]).all(1) & (distance<.04) & (cosine>.91)
    order = np.argsort(distance*(1.02-cosine),kind="stable")
    incident = [set() for _ in v]
    neighbors = [set() for _ in v]
    for i,face in enumerate(t):
        for k in face:
            incident[k].add(i)
            neighbors[k].update(face)
    blocked = set()
    keep = np.ones(len(t),bool)
    remap = np.arange(len(v))
    for idx in order[valid[order]]:
        left,right = a[idx],b[idx]
        if left in blocked or right in blocked:
            continue
        if len(neighbors[left] & neighbors[right]) != 4:
            continue
        for old,new in ((left,right),(right,left)):
            affected = t[sorted(incident[old] - incident[new])]
            rows,cols = np.nonzero(affected==old)
            k,l = affected[rows,(cols+1)%3],affected[rows,(cols+2)%3]
            before = np.cross(v[k]-v[old], v[l]-v[old])
            after = np.cross(v[k]-v[new], v[l]-v[new])
            size = np.linalg.norm(before,axis=1)*np.linalg.norm(after,axis=1)
            if np.any((before*after).sum(1) <= .955*size):
                continue
            uv0 = cross2(u[k]-u[old], u[l]-u[old])
            uv1 = cross2(u[k]-u[new], u[l]-u[new])
            if np.any(uv0*uv1 <= .16*uv0**2):
                continue
            keep[list(incident[old] & incident[new])] = False
            remap[old] = new
            blocked.update(neighbors[old])
            blocked.update(neighbors[new])
            needed -= 1
            break
        if not needed:
            break
    if needed:
        raise ValueError(f"Unable to free {needed*2} more faces safely")
    used, indices = np.unique(remap[t[keep]], return_inverse=True)
    base = model.g["meshes"][model.nodes[p["node"]]["mesh"]]["primitives"][0]
    packed = {idx:model.acc(idx)[used] for idx in base["attributes"].values()}
    idx = base["indices"]
    packed[idx] = indices.reshape(-1,1).astype(model.acc(idx).dtype)
    return packed

