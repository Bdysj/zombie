"""Bridge between Blender objects and artkit.glb. Only importable inside Blender.

    from artkit import blender as B, glb
    joints = B.joints_from_armature(arm)                      # rest orientation of the bones is kept
    parts  = [B.part_from_object(o, joints, material=0) for o in meshes]   # vertex groups = bone names
    clips  = {'idle': B.clip_from_action(arm, action, loop=True), ...}     # or build glb.Clip from your own baked tracks
    glb.write(out, joints, parts, [glb.Material(...)], clips, {'muzzle': ('head', B.to_gl(empty.matrix_world.translation))})
"""
import bpy, numpy as np
from mathutils import Matrix
from . import glb

_C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))    # Blender (Z up, -Y front) -> glTF (Y up, +Z front)


def to_gl(v):
    v = np.asarray(v, float); return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def to_bl(v):
    v = np.asarray(v, float); return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def joints_from_armature(arm):
    out = []
    for b in arm.data.bones:                      # Blender keeps parents before children
        m = np.array(_C @ arm.matrix_world @ b.matrix_local)
        out.append(glb.Joint(b.name, b.parent.name if b.parent else None, tuple(m[:3, 3]), tuple(glb.qfrommat(m[:3, :3]/np.linalg.norm(m[:3, :3], axis=0))),
                             tuple(to_gl(arm.matrix_world @ b.tail_local))))
    return out


def arrays(obj, evaluated=True):
    """(verts, normals, uvs, tris, source vertex index) in glTF axes, split where normals or uvs differ"""
    dg = bpy.context.evaluated_depsgraph_get(); o = obj.evaluated_get(dg) if evaluated else obj; me = o.to_mesh(); me.calc_loop_triangles()
    nl = len(me.loops); vi = np.empty(nl, int); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    no = np.empty(nl*3); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3); uv = np.zeros(nl*2)
    if me.uv_layers.active: me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2); t = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('loops', t)
    M = np.array(o.matrix_world); co = co @ M[:3, :3].T+M[:3, 3]; no = no @ np.linalg.inv(M[:3, :3]); no /= np.maximum(np.linalg.norm(no, axis=1, keepdims=True), 1e-9)
    key = np.concatenate([vi[:, None], np.round(no*500), np.round(uv*16384)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); src = vi[first]; o.to_mesh_clear()
    u = uv[first].copy(); u[:, 1] = 1-u[:, 1]
    return to_gl(co[src]), to_gl(no[first]), u, inv[t].reshape(-1, 3), src


def part_from_object(obj, joints, material=0, name=None, evaluated=False):
    """Weights come from the vertex groups named like joints. Keep the armature modifier off or pass evaluated=False."""
    v, n, uv, t, src = arrays(obj, evaluated); idx = {j.name: i for i, j in enumerate(joints)}; W = np.zeros((len(obj.data.vertices), len(joints)))
    g = {k.index: idx.get(k.name) for k in obj.vertex_groups}
    for x in obj.data.vertices:
        for e in x.groups:
            if g.get(e.group) is not None: W[x.index, g[e.group]] = e.weight
    W = W[src]; o = np.argsort(-W, 1)[:, :4]
    return glb.Part(name or obj.name, v, n, uv, t, o, np.take_along_axis(W, o, 1), material)


def clip_from_action(arm, action, loop=False, hits=(), start=None, end=None):
    """Samples pose bones (constraints and IK included) once per frame at 30 fps scene rate."""
    sc = bpy.context.scene; arm.animation_data_create(); arm.animation_data.action = action
    if hasattr(arm.animation_data, 'action_slot') and arm.animation_data.action_slot is None and len(action.slots): arm.animation_data.action_slot = action.slots[0]
    a, b = action.frame_range; a = int(a if start is None else start); b = int(b if end is None else end); G = {x.name: [] for x in arm.data.bones}
    for f in range(a, b+1):
        sc.frame_set(f); bpy.context.view_layer.update()
        for p in arm.pose.bones: G[p.name].append(np.array(_C @ arm.matrix_world @ p.matrix))
    tr = {}
    for x in arm.data.bones:
        m = np.stack(G[x.name])
        if x.parent: m = np.linalg.inv(np.stack(G[x.parent.name])) @ m
        s = np.linalg.norm(m[:, :3, :3], axis=1); tr[x.name] = dict(T=m[:, :3, 3], R=np.stack([glb.qfrommat(k[:3, :3]/l) for k, l in zip(m, s)]), S=s)
    return glb.Clip((b-a)/glb.FPS, loop, list(hits), tr)


def new_mesh(name, verts, tris, uvs=None):
    """glTF-axes arrays -> Blender object (smooth)"""
    me = bpy.data.meshes.new(name); me.from_pydata(to_bl(verts).tolist(), [], np.asarray(tris).tolist()); me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    if uvs is not None:
        l = me.uv_layers.new(name='uv'); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); u = np.asarray(uvs)[vi].copy(); u[:, 1] = 1-u[:, 1]; l.data.foreach_set('uv', u.ravel())
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
