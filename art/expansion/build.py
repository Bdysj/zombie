"""Generate the ten expedition actors from the local ArtKit sources, offline.
Usage: python -B art/expansion/build.py [--out <alternative art root>] [actor-id ...]
Requires Python 3.10+, numpy and Pillow. Does not read cooked or release files.
"""
import argparse
import io
import json
import os
from pathlib import Path
import re
import struct
import sys

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np
from PIL import Image, ImageDraw

from ornaments import Forge, SMITHS
from budget import compact

ART = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ART / "pipeline"))
from artkit import glb, render

# Source, team, portrait yaw, pigments on the hue wheel (red / gold / green /
# cyan / blue / violet), then fittings (metal / enamel / crystal / live core).
ACTORS = {
    "ember-pea": ("pea", "plants", -34,
                  "be2854 ffa932 f84a21 b72546 6f355d d93652", "ffc049 842037 ff5723 ffea78"),
    "jade-wall": ("nut", "plants", -69,
                  "146361 51ebb2 ffc960 97e85d 36aaa7 517590", "ffc36b 115971 34efb5 d5ffd1"),
    "tide-bloom": ("classic-sunflower", "plants", -38,
                   "1c74d4 33e9ff 377db9 1679bc 7956b2 ff597e", "ffb373 176899 12bdf7 cbfff8"),
    "comet-gourd": ("classic-melon-pult", "plants", -36,
                    "ffb153 da91ff 7146d5 155eb0 3180a4 e876fb", "ffac52 402578 53dcff fff2b3"),
    "moon-bell": ("frost", "plants", -37,
                  "a05084 996cec 473586 5c63da bd6bdd f285f2", "f9a754 3e3397 4aeaff ffeeb4"),
    "ash-walker": ("normal", "zombies", 39,
                   "ff6023 f69d49 098b84 507785 455775 62415c", "de6b34 372637 f3471d ffbc3a"),
    "copper-guard": ("classic-buckethead", "zombies", 43,
                     "dd5930 ffb45a 72be82 34ce94 32bfbf 368581", "e77b34 533335 0bd3ad 9affcf"),
    "rift-miner": ("classic-digger-zombie", "zombies", 36,
                   "8927ab ec76fb 80a4cc 49b3d2 7840c5 ae7ed8", "bba7fc 34235f b954ff 6fffff"),
    "thunder-ram": ("charger", "zombies", 49,
                    "2853bf ffd838 14cad6 13b0ff 416fc6 2278aa", "ffb62c 162b71 f5c627 98fffc"),
    "dusk-hurler": ("classic-catapult-zombie", "zombies", 39,
                    "a2436f ee8d41 814a9c 7759be 5a2a84 f46d98", "ff993e 422464 ff5276 ffe2a1"),
}


def rgb(hexes):
    return np.array([list(bytes.fromhex(c)) for c in hexes.split()], dtype=np.uint8)


def tint(image, pigments, plant, equipment, pale=False):
    """Map hues continuously. Preserve painted value, eyes, highlights and freckles."""
    h,s,v = np.asarray(image.convert("HSV")).transpose(2,0,1)
    # Painted plant faces are nearly neutral; zombies use a low-chroma skin ramp.
    low, high = (69,128) if plant else (9,53)
    if pale:  # Pale celadon on the bell has much less chroma than the leaves.
        low, high = 26, 67
    blend = np.clip((s.astype(np.float32)-low)/(high-low), 0, 1)
    blend *= .92 if plant or equipment else .84
    wheel = np.vstack([pigments, pigments[:1]])
    hue = np.stack([np.interp(np.arange(256), [0,34,85,128,170,212,255], ch)
                    for ch in wheel.T], axis=-1).astype(np.float32)
    target = hue[h] * ((v.astype(np.float32)/255)**.81 * 1.08)[...,None]
    old = np.asarray(image, dtype=np.float32)
    return Image.fromarray(np.clip(old + blend[...,None]*(target-old),0,255).astype(np.uint8))


def reserve(model):
    """Pick four unused, BC7-aligned atlas islands. Keep a gutter on every side."""
    mask = Image.new("1", (1024,1024))
    draw = ImageDraw.Draw(mask)
    for p in model.prims:
        if p["material"] <= 1:
            for tri in (p["uv"]*1024)[p["t"]].astype(int).reshape(-1,6):
                draw.polygon(tri.tolist(), 1)
    filled = np.asarray(mask).reshape(32,32,32,32).any((1,3))
    centers = np.argwhere(~filled)[:4, ::-1]*32+16
    if len(centers) != 4:
        raise ValueError("No space for four PBR swatches")
    return centers


def paint(model, actor, centers, changed):
    source, team, _, pigments, palette = ACTORS[actor]
    colors = rgb(palette)
    channels = {
        "base": colors,
        "normal": [(128,128,255)]*4,
        "orm": [(255,90,149),(255,130,65),(255,70,45),(255,106,4)],
        "glow": [(0,0,0),(0,0,0),colors[2]//2,colors[3]],
    }
    for i, img in enumerate(model.g["images"]):
        kind = img["name"].rsplit("_", 1)[1]
        img["name"] = img["name"].replace(source, actor, 1)
        if i >= 4 and kind not in ("base", "glow"):
            continue
        im = Image.open(io.BytesIO(model.image(i))).convert("RGB")
        if im.size != (1024,1024):
            raise ValueError("Expecting the uncompressed 1024-square ArtKit atlas")
        if kind == "base":
            im = tint(im, rgb(pigments), team == "plants", i>=4, actor == "moon-bell")
        elif kind == "glow":
            value = np.asarray(im).max(axis=2).astype(np.uint16)
            im = Image.fromarray((value[...,None]*colors[3]//255).astype(np.uint8))
        if i < 4:
            for (x,y), color in zip(centers, channels[kind]):
                im.paste(tuple(map(int,color)), (x-8,y-8,x+8,y+8))
        data = io.BytesIO()
        im.save(data, "PNG")
        changed[img["bufferView"]] = data.getvalue()


def trim(model, actor, centers, changed):
    """Append flat facets to the original draw calls, preserving all joint IDs."""
    f = Forge(model)
    SMITHS[actor](f)
    packed = compact(model, f.groups)
    for name, faces in f.groups.items():
        if not faces:
            continue
        node = next(n for n in model.nodes if n["name"] == name and "mesh" in n)
        mesh = model.g["meshes"][node["mesh"]]
        p = next(p for p in mesh["primitives"] if p["material"] == 0)
        triangles, joints, tints = zip(*faces)
        a,b,c = np.asarray(triangles).transpose(1,0,2)
        normal = np.cross(b-a,c-a)
        normal /= np.linalg.norm(normal,axis=1)[:,None]
        v = np.asarray(triangles).reshape(-1,3)
        n = np.repeat(normal,3,axis=0)
        uv = (centers[list(tints),None,:]+[[-4,4],[4,4],[0,-4]]).reshape(-1,2)/1024
        t = np.arange(len(v)).reshape(-1,3)
        j = np.zeros((len(v),4), dtype=np.uint8)
        j[:,0] = np.repeat(joints,3)
        attrs = p["attributes"]
        first = len(packed.get(attrs["POSITION"], model.acc(attrs["POSITION"])))
        additions = {attrs["POSITION"]: v, attrs["NORMAL"]: n, attrs["TEXCOORD_0"]: uv,
                     attrs["TANGENT"]: glb.tangents(v,n,uv,t), attrs["JOINTS_0"]: j,
                     attrs["WEIGHTS_0"]: np.tile([1,0,0,0],(len(v),1)),
                     p["indices"]: (t+first).reshape(-1,1)}
        for index, extra in additions.items():
            acc = model.g["accessors"][index]
            old = packed.get(index, model.acc(index))
            if not np.isfinite(extra).all() or (index == p["indices"] and extra.max() > np.iinfo(old.dtype).max):
                raise ValueError(f"Invalid attribute {index} on {actor}")
            values = np.concatenate([old, extra.astype(old.dtype)])
            acc["count"] = len(values)
            if "min" in acc:
                acc["min"] = values.min(0).tolist()
                acc["max"] = values.max(0).tolist()
            changed[acc["bufferView"]] = values.tobytes()
    return sum(map(len, f.groups.values()))


def build(root, actor):
    source, team = ACTORS[actor][:2]
    src = ART / "out" / team / (source+".glb")
    dst = root / "out" / team / (actor+".glb")
    dst.parent.mkdir(parents=True, exist_ok=True)
    m = glb.Model(src)
    g = m.g
    g["scenes"][0]["name"] = actor
    changed = {}
    centers = reserve(m)
    paint(m, actor, centers, changed)
    count = trim(m, actor, centers, changed)
    # All animation, inverse bind and unchanged mesh accessors are kept byte-for-byte.
    buf = bytearray()
    for i, view in enumerate(g["bufferViews"]):
        offset = view.get("byteOffset", 0)
        data = changed[i] if i in changed else m.bin[offset:offset+view["byteLength"]]
        view.update(byteOffset=len(buf), byteLength=len(data))
        buf.extend(data)
        buf.extend(bytes(-len(buf)%4))
    g["buffers"][0]["byteLength"] = len(buf)
    meta = json.dumps(g, separators=(",", ":")).encode()
    meta += b" "*(-len(meta)%4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(meta)+len(buf), len(meta), b"JSON")
    dst.write_bytes(header + meta + struct.pack("<I4s", len(buf), b"BIN\0") + buf)
    dst.with_suffix(".cues.json").write_bytes(src.with_suffix(".cues.json").read_bytes())
    return dst, count


def portrait(path, yaw):
    """Render the one-star model. Use the mesh depth test, not a color key, for alpha."""
    look = render.Look(path)
    hide = {p["name"] for p in look.prims if re.match("star[2-5]", p["name"])}
    v, _ = look.pose("idle", 0, hide)
    rot = render.orbit(yaw, 11).R
    projected = v[v[:,1] > -90] @ rot.T
    target = ((projected.min(0) + projected.max(0))*.5) @ rot
    half = np.ptp(projected,axis=0)[:2].max()*.55
    cam = render.Cam(target+rot[2]*5, target, ortho=half)
    size = 720
    color = render.draw(look,"idle",0,cam,(size,size),1,ground=False,hide=hide,glow=.6)
    xy, depth = cam.project(v,size,size)
    hits = render.raster(xy,depth,look.tris,size,size,look.cull)[0]
    color.putalpha(Image.fromarray((hits.reshape(size,size)>=0).astype(np.uint8)*255))
    return color.resize((360,360), Image.Resampling.LANCZOS)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--out", type=Path, default=ART)
    cli.add_argument("--models-only", action="store_true")
    cli.add_argument("actors", nargs="*")
    args = cli.parse_args()
    actors = args.actors or list(ACTORS)
    if set(actors) - ACTORS.keys():
        cli.error("Unknown actor; choose from " + ", ".join(ACTORS))
    if not args.models_only:
        from marks import icon
        shots = args.out / "ui/out/portraits"
        icons = args.out / "ui/out/icons"
        for folder in (shots,icons):
            folder.mkdir(parents=True,exist_ok=True)
    for actor in actors:
        path, count = build(args.out,actor)
        if not args.models_only:
            portrait(path,ACTORS[actor][2]).save(shots / (actor+".png"))
            icon(actor).save(icons / ("ult-"+actor+".png"))
        print(f"{actor}: +{count} triangles; {path.stat().st_size:,} bytes", flush=True)


if __name__ == "__main__":
    main()
