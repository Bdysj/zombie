"""Sanity checks for all thirty-fps sampled poses, palette bands and optional contact sheet."""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image
from build import ART, RECIPES, render, glb
from motion import FRAMES, HITS


def check(root, name, plant, icons=True):
    path=root/"out"/("plants" if plant else "zombies")/(name+".glb")
    lib=glb.Model(path)
    look=render.Look(path)
    assert lib.g["materials"][0]["name"]=="garden-zones"
    assert {p["name"] for p in look.prims}=={"base","star2","star3","star4","star5"}
    cue=json.loads(path.with_suffix(".cues.json").read_text(encoding="utf-8"))
    assert cue=={"version":1,**{k:{"hits":v} for k,v in HITS.items()},
                 "ultimate":{"hits":HITS["ultimate"],"loop":[24,54]}}
    for obj in look.prims:
        uv=obj["uv"]
        assert np.isfinite(uv).all() and (uv>0).all() and (uv<1).all()
        assert np.min(np.abs(uv*4-np.round(uv*4)))>.007
        tri=obj["t"]
        assert (np.ptp(np.floor(uv[tri]*4),axis=1)==0).all(), "face crosses dye zones"
    bounds=[]
    reference=look.pose("idle",0)[0]
    for clip,length in {**FRAMES,**({"deploy":24} if plant else {"move":30})}.items():
        motion=0.
        for f in range(length+1):
            vertices,normals=look.pose(clip,f/30)
            assert np.isfinite(vertices).all() and np.isfinite(normals).all(), (name,clip,f)
            assert np.max(np.abs(vertices))<2.25, (name,clip,f)
            bounds.append([np.min(vertices[:,1]),np.max(vertices[:,1])])
            motion=max(motion,np.max(abs(vertices-reference)))
        assert motion>.025,(name,clip,motion)
    print(name,len(bounds),"poses; altitude",np.round(np.min(bounds),3),np.round(np.max(bounds),3),flush=True)
    with Image.open(root/"ui/out/portraits"/(name+".png")) as p:
        assert p.mode=="RGBA" and p.size==(360,360)
        assert min(p.getbbox()[:2])>2 and max(p.getbbox()[2:])<358
    if icons:
        with Image.open(root/"ui/out/icons"/("ult-"+name+".png")) as p:
            assert p.mode=="RGBA" and p.size==(128,128)
            assert min(p.getbbox()[:2])>=3 and max(p.getbbox()[2:])<=125
    return look


def row(look):
    views=[("idle",0,1,17), ("idle",0,5,27), ("attack",9,3,48), ("attack",12,3,48),
           ("cast",15,4,-31),("ultimate",30,5,33),("victory",20,5,18)]
    image=Image.new("RGB",(len(views)*178,180),"#172632")
    for i,(clip,f,star,yaw) in enumerate(views):
        hide={f"star{k}" for k in range(star+1,6)}
        at=np.array([0,.633,.031])
        cam=render.Cam(at+render.orbit(yaw,24).R[2]*5,at,ortho=.85)
        frame=render.draw(look,clip,f/30,cam,(178,180),1,ground=False,hide=hide,glow=.59)
        image.paste(frame,(i*178,0))
    return image


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=ART)
    parser.add_argument("--sheet",type=Path)
    parser.add_argument("--skip-icons",action="store_true")
    a=parser.parse_args()
    if a.sheet:
        sheet=Image.new("RGB",(178*7,180*len(RECIPES)))
    for i,name in enumerate(RECIPES):
        l=check(a.root,name,i<5,not a.skip_icons)
        if a.sheet:
            sheet.paste(row(l),(0,180*i))
    if a.sheet:
        sheet.save(a.sheet)