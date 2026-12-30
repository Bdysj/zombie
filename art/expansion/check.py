"""Regression check for built expedition assets; no network, engine or display needed."""
import argparse
import io
from pathlib import Path

from build import ACTORS, ART, glb
from budget import count_faces
import numpy as np
from PIL import Image


def check(actor, root):
    source, team = ACTORS[actor][:2]
    out = root / "out" / team / (actor+".glb")
    src = ART / "out" / team / (source+".glb")
    cues = out.with_suffix(".cues.json")
    shot = root / "ui/out/portraits" / (actor+".png")
    glyph = root / "ui/out/icons" / ("ult-"+actor+".png")
    old, model = glb.Model(src), glb.Model(out)
    assert cues.read_bytes() == src.with_suffix(".cues.json").read_bytes(), actor
    assert model.g["scenes"][0]["name"] == actor
    for key in ("nodes","skins","animations","materials","meshes"):
        assert model.g[key] == old.g[key], (actor,key)
    assert len(model.clips) == 8 and len(model.g["skins"][0]["joints"]) <= 64
    tracks = {model.g["skins"][0]["inverseBindMatrices"]}
    for clip in model.clips.values():
        for sampler in clip["samplers"]:
            tracks.update([sampler["input"],sampler["output"]])
    for i in tracks:
        assert model.acc(i).tobytes() == old.acc(i).tobytes(), (actor,i)
    for clip in model.clips:
        for _,v,n in model.posed(clip, model.length(clip)*.5):
            assert np.isfinite(v).all() and np.isfinite(n).all(), (actor,clip)
    # Some ornaments are attached to a star prop rather than the base mesh.
    assert sum(len(p["v"]) for p in model.prims) > sum(len(p["v"]) for p in old.prims), actor
    for p in model.prims:
        assert p["t"].max() < len(p["v"]) and p["j"].max() < len(model.g["skins"][0]["joints"])
        assert np.allclose(p["w"].sum(axis=1),1), actor
    for i, image in enumerate(model.g["images"]):
        assert image["mimeType"] == "image/png" and actor in image["name"]
        data = Image.open(io.BytesIO(model.image(i)))
        assert data.size == (1024,1024)
        if image["name"].endswith("_base"):
            old_image = Image.open(io.BytesIO(old.image(i)))
            assert np.abs(np.asarray(data,dtype=float)-np.asarray(old_image)).mean() > 2, actor
        else:
            data.verify()
    for path, width in ((shot,360),(glyph,128)):
        with Image.open(path) as image:
            assert image.size == (width,width) and image.mode == "RGBA", path
            alpha = np.asarray(image.getchannel("A"))
            assert (alpha>127).mean() > .08 and alpha.max() == 255, path
            assert not alpha[[0,-1],:].any() and not alpha[:,[0,-1]].any(), path
    counts = count_faces(model, {})
    assert counts[0] <= 14000 and counts.max() <= 18000, (actor,counts)
    print(actor, counts.tolist(), "OK", flush=True)
    return out, cues, shot, glyph


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ART)
    parser.add_argument("--compare", type=Path, help="Optional separate build to compare byte-for-byte")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Do not disable assertions with -O")
    portraits, marks = set(), set()
    for actor in ACTORS:
        paths = check(actor, args.out)
        portraits.add(paths[2].read_bytes())
        marks.add(paths[3].read_bytes())
        if args.compare:
            for path in paths:
                other = args.compare / path.relative_to(args.out)
                assert path.read_bytes() == other.read_bytes(), other
    assert len(portraits) == len(marks) == len(ACTORS) == 10
    print("All 10 rigs, 80 animations, embedded maps, cues and UI images passed.")


if __name__ == "__main__":
    main()

