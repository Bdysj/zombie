"""Fast look at sculpts. blender -b --factory-startup -P preview.py -- in.npz out.png [azimuths] [cx cy cz size]
in.npz holds v (N,3), q (M,4), optional c (N,3) linear vertex colour, optional r (N,) roughness."""
import sys, math
import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:]
src, out = argv[0], argv[1]
az = [float(a) for a in (argv[2] if len(argv) > 2 else "0,40,90,180").split(",")]
d = np.load(src)
v, q = d["v"], d["q"]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
me = bpy.data.meshes.new("m")
me.from_pydata(v.tolist(), [], q.tolist())
me.polygons.foreach_set("use_smooth", np.ones(len(q), dtype=bool))
col = d["c"] if "c" in d else np.full((len(v), 3), 0.42)
rgh = d["r"] if "r" in d else np.full(len(v), 0.6)
a = me.color_attributes.new("col", "FLOAT_COLOR", "POINT")
a.data.foreach_set("color", np.column_stack([col, rgh]).astype(np.float32).ravel())
ob = bpy.data.objects.new("m", me)
sc = bpy.context.scene
sc.collection.objects.link(ob)
mat = bpy.data.materials.new("m")
mat.use_nodes = True
nt = mat.node_tree
bs = nt.nodes["Principled BSDF"]
at = nt.nodes.new("ShaderNodeVertexColor")
at.layer_name = "col"
nt.links.new(at.outputs["Color"], bs.inputs["Base Color"])
nt.links.new(at.outputs["Alpha"], bs.inputs["Roughness"])
me.materials.append(mat)
if len(argv) > 3:
    cx, cy, cz, size = map(float, argv[3].split(","))
else:
    lo, hi = v.min(0), v.max(0)
    cx, cy, cz = (lo + hi) / 2
    size = float((hi - lo).max()) * 1.08


def sun(name, rx, rz, e, ang, colr):
    l = bpy.data.lights.new(name, "SUN")
    l.energy, l.angle, l.color = e, math.radians(ang), colr
    o = bpy.data.objects.new(name, l)
    o.rotation_euler = (math.radians(rx), 0, math.radians(rz))
    return o


piv = bpy.data.objects.new("piv", None)
sc.collection.objects.link(piv)
for o in (sun("key", 48, -38, 3.4, 8, (1, .95, .87)), sun("rim", 62, 150, 2.2, 12, (.72, .82, 1))):
    sc.collection.objects.link(o)
    o.parent = piv
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (.36, .42, .5, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.75
cam = bpy.data.cameras.new("c")
cam.type = "ORTHO"
cam.ortho_scale = size
co = bpy.data.objects.new("c", cam)
sc.collection.objects.link(co)
co.parent = piv
co.location = (0, -6, 0.9)
co.rotation_euler = (math.radians(90 - 8.5), 0, 0)
piv.location = (cx, cy, cz)
sc.camera = co
sc.render.engine = "BLENDER_EEVEE"
sc.eevee.taa_render_samples = 16
sc.view_settings.view_transform = "AgX"
N = 560
sc.render.resolution_x = sc.render.resolution_y = N
sheet = np.zeros((N, N * len(az), 4), dtype=np.float32)
for i, ang in enumerate(az):
    piv.rotation_euler = (0, 0, math.radians(ang))
    p = out + f".{i}.png"
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(p)
    buf = np.empty(N * N * 4, dtype=np.float32)
    im.pixels.foreach_get(buf)
    sheet[:, i * N:(i + 1) * N] = buf.reshape(N, N, 4)
    import os
    os.remove(p)
im = bpy.data.images.new("sheet", N * len(az), N)
im.pixels.foreach_set(sheet.ravel())
im.filepath_raw = out
im.file_format = "PNG"
im.save()
print("PREVIEW", out)
