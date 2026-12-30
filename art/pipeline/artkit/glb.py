"""Writes and reads the character .glb files of this project (pure numpy, no bpy).

Axes are glTF axes everywhere: Y up, +Z is the direction the character faces, metres.

    from artkit import glb
    glb.write(out, joints, parts, materials, clips, attach)

joints     list of glb.Joint in parent-before-child order
parts      list of glb.Part; every part becomes its own mesh node on the one shared skin
materials  list of glb.Material (max 3)
clips      dict name -> glb.Clip with per-frame tracks
attach     dict name -> (joint name, world position in rest pose)
"""
import json, os, struct
from dataclasses import dataclass, field
import numpy as np

FPS = 30


# ---------------------------------------------------------------- small maths
def qmul(a, b):
    a = np.asarray(a, float); b = np.asarray(b, float)
    x1, y1, z1, w1 = np.moveaxis(a, -1, 0); x2, y2, z2, w2 = np.moveaxis(b, -1, 0)
    return np.stack([w1*x2 + x1*w2 + y1*z2 - z1*y2,
                     w1*y2 - x1*z2 + y1*w2 + z1*x2,
                     w1*z2 + x1*y2 - y1*x2 + z1*w2,
                     w1*w2 - x1*x2 - y1*y2 - z1*z2], -1)


def qinv(q):
    return np.asarray(q, float) * np.array([-1, -1, -1, 1.0])


def qnorm(q):
    q = np.asarray(q, float)
    return q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-12)


def qaxis(axis, deg):
    axis = np.asarray(axis, float); axis = axis / max(np.linalg.norm(axis), 1e-12)
    h = np.radians(deg) / 2
    return np.array([*(axis * np.sin(h)), np.cos(h)])


def qeuler(x=0, y=0, z=0):
    """Degrees. Roll z first, then nod x, then turn y."""
    return qmul(qaxis((0, 1, 0), y), qmul(qaxis((1, 0, 0), x), qaxis((0, 0, 1), z)))


def qrot(q, v):
    q = np.asarray(q, float); v = np.asarray(v, float)
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def qfromto(a, b):
    a = np.asarray(a, float); b = np.asarray(b, float)
    a = a / max(np.linalg.norm(a), 1e-12); b = b / max(np.linalg.norm(b), 1e-12)
    d = float(a @ b)
    if d < -0.99999:
        p = np.cross(a, (1, 0, 0) if abs(a[0]) < .9 else (0, 1, 0))
        return qaxis(p, 180)
    return qnorm(np.array([*np.cross(a, b), 1 + d]))


def qslerp(a, b, t):
    a = qnorm(a); b = qnorm(b); d = float(a @ b)
    if d < 0: b, d = -b, -d
    if d > .9995: return qnorm(a + (b - a) * t)
    th = np.arccos(np.clip(d, -1, 1))
    return (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)


def qfrommat(m):
    m = np.asarray(m, float); t = np.trace(m[:3, :3])
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(m[2, 1]-m[1, 2])/s, (m[0, 2]-m[2, 0])/s, (m[1, 0]-m[0, 1])/s, s/4]
    else:
        i = int(np.argmax(np.diag(m)[:3])); j, k = (i+1) % 3, (i+2) % 3
        s = np.sqrt(max(m[i, i]-m[j, j]-m[k, k]+1, 1e-12)) * 2
        q = [0, 0, 0, (m[k, j]-m[j, k])/s]; q[i] = s/4
        q[j] = (m[j, i]+m[i, j])/s; q[k] = (m[k, i]+m[i, k])/s
    return qnorm(q)


def mat(t, q, s):
    """4x4 matrices from T,R,S; works on stacks."""
    t = np.asarray(t, float); q = qnorm(q); s = np.asarray(s, float)
    x, y, z, w = np.moveaxis(q, -1, 0)
    r = np.stack([np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], -1),
                  np.stack([2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], -1),
                  np.stack([2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], -1)], -2)
    m = np.zeros(r.shape[:-2] + (4, 4)); m[..., :3, :3] = r * s[..., None, :]
    m[..., :3, 3] = t; m[..., 3, 3] = 1
    return m


# ---------------------------------------------------------------- data
@dataclass
class Joint:
    name: str
    parent: str | None
    pos: tuple                      # rest position, WORLD space
    rot: tuple = (0, 0, 0, 1)       # rest orientation, WORLD space. Identity keeps x=nod y=turn z=tilt.
    tip: tuple | None = None        # rest world position of the end of the bone (springs, auto weights)


@dataclass
class Part:
    name: str                       # node name; the engine can hide or detach it by this name
    verts: np.ndarray
    normals: np.ndarray
    uvs: np.ndarray                 # glTF convention: v=0 is the TOP row of the image
    tris: np.ndarray
    joints: np.ndarray              # (n,k) indices into the joint list, any k
    weights: np.ndarray             # (n,k)
    material: int = 0
    tangents: np.ndarray | None = None   # computed from the uvs when missing
    group: str | None = None        # parts with the same group become primitives of one node


@dataclass
class Material:
    name: str
    base: object = (1, 1, 1, 1)     # png path or linear rgba factor
    normal: str | None = None
    orm: str | None = None          # png: R occlusion, G roughness, B metallic
    rough: float = 1.0
    metal: float = 1.0
    emissive: object = None         # png path or linear rgb
    emissive_factor: tuple = (1, 1, 1)
    normal_scale: float = 1.0
    double_sided: bool = False


@dataclass
class Clip:
    length: float
    loop: bool = False
    hits: list = field(default_factory=list)      # FRAME numbers at 30 fps, goes to <id>.cues.json
    tracks: dict = field(default_factory=dict)    # joint -> dict(T=(n,3), R=(n,4), S=(n,3)), LOCAL values, n = frames at FPS
    section: tuple | None = None                  # ultimate only: (first, last) frame of the part that repeats
    hold: tuple | None = None                     # press-type ultimate: (first, last) frame of the waiting part; last == section[0]


def rest_local(joints):
    idx = {j.name: i for i, j in enumerate(joints)}
    T, R = [], []
    for j in joints:
        if j.parent is None:
            T.append(np.array(j.pos, float)); R.append(qnorm(j.rot))
        else:
            p = joints[idx[j.parent]]; qi = qinv(qnorm(p.rot))
            T.append(qrot(qi, np.subtract(j.pos, p.pos))); R.append(qnorm(qmul(qi, qnorm(j.rot))))
    return np.array(T), np.array(R)


def tangents(v, n, uv, tris):
    p0, p1, p2 = (v[tris[:, i]] for i in range(3)); w0, w1, w2 = (uv[tris[:, i]] for i in range(3))
    e1, e2 = p1-p0, p2-p0; d1, d2 = w1-w0, w2-w0
    r = d1[:, 0]*d2[:, 1] - d2[:, 0]*d1[:, 1]
    s = np.where(np.abs(r) < 1e-14, 0, 1/np.where(np.abs(r) < 1e-14, 1, r))[:, None]
    t = (e1*d2[:, 1:2] - e2*d1[:, 1:2]) * s; b = (e2*d1[:, 0:1] - e1*d2[:, 0:1]) * s
    area = np.abs(r)[:, None]
    T = np.zeros_like(v, dtype=float); B = np.zeros_like(T)
    for i in range(3):
        np.add.at(T, tris[:, i], t*area); np.add.at(B, tris[:, i], b*area)
    T = T - n * (T*n).sum(1, keepdims=True); l = np.linalg.norm(T, axis=1, keepdims=True)
    alt = np.cross(n, np.where(np.abs(n[:, :1]) < .9, [[1., 0, 0]], [[0, 1., 0]]))
    T = np.where(l > 1e-9, T/np.maximum(l, 1e-9), alt/np.maximum(np.linalg.norm(alt, axis=1, keepdims=True), 1e-9))
    # glTF bitangent is cross(n,t)*w and points along -v of the image, i.e. +v up
    h = np.where((np.cross(n, T) * -B).sum(1) < 0, -1.0, 1.0)
    return np.concatenate([T, h[:, None]], 1).astype(np.float32)


def limit4(j, w):
    j = np.asarray(j); w = np.asarray(w, float)
    if w.shape[1] < 4:
        pad = 4 - w.shape[1]
        j = np.pad(j, ((0, 0), (0, pad))); w = np.pad(w, ((0, 0), (0, pad)))
    o = np.argsort(-w, 1)[:, :4]
    j = np.take_along_axis(j, o, 1).astype(np.uint8); w = np.take_along_axis(w, o, 1)
    w[w < .004] = 0
    w = (w / np.maximum(w.sum(1, keepdims=True), 1e-9)).astype(np.float32)
    w[:, 0] = 1 - w[:, 1:].sum(1)
    j[w == 0] = 0
    return j, w


# ---------------------------------------------------------------- writer
class _Buf:
    def __init__(s): s.b = bytearray(); s.views = []; s.acc = []

    def view(s, data, target=None):
        while len(s.b) % 4: s.b.append(0)
        v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(data))
        if target: v['target'] = target
        s.b += data; s.views.append(v); return len(s.views)-1

    def add(s, a, kind, target=None, minmax=False):
        ct = {'float32': 5126, 'uint8': 5121, 'uint16': 5123, 'uint32': 5125}[str(a.dtype)]
        d = dict(bufferView=s.view(a.tobytes(), target), componentType=ct, count=len(a), type=kind)
        if minmax:
            f = a.reshape(len(a), -1); d['min'] = f.min(0).tolist(); d['max'] = f.max(0).tolist()
        s.acc.append(d); return len(s.acc)-1


def write(out, joints, parts, materials, clips, attach=None, char_id=None):
    char_id = char_id or os.path.splitext(os.path.basename(out))[0]
    assert len(joints) <= 64, f'{len(joints)} joints, limit 64'
    assert len(materials) <= 3, 'max 3 materials'
    buf = _Buf(); g = dict(asset=dict(version='2.0', generator='artkit'), scene=0)
    idx = {j.name: i for i, j in enumerate(joints)}
    LT, LR = rest_local(joints)
    nodes = []
    for i, j in enumerate(joints):
        n = dict(name=j.name)
        if np.abs(LT[i]).max() > 1e-9: n['translation'] = LT[i].tolist()
        if np.abs(LR[i][:3]).max() > 1e-9: n['rotation'] = LR[i].tolist()
        nodes.append(n)
    for i, j in enumerate(joints):
        if j.parent is not None: nodes[idx[j.parent]].setdefault('children', []).append(i)
    roots = [i for i, j in enumerate(joints) if j.parent is None]
    assert len(roots) == 1, 'exactly one root joint'
    for name, (jn, pos) in (attach or {}).items():
        J = joints[idx[jn]]
        nodes.append(dict(name=name, translation=qrot(qinv(qnorm(J.rot)), np.subtract(pos, J.pos)).tolist()))
        nodes[idx[jn]].setdefault('children', []).append(len(nodes)-1)
    ibm = np.linalg.inv(mat(np.array([j.pos for j in joints], float), np.array([j.rot for j in joints], float), np.ones((len(joints), 3))))
    ibm[:, 3] = [0, 0, 0, 1]
    g['skins'] = [dict(name='skin', joints=list(range(len(joints))), skeleton=roots[0],
                       inverseBindMatrices=buf.add(np.transpose(ibm, (0, 2, 1)).astype(np.float32).reshape(-1, 16), 'MAT4'))]
    # images, textures, materials
    images, texs = [], {}
    def tex(p):
        if p not in texs:
            with open(p, 'rb') as f: data = f.read()
            images.append(dict(name=os.path.splitext(os.path.basename(p))[0], mimeType='image/png', bufferView=buf.view(data)))
            texs[p] = len(images)-1
        return texs[p]
    mats = []
    for m in materials:
        pbr = dict(roughnessFactor=m.rough, metallicFactor=m.metal)
        if isinstance(m.base, str): pbr['baseColorTexture'] = dict(index=tex(m.base))
        else: pbr['baseColorFactor'] = [float(c) for c in m.base]
        d = dict(name=m.name, pbrMetallicRoughness=pbr)
        if m.orm: pbr['metallicRoughnessTexture'] = dict(index=tex(m.orm)); d['occlusionTexture'] = dict(index=tex(m.orm))
        if m.normal: d['normalTexture'] = dict(index=tex(m.normal), scale=m.normal_scale)
        if isinstance(m.emissive, str): d['emissiveTexture'] = dict(index=tex(m.emissive)); d['emissiveFactor'] = list(m.emissive_factor)
        elif m.emissive is not None: d['emissiveFactor'] = list(m.emissive)
        if m.double_sided: d['doubleSided'] = True
        mats.append(d)
    g['materials'] = mats
    if images:
        g['images'] = images; g['samplers'] = [dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)]
        g['textures'] = [dict(source=i, sampler=0) for i in range(len(images))]
    # meshes
    meshes, order = {}, []
    tri_total = 0
    for p in parts:
        v = np.asarray(p.verts, np.float32); n = np.asarray(p.normals, float)
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        n[np.linalg.norm(n, axis=1) < .5] = (0, 1, 0)
        t = np.asarray(p.tris); tri_total += len(t)
        jj, ww = limit4(p.joints, p.weights)
        tg = p.tangents if p.tangents is not None else tangents(v, n, np.asarray(p.uvs, float), t)
        it = np.uint16 if len(v) < 65535 else np.uint32
        prim = dict(attributes=dict(
            POSITION=buf.add(v, 'VEC3', 34962, True), NORMAL=buf.add(n.astype(np.float32), 'VEC3', 34962),
            TANGENT=buf.add(np.asarray(tg, np.float32), 'VEC4', 34962), TEXCOORD_0=buf.add(np.asarray(p.uvs, np.float32), 'VEC2', 34962),
            JOINTS_0=buf.add(jj, 'VEC4', 34962), WEIGHTS_0=buf.add(ww, 'VEC4', 34962)),
            indices=buf.add(t.astype(it).reshape(-1), 'SCALAR', 34963), material=p.material)
        key = p.group or p.name
        if key not in meshes: meshes[key] = []; order.append(key)
        meshes[key].append(prim)
    g['meshes'] = [dict(name=k, primitives=meshes[k]) for k in order]
    mesh_nodes = []
    for i, k in enumerate(order):
        nodes.append(dict(name=k if k not in idx else k + '_mesh', mesh=i, skin=0)); mesh_nodes.append(len(nodes)-1)
    g['nodes'] = nodes; g['scenes'] = [dict(name=char_id, nodes=roots + mesh_nodes)]
    # animations
    # A channel that moves in one clip is written in EVERY clip (two constant rest keys), otherwise a player that
    # switches clips keeps the last pose of the previous one, e.g. fallen petals after a death.
    anims = []; times = {}; moving = set(); REST = {'T': LT, 'R': LR, 'S': np.ones((len(joints), 3))}
    for c in clips.values():
        for jn, tr in c.tracks.items():
            for key in 'TRS':
                if tr.get(key) is None: continue
                a = np.asarray(tr[key], float); r = REST[key][idx[jn]]; d = np.abs(a - r).max(-1)
                if key == 'R': a = qnorm(a); d = np.minimum(np.abs(a - r).max(-1), np.abs(a + r).max(-1))
                if d.max() >= 1e-5: moving.add((idx[jn], key))
    for name, c in clips.items():
        nf = int(round(c.length * FPS)) + 1; ch, sm = [], []; done = set()
        def tacc(n):
            if n not in times: times[n] = buf.add((np.arange(n) / FPS).astype(np.float32), 'SCALAR', None, True)
            return times[n]
        for jn, tr in c.tracks.items():
            i = idx[jn]
            for key, path, rest, kind in (('T', 'translation', LT[i], 'VEC3'), ('R', 'rotation', LR[i], 'VEC4'), ('S', 'scale', np.ones(3), 'VEC3')):
                a = tr.get(key)
                if a is None: continue
                a = np.asarray(a, float); assert len(a) == nf, f'{name}/{jn}/{key}: {len(a)} frames, expected {nf}'
                assert np.isfinite(a).all(), f'{name}/{jn}/{key}: not finite'
                if key == 'R':
                    a = qnorm(a).copy()
                    if a[0] @ rest < 0: a[0] *= -1
                    for f in range(1, nf):
                        if a[f] @ a[f-1] < 0: a[f] *= -1
                if np.abs(a - rest).max() < 1e-5: continue
                sm.append(dict(input=tacc(nf), output=buf.add(a.astype(np.float32), kind), interpolation='LINEAR'))
                ch.append(dict(sampler=len(sm)-1, target=dict(node=i, path=path))); done.add((i, key))
        for i, key in sorted(moving - done):
            if ('ends', nf) not in times: times['ends', nf] = buf.add(np.array([0, (nf-1)/FPS], np.float32), 'SCALAR', None, True)
            sm.append(dict(input=times['ends', nf], output=buf.add(np.repeat(REST[key][i][None], 2, 0).astype(np.float32), 'VEC4' if key == 'R' else 'VEC3'), interpolation='LINEAR'))
            ch.append(dict(sampler=len(sm)-1, target=dict(node=i, path={'T': 'translation', 'R': 'rotation', 'S': 'scale'}[key])))
        if not ch:
            sm.append(dict(input=tacc(nf), output=buf.add(np.repeat(LT[:1], nf, 0).astype(np.float32), 'VEC3'), interpolation='LINEAR'))
            ch.append(dict(sampler=0, target=dict(node=0, path='translation')))
        anims.append(dict(name=name, channels=ch, samplers=sm))
    if anims: g['animations'] = anims
    while len(buf.b) % 4: buf.b.append(0)
    g['bufferViews'] = buf.views; g['accessors'] = buf.acc; g['buffers'] = [dict(byteLength=len(buf.b))]
    js = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(buf.b)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf.b), b'BIN\0') + bytes(buf.b))
    cues = dict(version=1)
    for k, c in clips.items():
        d = {}
        if c.hold: d['hold'] = [int(x) for x in c.hold]
        if c.section: d['loop'] = [int(x) for x in c.section]
        if c.hits:
            assert all(float(h).is_integer() for h in c.hits), f'{k}: hits are frame numbers'
            d['hits'] = [int(h) for h in c.hits]
        if d: cues[k] = d
    with open(os.path.splitext(out)[0] + '.cues.json', 'w', encoding='utf-8') as f: json.dump(cues, f, separators=(',', ':')); f.write('\n')
    print(f'[glb] {out}  {os.path.getsize(out)/1e6:.2f} MB  {tri_total} tris  {len(joints)} joints  {len(mats)} materials  clips {list(clips)}')
    return tri_total


def write_static(out, nodes, materials, char_id=None):
    """Scenery without skin and clips. nodes: list of dict(name, pos=(x,y,z) world origin of the node, parent=name or None, shapes=[objects with v n uv t mat]) ; no shapes = empty node.
    Vertices are given in world space and stored relative to the node's origin, so a node turns about its own pos."""
    buf = _Buf(); g = dict(asset=dict(version='2.0', generator='artkit'), scene=0); gn, meshes, total = [], [], {}; ix = {n['name']: i for i, n in enumerate(nodes)}
    images, texs, mats = [], {}, []
    def tex(p):
        if p not in texs:
            with open(p, 'rb') as f: data = f.read()
            images.append(dict(name=os.path.splitext(os.path.basename(p))[0], mimeType='image/png', bufferView=buf.view(data))); texs[p] = len(images)-1
        return texs[p]
    for m in materials:
        pbr = dict(roughnessFactor=m.rough, metallicFactor=m.metal, baseColorTexture=dict(index=tex(m.base))); d = dict(name=m.name, pbrMetallicRoughness=pbr)
        if m.orm: pbr['metallicRoughnessTexture'] = dict(index=tex(m.orm)); d['occlusionTexture'] = dict(index=tex(m.orm))
        if m.normal: d['normalTexture'] = dict(index=tex(m.normal))
        if m.emissive: d['emissiveTexture'] = dict(index=tex(m.emissive)); d['emissiveFactor'] = list(m.emissive_factor)
        mats.append(d)
    for n in nodes:
        org = np.array(n.get('pos', (0, 0, 0)), float); par = n.get('parent'); d = dict(name=n['name']); rel = org-np.array(nodes[ix[par]].get('pos', (0, 0, 0)), float) if par else org
        if np.abs(rel).max() > 1e-9: d['translation'] = rel.tolist()
        by = {}
        for s in n.get('shapes', []): by.setdefault(s.mat, []).append(s)
        prims = []
        for mi, ss in sorted(by.items()):
            off = 0; T = []
            for s in ss: T.append(np.asarray(s.t)+off); off += len(s.v)
            T = np.concatenate(T); v = np.concatenate([s.v for s in ss])-org; nn = np.concatenate([s.n for s in ss]); uv = np.concatenate([s.uv for s in ss]); nn = nn/np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); a = dict(POSITION=buf.add(v.astype(np.float32), 'VEC3', 34962, True), NORMAL=buf.add(nn.astype(np.float32), 'VEC3', 34962))
            if materials[mi].normal: a['TANGENT'] = buf.add(tangents(v, nn, uv, T).astype(np.float32), 'VEC4', 34962)
            a['TEXCOORD_0'] = buf.add(uv.astype(np.float32), 'VEC2', 34962); prims.append(dict(attributes=a, indices=buf.add(T.astype(np.uint16 if len(v) < 65535 else np.uint32).reshape(-1), 'SCALAR', 34963), material=mi)); total[n['name']] = total.get(n['name'], 0)+len(T)
        if prims: meshes.append(dict(name=n['name'], primitives=prims)); d['mesh'] = len(meshes)-1
        gn.append(d)
    for i, n in enumerate(nodes):
        if n.get('parent'): gn[ix[n['parent']]].setdefault('children', []).append(i)
    while len(buf.b) % 4: buf.b.append(0)
    g.update(nodes=gn, scenes=[dict(name=char_id or os.path.basename(out)[:-4], nodes=[i for i, n in enumerate(nodes) if not n.get('parent')])], meshes=meshes, materials=mats, images=images, samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], textures=[dict(source=i, sampler=0) for i in range(len(images))], bufferViews=buf.views, accessors=buf.acc, buffers=[dict(byteLength=len(buf.b))])
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4); os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28+len(js)+len(buf.b))+struct.pack('<I4s', len(js), b'JSON')+js+struct.pack('<I4s', len(buf.b), b'BIN\0')+bytes(buf.b))
    print(f'[glb] {out}  {os.path.getsize(out)/1e6:.2f} MB  {sum(total.values())} tris  {len(mats)} materials  ' + '  '.join(f'{k}:{v}' for k, v in total.items())); return total


# ---------------------------------------------------------------- reader + skinning
_CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Model:
    """Reads any skinned .glb of the project (also ones written by Blender) and poses it."""
    def __init__(s, path):
        with open(path, 'rb') as f: raw = f.read()
        assert raw[:4] == b'glTF'
        n = struct.unpack('<I', raw[12:16])[0]; s.g = json.loads(raw[20:20+n]); s.bin = raw[20+n+8:]
        s.path = path; g = s.g; s.nodes = g['nodes']
        s.parent = [-1]*len(s.nodes)
        for i, nd in enumerate(s.nodes):
            for c in nd.get('children', []): s.parent[c] = i
        s.order = []; st = [i for i, p in enumerate(s.parent) if p < 0]
        while st: i = st.pop(); s.order.append(i); st += s.nodes[i].get('children', [])
        s.name2node = {}                                   # joints come first in the file and win over attach nodes with the same name (head)
        for i, nd in enumerate(s.nodes): s.name2node.setdefault(nd.get('name', str(i)), i)
        s.prims = []
        for i, nd in enumerate(s.nodes):
            if 'mesh' not in nd: continue
            for pr in g['meshes'][nd['mesh']]['primitives']:
                a = pr['attributes']; d = dict(node=i, name=nd.get('name', ''), material=pr.get('material', 0), skin=nd.get('skin'))
                d['v'] = s.acc(a['POSITION']).astype(float); d['n'] = s.acc(a['NORMAL']).astype(float)
                d['uv'] = s.acc(a['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in a else np.zeros((len(d['v']), 2))
                d['t'] = s.acc(pr['indices']).reshape(-1, 3).astype(int)
                if 'JOINTS_0' in a: d['j'] = s.acc(a['JOINTS_0']).astype(int); d['w'] = s.acc(a['WEIGHTS_0']).astype(float)
                s.prims.append(d)
        s.clips = {a['name']: a for a in g.get('animations', [])}
        s.cache = {}

    def acc(s, i):
        a = s.g['accessors'][i]; bv = s.g['bufferViews'][a['bufferView']]; nc = _NC[a['type']]; dt = np.dtype(_CT[a['componentType']])
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', nc*dt.itemsize)
        if st == nc*dt.itemsize: r = np.frombuffer(s.bin, dt, a['count']*nc, off).reshape(a['count'], nc)
        else: r = np.stack([np.frombuffer(s.bin, dt, nc, off + k*st) for k in range(a['count'])])
        if a.get('normalized'): r = r / np.iinfo(dt).max
        return r

    def length(s, clip):
        return max(s.g['accessors'][x['input']]['max'][0] for x in s.clips[clip]['samplers'])

    def globals(s, clip=None, t=0.0):
        L = {}
        for i, nd in enumerate(s.nodes):
            L[i] = [np.array(nd.get('translation', (0, 0, 0)), float), np.array(nd.get('rotation', (0, 0, 0, 1)), float), np.array(nd.get('scale', (1, 1, 1)), float)]
        if clip:
            a = s.clips[clip]
            for c in a['channels']:
                sm = a['samplers'][c['sampler']]
                k = (clip, c['sampler'])
                if k not in s.cache: s.cache[k] = (s.acc(sm['input']).reshape(-1).astype(float), s.acc(sm['output']).astype(float))
                ti, va = s.cache[k]; j = int(np.clip(np.searchsorted(ti, t, 'right')-1, 0, len(ti)-1)); j2 = min(j+1, len(ti)-1)
                f = 0 if j2 == j else float(np.clip((t-ti[j])/(ti[j2]-ti[j]), 0, 1))
                if sm.get('interpolation') == 'STEP': f = 0
                p = c['target']['path']; sl = {'translation': 0, 'rotation': 1, 'scale': 2}.get(p)
                if sl is None: continue
                L[c['target']['node']][sl] = qslerp(va[j], va[j2], f) if sl == 1 else va[j]*(1-f)+va[j2]*f
        if getattr(s, 'aim', 0) and 'aim' in s.name2node: k = s.name2node['aim']; L[k][1] = qmul(L[k][1], qeuler(y=s.aim))      # what the engine does
        for k, e in getattr(s, 'extra', {}).items(): k = s.name2node[k]; L[k][1] = qmul(L[k][1], qeuler(*e))
        G = {}
        for i in s.order:
            m = mat(*L[i]); G[i] = m if s.parent[i] < 0 else G[s.parent[i]] @ m
        return G

    def posed(s, clip=None, t=0.0):
        """list of (prim, world verts, world normals)"""
        G = s.globals(clip, t); out = []
        for p in s.prims:
            if p['skin'] is None or 'j' not in p:
                M = np.repeat(G[p['node']][None], len(p['v']), 0)
            else:
                sk = s.g['skins'][p['skin']]
                ib = np.transpose(s.acc(sk['inverseBindMatrices']).reshape(-1, 4, 4), (0, 2, 1))
                J = np.stack([G[j] @ ib[k] for k, j in enumerate(sk['joints'])])
                M = (J[p['j']] * p['w'][..., None, None]).sum(1)
            v = np.einsum('nij,nj->ni', M[:, :3, :3], p['v']) + M[:, :3, 3]
            n = np.einsum('nij,nj->ni', M[:, :3, :3], p['n'])
            out.append((p, v, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)))
        return out

    def image(s, i):
        im = s.g['images'][s.g['textures'][i]['source']]; bv = s.g['bufferViews'][im['bufferView']]
        o = bv.get('byteOffset', 0); return s.bin[o:o+bv['byteLength']]
