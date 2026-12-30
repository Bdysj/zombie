"""Rebuild the constellation roster: python -B art/constellation/build.py [--out ART] [ID ...]"""
import argparse
from tempfile import TemporaryDirectory
from pathlib import Path
from solids import Actor, ART, glb
from motion import clips
from emblems import icon
from palette import paint
from midnight import stitch, mage, puppet, engineer, bard
from greenhouse import chrono, snare, hive, orchid, void
import numpy as np
from PIL import Image
from artkit import render

RECIPES={
    "chrono-bloom": (chrono,10),
    "snare-vine": (snare,-14),
    "hive-tree": (hive,13),
    "mirror-orchid": (orchid,9),
    "void-cap": (void,-16),
    "stitch-doc": (stitch,-17),
    "swap-mage": (mage,13),
    "puppet-master": (puppet,-11),
    "blast-engineer": (engineer,16),
    "dirge-bard": (bard,19),
}


def portrait(path, yaw):
    """Offscreen software raster; crop the actual one-star skinned pose, not a proxy sprite."""
    look=render.Look(path)
    hide={f"star{k}" for k in range(2,6)}
    v,_=look.pose("idle",0,hide)
    rot=render.orbit(yaw,11).R
    projected=v[v[:,1]>-90] @ rot.T
    target=((projected.min(0)+projected.max(0))*.5) @ rot
    cam=render.Cam(target+rot[2]*5,target,ortho=np.ptp(projected,axis=0)[:2].max()*.557)
    size=720
    color=render.draw(look,"idle",0,cam,(size,size),1,ground=False,hide=hide,glow=.6)
    xy,depth=cam.project(v,size,size)
    mask=render.raster(xy,depth,look.tris,size,size,look.cull)[0]
    color.putalpha(Image.fromarray((mask.reshape(size,size)>=0).astype(np.uint8)*255))
    return color.resize((360,360),Image.Resampling.LANCZOS)


def model(name):
    actor=Actor(name)
    RECIPES[name][0](actor)
    counts=actor.validate()
    assert counts[0]<=14000 and counts[-1]<=18000, counts
    return actor,counts


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=ART)
    parser.add_argument("--portraits-only",action="store_true")
    parser.add_argument("ids",nargs="*")
    args=parser.parse_args()
    for name in args.ids or RECIPES:
        if name not in RECIPES:
            parser.error("Unknown actor: "+name)
        plant=list(RECIPES).index(name)<5
        path=args.out/"out"/("plants" if plant else "zombies")/(name+".glb")
        shots=args.out/"ui/out/portraits"
        icons=args.out/"ui/out/icons"
        for folder in [path.parent,shots,icons]:
            folder.mkdir(parents=True,exist_ok=True)
        if not args.portraits_only:
            m,counts=model(name)
            with TemporaryDirectory(dir=path.parent) as work:
                mat=paint(Path(work),name)
                glb.write(path,m.joints,m.tiers,[mat],clips(m,plant),m.attach)
            icon(name).save(icons/("ult-"+name+".png"))
            print(name,counts,path.stat().st_size,flush=True)
        portrait(path,RECIPES[name][1]).save(shots/(name+".png"))


if __name__=="__main__":
    main()
