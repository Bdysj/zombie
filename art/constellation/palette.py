"""Paint the four 256px palette bands used by the in-game garden-zones shader."""
import numpy as np
from PIL import Image
from artkit import glb

# Body, trim, gear and light. The dark eye sockets and catchlights are immutable.
SWATCHES = {
    "chrono-bloom":  "147375 33c69b ffc457 8d5025  ff9f3c ffe48a b43139 6f2638  c37a26 e7ad5f 873428 39426f  9cf6db fbc15c",
    "snare-vine":    "135348 5ba93c c4d634 276b45  aa2836 f86346 fbad2f 982449  efdda2 dd7433 7a421f 2f3041  ff6564 ffe171",
    "hive-tree":     "733d29 a96334 d89a42 704329  268751 89bb30 b1d944 296752  f88822 ffcc38 b46625 673831  ffe05c bbeabe",
    "mirror-orchid": "3c7273 289c8e 6ac6aa 19655d  af77cf f7e3e1 f08dba 9b477d  c08b42 eed8a8 635ab9 34648d  85e2ec ffc2dc",
    "void-cap":      "65387e ae7cb1 dbb2c0 463759  302052 5047a9 8761d2 241d43  cd8f49 fed276 704497 332449  53eac9 fab55a",
    "stitch-doc":    "82697f b1899b 65506c 543d65  61877b e4dbbc 429b89 26425a  a34438 d29e65 5d7593 3c3147  62eaa9 ffb65a",
    "swap-mage":     "70597d 9a7fab 544270 4e315e  981d42 cd3853 e7d4b2 251e39  c98735 ffce6b 65418a 403458  fc4785 ffc747",
    "puppet-master": "856578 b38987 65475c 59384e  263552 654386 b04651 633568  a35938 e8b769 9c4e31 542f2c  70e7bc ffa536",
    "blast-engineer":"725778 97758a 695664 564255  455372 e6822a 843e2a 31435a  a05225 e79d33 587186 263650  ff5a34 ffc753",
    "dirge-bard":    "605976 90859c 706078 514161  503678 743d7f 9d3559 232240  994932 ed9f48 793339 392036  ffc655 ed597a",
}


def paint(folder, name):
    tiles = SWATCHES[name].split() + ["23152c", "fff0cb"]
    atlas, light, orm = [np.zeros((1024, 1024, 3)) for _ in range(3)]
    y, u = np.mgrid[0:256, 0:256] / 255
    a = np.pi*2*u
    x = np.abs(np.sin(a))
    for i, swatch in enumerate(tiles):
        color = np.array(list(bytes.fromhex(swatch)))
        # Painted ambient gradient follows each sweep, rather than world position.
        ramp = (.61 + .48*y + .04*np.cos(3*a))
        shine = .18*np.exp(-((y-.77)/.21)**2)
        ink = (ramp[...,None]*color + shine[...,None]*[143,126,99])
        metal, rough = .0,.58
        if i in (0,1,2,3):
            if name == "hive-tree":
                oak = np.sin(7*a+4*y+.4*np.cos(19*y))
                ink *= (1-.21*np.maximum(oak,0)**6)[...,None]
            elif name in list(SWATCHES)[:5]:
                vein = np.exp(-(x/.052)**2)
                for f in (.18,.34,.49,.68):
                    vein += .67*np.exp(-((y-f-.22*x**1.25)/.015)**2)*(1-x*x)
                ink += (vein*np.sin(np.pi*y)**2)[...,None]*[67,73,31]
            else:
                freckles = np.maximum(np.cos(27*a+5*y)*np.sin(45*y+11*a),0)**6
                ink *= (1-.21*freckles)[...,None]
        if i in (4,5,6,7):
            # Hand-stitched fabric headers, or patterns on the petals.
            edge = y-.19-.026*np.cos(6*a)
            ink *= (1-.34*np.exp(-(edge/.014)**2))[...,None]
            seam = np.exp(-((edge-.035)/.011)**2)*(np.cos(a*37)>0)
            ink += seam[...,None]*[66,78,51]
            if name == "void-cap":
                dot = np.maximum(np.cos(11*a+31*y)*np.sin(23*y-4*a),0)**10
                ink += dot[...,None]*[90,80,108]
            elif name == "swap-mage":
                ink *= (1+.16*np.cos(11*a+16*y)*np.cos(11*a-16*y))[...,None]
            elif name == "blast-engineer" and i == 6:
                ink *= (1-.59*(np.sin(8*a+22*y)>0))[...,None]
        if 8<=i<=11:
            metal,rough = (.37,.32) if i!=11 else (.08,.52)
            ink += np.exp(-((y-.68)/.041)**2)[...,None]*[53,48,37]
            ink += (np.cos(16*a)*np.sin(87*y)*.021)[...,None]*color
        if i in (12,13,15):
            rough = .25
            ink += (y*y)[...,None]*[31,64,92]
        if i == 14:
            rough = .29
        sl = np.s_[i//4*256:(i//4+1)*256,i%4*256:(i%4+1)*256]
        atlas[sl] = ink
        orm[sl] = [255,255*rough,255*metal]
        light[sl] = ink*(.79 if i in (12,13) else .21 if i==15 else 0)
    def image(suffix, data):
        path = folder / (name+"_"+suffix+".png")
        Image.fromarray(np.clip(data,0,255).astype(np.uint8)).save(path)
        return str(path)
    return glb.Material("garden-zones",image("base",atlas),orm=image("orm",orm),
                        emissive=image("emit",light))