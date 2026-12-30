"""Rebuild both storm fighters: python -B art/plants/storm_pair.py.
Pass a fighter id, e.g. fist-radish, to rebuild just that fighter.

One skin per fighter, five independently visible mesh nodes, 30 fps. The
root remains planted while the engine owns the aim joint. +Y up, +Z forward.
"""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import clip, cos, exp, pi, sin
from PIL import Image

from lantern_berry import ART, PALETTE, X, Y, Z, TAU, bez, glb, mesh, normals, unit, xyz

ORIGIN = np.zeros(3)
FACES = {"storm-iris": np.array([0., .751, .014]), "fist-radish": np.array([0., .515, 0.])}
HITS = {"attack": [12], "cast": [15], "ultimate": [30, 40, 50]}
LENGTHS = {"idle": 60, "deploy": 24, "attack": 30, "hit": 9, "cast": 34,
           "ultimate": 78, "death": 36, "victory": 60}
CORE = np.array([0., .17, .212])
FIST = {s: np.array([s*.353, .48+s*.046, .272+s*.035]) for s in (-1, 1)}


def material(folder, iris):
    # Share the garden palette. The major surfaces each get a bespoke painted tile.
    tiles = PALETTE.copy()
    tiles[0] = ("241247", "4226be", "6863fc", "c5a7ff", .50, 0)
    tiles[4] = ("9d663b", "ffbb4e", "ffe779", "fffabb", .61, 0) if iris else (
        "a77467", "efd5b0", "fff6da", "e8eead", .58, 0)
    tiles[8] = ("230f3f", "382177", "5444c6", "967bee", .48, 0)
    tiles[9] = ("461229", "921433", "dd2933", "ff7647", .56, 0)
    tiles[10] = ("210f45", "282588", "344de9", "6cdafa", .43, 0)
    tiles[11] = ("ad4d0d", "f8980e", "ffd635", "fff594", .31, .13)
    tiles[15] = ("650d2b", "be132d", "f12c32", "ff6853", .38, 0)
    size = 256
    atlas = np.zeros((1024,1024,3))
    orm, glow = np.zeros_like(atlas), np.zeros_like(atlas)
    t, u = np.mgrid[0:size, 0:size] / (size-1)
    w = np.abs(sin(u*TAU))
    for i, (*stops, rough, metal) in enumerate(tiles):
        ramp = np.array([list(bytes.fromhex(c)) for c in stops])
        col = xyz(*[np.interp(t, [0, .32, .7, 1], c) for c in ramp.T])
        em = np.zeros_like(col)
        if i in (0, 10):
            # Iris guides: gold beard at the throat, fading into forked pale veins.
            x = w / (.27+.83*t)
            col *= (1 + .12*cos(14*x) + .17*w**6)[..., None]
            vein = sum(exp(-((x-k)/.026)**2) for k in (.19,.41,.65,.89))
            col += (vein*sin(pi*t)**2)[..., None]*[54,62,60]
            gold = clip((.25-.32*t+.025*cos(51*t)-w)*55,0,1)*(t>.04)
            col = col*(1-gold[...,None]) + gold[...,None]*[255,196,55]
            em = gold[...,None]*[223,130,15] + (vein*sin(pi*t)**2)[...,None]*[0,57,90]
        elif i in (2,3,12,13,14):
            mid = exp(-(w/.053)**2)*.82
            for v in (.19,.37,.54,.69):
                mid += .41*exp(-((t-v-.22*w**1.25)/.011)**2)*(1-w**4)
            mid *= sin(pi*t)**.5
            col += mid[...,None]*[96,74,25]
            em = mid[...,None]*[45,72,9]
        elif i == 15:
            # Soft seams and fine ivory stitches, following the glove panels.
            line = t-.295-.07*cos(TAU*u)
            col *= (1-.36*exp(-(line/.014)**2))[...,None]
            stitch = exp(-((line-.027)/.006)**2)*(cos(42*TAU*u)>.1)
            col += stitch[...,None]*[37,121,85]
        elif i == 9:
            col += exp(-((np.abs(t-.50)-.32)/.022)**2)[...,None]*[60,115,52]
        elif i in (1,6,11):
            em = col * ([.92,.81,.26] if i==11 else [.38,.32,.14])
        row, column = divmod(i,4)
        rect = np.s_[row*size:(row+1)*size, column*size:(column+1)*size]
        atlas[rect], orm[rect], glow[rect] = col, [255,255*rough,255*metal], em

    def png(label, data):
        path = Path(folder)/(label+".png")
        Image.fromarray(clip(data,0,255).astype(np.uint8)).save(path)
        return str(path)

    return glb.Material("bloom" if iris else "boxing", png("color",atlas),
                        orm=png("orm",orm), emissive=png("glow",glow))


class Model:
    def __init__(self, name):
        self.name = name
        self.face = FACES[name]
        self.iris = name == "storm-iris"
        self.joints, self.parts, self.tiers = [], [], []
        self.joint("root", None, ORIGIN)
        self.joint("aim", "root", ORIGIN)
        self.joint("body", "aim", self.face)
        self.attach = {"ground": ("root", ORIGIN), "center": ("body", self.face),
                       "head": ("body", self.face+Y*(.26 if self.iris else .34))}

    def joint(self, name, parent, center):
        self.joints.append(glb.Joint(name, parent, center))
        return center

    def grid(self, surface, tile, bone):
        h, w = surface.shape[:2]
        k = np.arange(h*w).reshape(h,w)[:-1,:-1].flatten()
        tri = np.vstack([xyz(k,k+1,k+w), xyz(k+w,k+1,k+w+1)])
        s,t = mesh(w-1,h-1)
        uv = (xyz(s/TAU,t)*.984 + .008 + [tile%4,tile//4])/4
        j = next(i for i,b in enumerate(self.joints) if b.name==bone)
        self.parts.append(glb.Part(bone, surface.reshape(-1,3), normals(surface).reshape(-1,3),
                                   uv.reshape(-1,2), tri, np.full((h*w,1),j), np.ones((h*w,1))))

    def oval(self, c, r, tile, bone, angle=(0,0,0), seg=(14,8), power=1):
        a,t = mesh(*seg)
        b = (t-.5)*(pi-.003)
        v = xyz(sin(a)*cos(b), sin(b), cos(a)*cos(b))
        v = np.sign(v)*np.abs(v)**power*r
        self.grid(c+glb.qrot(glb.qeuler(*angle),v),tile,bone)

    def tube(self, path, widths, tile, bone, axis=X, sides=8):
        a,_ = mesh(sides,len(path)-1)
        tangent = unit(np.gradient(path,axis=0))
        up = unit(np.cross(axis,tangent))
        right = unit(np.cross(tangent,up))
        offset = xyz(sin(a))*right[:,None] + xyz(cos(a))*up[:,None]
        self.grid(path[:,None]+offset*np.asarray(widths).reshape(-1,1,1),tile,bone)

    def blade(self, path, width, tile, bone, side, thick=.027, ruffle=0, seg=(10,8)):
        # Asymmetric, cupped, solid blades. Iris petals widen towards their frilled ends.
        a,t = mesh(*seg)
        p = bez(path,t[:,0])
        v = unit(np.gradient(p,axis=0))
        up = unit(np.cross(side,v)) if side is not None else unit(np.cross(np.cross(v,Z),v))
        right = unit(np.cross(v,up))
        edge = sin(a)
        taper = (.002+sin(pi*t))**(.49 if ruffle else .69)
        breadth = width*(.51+.89*t if ruffle else 1.07-.19*t)
        frill = ruffle*sin(10*edge+6*t)*edge**2*t
        offset = xyz(edge*breadth)*right[:,None] + xyz(thick*cos(a)-width*.26*edge**2+frill)*up[:,None]
        self.grid(p[:,None]+offset*xyz(taper),tile,bone)

    def tier(self, name):
        def join(attr):
            return np.concatenate([getattr(p,attr) for p in self.parts])
        offsets = np.cumsum([0] + [len(p.verts) for p in self.parts])
        tris = np.concatenate([p.tris+o for p,o in zip(self.parts,offsets)])
        self.tiers.append(glb.Part(name, join("verts"), join("normals"), join("uvs"),
                                   tris, join("joints"), join("weights")))
        self.parts.clear()

    def eyes(self):
        for s in (-1, 1):
            delta = [s*.085,-.023,.18] if self.iris else [s*.115,.089,.252]
            eye = self.joint(f"eye{s}", "body", self.face+delta)
            self.oval(eye,[.044,.061,.035],5,f"eye{s}",(0,s*14,s*8),(18,12))
            self.oval(eye+[-.009,.022,.03+s*.002],[.014,.016,.009],6,f"eye{s}",seg=(10,6))
            self.oval(eye+[.009,-.021,.029-s*.002],[.006,.007,.005],1,f"eye{s}",seg=(8,5))
            self.oval(eye+[s*.037,-.062,-.023 if self.iris else -.012],
                      [.037,.014,.013],7,"body",(12,s*29,0),(10,6))
            if not self.iris:  # determined brows, tucked against the headband
                p = bez([eye+[s*x,y,z] for x,y,z in [(-.047,.05,.017),(-.018,.05,.02),
                                                       (.042,.104,-.008),(.075,.086,-.032)]],np.linspace(0,1,9))
                self.tube(p,[.005,.014,.018,.019,.019,.018,.016,.01,.002],5,"body",Y,7)

    def ground(self):
        self.oval(Y*.116,[.159,.116,.139],2 if self.iris else 4,"root",seg=(20,12))
        count = 7 if self.iris else 4
        for i in range(count):
            a = TAU*(i+.5)/count
            r, side = sin(a)*X+cos(a)*Z, -cos(a)*X+sin(a)*Z
            d = .456 if self.iris else .354
            self.blade([Y*.104, Y*.28+r*.14, Y*.076+r*.32, Y*.043+r*d],
                       .103 if self.iris else .116, 3 if i%2 else 12,"root",side,seg=(10,8))
        for s in (-1,1):
            p = bez([[0,.14,0],[s*.14,.08,.03],[s*.17,.075,.19],[s*.25,.032,.241]],np.linspace(0,1,10))
            self.tube(p,np.linspace(.079,.008,10),2 if self.iris else 4,"root",X,10)

    def iris_flower(self):
        c = self.face
        self.ground()
        # Stem base is pinned to the aim axis; its length follows the moving flower.
        self.joint("stalk", "aim", Y*.116)
        t = np.linspace(0,1,17)
        self.tube(bez([Y*.116, [0,.26,-.13], [0,.45,-.09], c],t),
                  .079+.018*cos(t*TAU),2,"stalk",X,14)
        self.oval(c-Z*.055,[.273,.228,.206],8,"body",seg=(24,14))
        self.oval(c+Z*.052,[.209,.188,.139],4,"body",seg=(24,14))
        self.eyes()
        # Three upright standards behind the brow. The lower falls curl out at the sides.
        for i in (-1,0,1):
            origin = self.joint(f"standard{i}","body",c+[i*.08,.043,-.119])
            h = .341 if i else .542
            self.blade([origin,c+[i*.207,.246,-.015],c+[i*.402,h,-.218], c+[i*.411,h,-.145]],
                       .144 if i else .166,0 if i else 10,f"standard{i}",[1,-i*.44,0],.048,.043,(18,12))
        for s in (-1,1):
            tip = self.joint(f"fall{s}","body",c+[s*.121,.089,-.026])
            self.blade([tip,c+[s*.348,.183,.118],c+[s*.553,-.17,.082],c+[s*.371,-.268,.133]],
                       .139,10,f"fall{s}",None,.041,.032,(20,13))
            self.blade([c+[s*.06,-.108,.006],c+[s*.12,-.22,.20],c+[s*.27,-.306,.052],
                        c+[s*.315,-.245,.137]],.104,0,"body",Z,.03,.018,(12,8))
            # Curved golden anthers frame the lightning core.
            path = bez([c+[s*x,y,z] for x,y,z in ((.038,.128,.127),(.137,.145,.213),
                                                      (.209,.291,.073),(.24,.29,.055))],np.linspace(0,1,10))
            self.tube(path,np.linspace(.025,.012,10),1,"body",Z)
            self.oval(path[-1],[.037,.068,.036],11,"body",(0,0,-s*32),(10,7))
            base = self.joint(f"blade{s}","body",c+[s*.02,-.177,-.015])
            self.blade([base,c+[s*.24,-.384,.01],c+[s*.371,-.432,.06],c+[s*.479,-.29,.134]],
                       .083,13,f"blade{s}",[.2,-s*.63,.74],.037)
            self.blade([Y*.10,[s*.173,.18,-.26],[s*.234,.56,-.321],[s*.345,.867,-.345]],
                       .091,12,"root",X,.029,seg=(10,10))
        stone = self.joint("thunder","body",c+CORE)
        # A pointed electrum lozenge in a dark bezel, with a cream lightning stroke.
        self.oval(stone-Z*.042,[.105,.139,.058],8,"thunder",seg=(16,10),power=1.48)
        self.oval(stone,[.089,.125,.067],11,"thunder",seg=(18,12),power=1.49)
        self.tube(stone+np.array([[.023,.085,.029],[-.021,.012,.061],[.022,.006,.062],
                                  [-.017,-.079,.028]]),[.005,.018,.017,.003],6,"thunder",Z,8)
        self.attach.update(muzzle=("thunder",stone+Z*.078), hand=("blade-1",c+[-.45,-.31,.119]))
        self.tier("iris")

        # Gilded feelers, long lateral falls, two small buds and a forked thunder crest.
        for s in (-1,1):
            p = bez([c+[s*x,y,z] for x,y,z in [(.10,.12,-.14),(.44,.28,-.32),
                                                  (.56,.489,-.255),(.477,.59,-.143)]],np.linspace(0,1,15))
            self.tube(p,np.linspace(.031,.016,15),1,"body",Z,9)
            self.oval(p[-1],[.056,.089,.059],11,"body",(0,0,s*24),(12,8),1.45)
        self.tier("star2")
        for s in (-1,1):
            self.blade([c-Z*.08,c+[s*.224,.11,-.29],c+[s*.57,.23,-.19],c+[s*.638,.014,-.055]],
                       .127,0,"body",Y,.035,.035,(16,10))
            self.blade([c-Z*.18,c+[s*.22,.16,-.39],c+[s*.35,.07,-.521],c+[s*.426,-.16,-.50]],
                       .125,10,"body",Y,.034,.03,(12,9))
        self.tier("star3")
        for s in (-1,1):
            p = bez([Y*.113,[s*.22,.205,-.22],[s*.428,.32,-.409],[s*.48,.53,-.32]],np.linspace(0,1,9))
            self.tube(p,.034,3,"root",Z,8)
            self.oval(p[-1],[.109,.152,.109],0,"root",(0,0,-s*31),(14,9))
            for a in (-1,1):
                self.blade([p[-1]-Y*.14,p[-1]+X*a*.102-Y*.124,p[-1]+X*a*.124,
                            p[-1]+X*a*.144+Y*.052],.058,14,"root",Z,seg=(8,6))
        self.tier("star4")
        for s in (-1,1):
            pts = c+np.array([[s*x,y,z] for x,y,z in ((.08,.24,-.175),(.158,.47,-.185),
                            (.305,.521,-.138),(.24,.58,-.116),(.331,.69,-.06))])
            self.tube(pts,[.076,.065,.058,.052,.004],11,"body",Z,10)
            self.blade([c-Z*.139,c+[s*.08,.27,-.395],c+[s*.184,.648,-.372],c+[s*.044,.71,-.253]],
                       .156,10,"body",X,.043,.03,(18,12))
        self.tier("star5")

    def boxer(self):
        c = self.face
        self.ground()
        # Daikon: broad shoulders flow into a narrow, slightly curled root tip.
        def root(a,t):
            v = (t-.5)*(pi-.002)
            r = cos(v)*(.956+.32*sin(v))
            return c+xyz(.304*r*sin(a), .383*sin(v), .269*r*cos(a)-.045*clip(-sin(v),0,1)**3)

        a,t = mesh(36,24)
        self.grid(root(a,t),4,"body")
        self.eyes()
        for s in (-1,1):
            for i in range(2):
                self.oval(c+[s*(.113-.022*i),-.104-.058*i,.190-.044*i],
                          [.034,.009,.008],7,"body",(17,s*26,s*8),(8,4))
        # A raised wrapped headband, not a stripe painted onto the root.
        a,t = mesh(36,10)
        v = .729+.055*sin((t-.5)*pi)+.014*cos(a+.69)
        self.grid(root(a,v)+xyz(sin(a),0,cos(a))*xyz(.008+.023*sin(t*pi)),9,"body")
        knot = c+[-.132,.25,-.181]
        self.oval(knot,[.074,.057,.06],15,"body",seg=(12,7))
        for s in (-1,1):
            self.blade([knot,knot+[-.11,.07,-.05],knot+[-.107,s*.13,-.17],knot+[-.19,s*.12,-.28]],
                       .058,9,"body",Y,.02,seg=(8,7))
        crown = self.joint("crown", "body", c+Y*.338)
        for i in range(7):
            a = TAU*(i+.5)/7
            r = sin(a)*X+cos(a)*Z
            h = .235+.26*(.5-.5*cos(a))+.055*sin(3*a)
            self.blade([crown,crown+Y*.215+r*.044,crown+r*.304+Y*(h+.115),
                        crown+r*(.327+.055*sin(3*a))+Y*(h-.141)],
                       .113 if i!=3 else .139, 13 if i%2 else 3,"crown",
                       -cos(a)*X+sin(a)*Z, .038, seg=(12,10))
        for s in (-1,1):
            base = self.joint(f"arm{s}","aim",c+[s*.19,-.024,.043])
            # Rest arm lies along +Z. The animation aligns it to the glove cuff each frame.
            a,t = mesh(12,8)
            r = .064+.012*cos(t*TAU)
            self.grid(base+xyz(r*sin(a),-r*cos(a),t*.27),4,f"arm{s}")
            g = self.joint(f"glove{s}","aim",FIST[s])
            joint = f"glove{s}"
            # Three distinct leather pads: knuckles, thumb and soft wrist cuff.
            self.oval(g,[.187,.192,.173],15,joint,(0,0,-s*7),(24,16),.79)
            self.oval(g+[-s*.128,-.075,.002],[.082,.105,.121],15,joint,(-28,0,-s*29),(16,10),.9)
            self.oval(g+[0,-.043,-.139],[.149,.135,.088],8,joint,seg=(18,10),power=.69)
            for offset in (-.181,-.106):
                a,t = mesh(6,20)
                ring = .013*cos(a)
                self.grid(g+xyz((.145+ring)*sin(t*TAU),-.043+(.132+ring)*cos(t*TAU),
                                offset+.013*sin(a)),1,joint)
            # Gold star inlay on the outward-facing pad.
            self.badge(g+X*s*.186, .105, joint, Y, Z*s)
        self.joint("impact", "aim", FIST[-1]+Z*.18)
        # Keep hand fixed to its old left-knuckle transform except during a right cross.
        self.joint("handGuide", "glove-1", FIST[-1])
        self.attach.update(muzzle=("impact",FIST[-1]+Z*.18), hand=("handGuide",FIST[-1]+Z*.175))
        self.tier("radish")

        # Gauntlet fins, headband streamers, a second leaf crown and a prizefighter cape.
        for s in (-1,1):
            g = FIST[s]
            for i in range(2):
                self.blade([g+Z*-.102,g+[s*.16,.028,-.16],g+[s*.233,.18-.156*i,-.22],
                            g+[s*(.242+.046*i),.317-.24*i,-.458+.144*i]],
                           .096,11,f"glove{s}",X,.033,seg=(12,9))
        self.tier("star2")
        for s in (-1,1):
            self.blade([knot,knot+[s*.17,.115,-.11],knot+[s*.32,.163,-.23],
                        c+[s*.535,.39,-.46]],.113,15,"body",Y,.031,seg=(12,10))
            self.blade([knot,knot+[s*.19,.10,-.16],knot+[s*.36,.056,-.34],
                        c+[s*.50,.12,-.553]],.082,9,"body",Y,.023,seg=(10,8))
        self.tier("star3")
        for s in (-1,1):
            self.blade([crown,crown+[s*.225,.05,-.13],crown+[s*.471,.305,-.12],
                        crown+[s*.429,.493,-.038]],.106,14,"crown",Z,.039,seg=(12,10))
            self.blade([crown,crown+[s*.153,.07,.061],crown+[s*.246,.382,.072],
                        crown+[s*.16,.534,.071]],.097,11,"crown",X,.031,seg=(10,9))
        self.tier("star4")
        for s in (-1,1):
            for i in range(3):
                self.blade([c+[0,.071,-.126],c+[s*.224,.161,-.32],c+[s*.54,-.026,-.39],
                            c+[s*(.715-.164*i),-.143,-.279-.193*i]],
                           .184,15 if i!=1 else 9,"body",[1,.26,-s*.7],.045,seg=(12,8))
            self.blade([c+Z*-.167,c+[s*.341,.245,-.294],c+[s*.523,.211,-.31],
                        c+[s*.624,.32,-.226]],.11,1,"body",Y,.04,seg=(10,8))
        self.tier("star5")

    def badge(self, center, radius, bone, across, up):
        a,t = mesh(20,4)
        r = radius*(.72+.28*cos(a*5))*t
        outward = np.cross(across,up)
        p = center + xyz(r*sin(a))*across + xyz(r*cos(a))*up
        self.grid(p + xyz(.014-.022*t*t)*outward,1,bone)


# Pose values: height offset, forward lean, twist, charge, left/right impulse, cheer.
REST = (0,0,0,0,0,0,0)
GUARD = (-.045,-8,-14,.47,0,0,0)
KEYS = {
    "deploy": [(0,-.085,21,0,.93,0,0,0), (5,-.10,27,0,1,0,0,0),
               (10,.069,-14,7,0,0,0,.93), (14,-.057,12,-4,.4,0,0,0),
               (19,.019,-5,0,0,0,0,.18), (24,*REST)],
    "attack": [(0,*REST), (3,.019,6,8,0,0,0,0), (8,-.071,-17,-26,.88,0,0,0),
               (9,-.071,-19,-28,.94,0,0,0), (12,.021,12,15,0,1,0,0),
               (14,.01,15,18,0,.96,0,0), (18,-.052,18,15,0,.57,0,0),
               (24,.03,-7,-6,.06,0,0,0), (30,*REST)],
    # Rear-hand cross: turn the right shoulder back, drive it through, recoil to guard.
    "attack_right": [(0,*REST), (3,.016,5,-7,0,0,0,0),
                     (8,-.057,-14,24,.81,0,0,0), (9,-.061,-17,29,.96,0,0,0),
                     (12,.016,13,-19,0,0,1,0), (14,.005,16,-21,0,0,.97,0),
                     (18,-.034,11,-13,0,0,.48,0), (22,.023,-6,8,.09,0,0,0),
                     (26,-.008,3,-3,0,0,0,0), (30,*REST)],
    "hit": [(0,*REST), (1,-.077,-23,-18,.59,0,0,.26), (3,-.046,-13,-11,.28,0,0,.16),
            (5,.024,8,5,0,0,0,0), (9,*REST)],
    "cast": [(0,*REST), (5,.048,8,11,0,0,0,.5), (10,-.086,-21,-5,.94,0,0,0),
             (12,-.096,-27,-7,1,0,0,0), (15,.068,11,0,0,1,1,0), (19,.052,16,0,0,.99,.99,0),
             (23,-.056,18,7,.2,.28,.28,0), (29,.025,-8,-3,0,0,0,.24), (34,*REST)],
    "ultimate": [(0,*REST), (7,-.055,15,15,.4,0,0,0), (15,.091,-14,-4,0,0,0,1),
                 (21,.018,-6,-6,.18,0,0,.5), (24,*GUARD),
                 (27,-.067,-16,-26,.92,0,0,0), (30,.034,13,23,0,1,0,0), (32,.016,15,22,0,.9,0,0),
                 (37,-.069,-16,27,.9,0,0,0), (40,.034,13,-24,0,0,1,0), (42,.016,15,-21,0,0,.9,0),
                 (47,-.083,-21,0,1,0,0,0), (50,.067,14,0,0,1,1,0), (51,.055,15,0,0,.96,.96,0),
                 (54,*GUARD), (60,-.064,18,9,.6,0,0,0), (67,.079,-13,-8,0,0,0,.71),
                 (73,-.037,7,3,.12,0,0,0), (78,*REST)],
    "death": [(0,*REST), (3,.024,-19,16,.4,0,0,.24), (6,-.082,16,-9,.9,0,0,0),
              (14,-.088,31,-17,.4,0,0,0), (19,-.061,18,-10,.61,0,0,0),
              (27,-.094,29,-22,.66,0,0,0), (36,-.094,29,-22,.66,0,0,0)],
}


def sample(name, f):
    if name == "idle":
        q = TAU*f/60
        return np.array([.019*sin(q), 3*sin(q), 6*sin(q), .034*(1-cos(q)), 0,0,0])
    if name == "victory":
        q = TAU*f/60
        return np.array([.074*sin(q)**2, -13*sin(q)**2, 26*sin(q),0,0,0,sin(q)**2])
    keys = np.array(KEYS[name])
    j = np.clip(np.searchsorted(keys[:,0],f),1,len(keys)-1)
    a,b = keys[j-1],keys[j]
    t = clip((f-a[0])/(b[0]-a[0]),0,1)
    return a[1:]+(b[1:]-a[1:])*t*t*(3-2*t)


def make_clip(model, name, length):
    tracks = {}
    beat = "attack" if name == "attack_right" else name

    def key(bone, **channels):
        ch = tracks.setdefault(bone,{})
        for k,v in channels.items():
            ch.setdefault(k,[]).append(v)

    c = model.face
    for f in range(length+1):
        lift, lean, twist, pull, left, right, cheer = sample(name,f)
        # React two frames late, wrapping the actual loop rather than its lead-in.
        lag = f-2
        if name=="ultimate" and 24<=f<26:
            lag += 30
        elif name in ("idle","victory"):
            lag %= length
        prev = sample(name,max(lag,0))
        kick = max(left,right)
        lag_nod = lean-prev[1]
        if name not in ("idle","victory"):
            lag_nod *= min(1,(length-f)/2)
        blink = 1.0
        for at in {"idle":[44],"attack":[9],"cast":[11],"ultimate":[8,47],
                   "victory":[7,37],"hit":[1]}.get(beat,[]):
            blink -= .92*exp(-((f-at)/.86)**2)
        if name=="deploy":
            scale = np.interp(f,[0,5,10,14,19,24],[.04,.27,1.06,.96,1.02,1])
            key("root", S=[scale]*3)
            blink = np.interp(f,[0,9,12],[.08,.08,1])
        if name=="death":
            key("root", S=[np.interp(f,[0,28,36],[1,1,.032])]*3)
            blink = np.interp(f,[0,4],[1,.071])
        for s in (-1,1):
            key(f"eye{s}",S=[1,blink,1])
        if model.iris:
            # Pull the petals around the core; open and thrust before each arc.
            pos = c+[.003*twist,1.43*lift,.011*lean+.097*kick]
            rot = glb.qeuler(lean*.77-6,twist*.61,-twist*.52)
            key("body",T=pos,R=rot)
            start = Y*.116
            key("stalk", R=glb.qfromto(c-start,pos-start),
                S=[1,np.linalg.norm(pos-start)/np.linalg.norm(c-start),1])
            key("thunder",T=CORE+Z*(.076*kick-.046*pull),S=[1+.39*kick+.22*pull]*3)
            key("standard0",R=glb.qeuler(26*pull-22*kick-lag_nod*.49,0,-twist*.35))
            for s in (-1,1):
                key(f"standard{s}",R=glb.qeuler(28*pull-17*kick-lag_nod*.63,0,s*(21*pull-18*kick)))
                key(f"fall{s}",R=glb.qeuler(-lag_nod*.42,-s*33*pull,s*(17*kick+23*cheer-14*pull)))
                key(f"blade{s}",R=glb.qeuler(0,-s*23*kick,s*(44*cheer+27*kick+lag_nod*.57)))
        else:
            pos = c+[.0024*twist,lift,.0055*lean+.045*kick]
            rot = glb.qeuler(.65*lean-3,twist,-twist*.28)
            key("body",T=pos,R=rot)
            key("crown",R=glb.qeuler(-lag_nod*.66+pull*12,0,twist*.41))
            impacts = []
            for s, punch in [(-1,left),(1,right)]:
                # Non-striking hand guards the cheek, then switches on the second jab.
                other = right if s<0 else left
                both = min(left,right)
                arm = pos+glb.qrot(rot,[s*.19,-.024,.043])
                fist = FIST[s]+[s*(-.258*punch+.117*both+.037*pull+.079*cheer),
                                lift*.42+.136*punch+.066*other-.062*pull+.409*cheer,
                                .638*punch-.123*pull-.041*other-.064*cheer]
                if name=="death":
                    fist = fist-Y*np.interp(f,[0,6,14,19,27],[0,.05,.124,.082,.116])
                orientation = glb.qeuler(-18+21*punch-28*cheer,-s*(14-11*punch),s*(14-9*punch))
                key(f"glove{s}",T=fist,R=orientation)
                end = fist+glb.qrot(orientation,[0,-.043,-.126])
                key(f"arm{s}",T=arm,R=glb.qfromto(Z,end-arm),S=[1,1,np.linalg.norm(end-arm)/.27])
                impacts.append(fist+glb.qrot(orientation,[0,0,.178]))
            # Blend the event anchor to the punching hand, or the midpoint of a two-fist slam.
            weight = right*(1-.5*left)
            if name == "attack_right":
                # Change hands before the wind-up, never partway through the strike.
                t = np.interp(f,[0,6,20,length],[0,1,1,0])
                weight = t*t*(3-2*t)
                # Express the right glove in the left glove frame; hand keeps its tip offset.
                l, r = tracks["glove-1"], tracks["glove1"]
                inv = glb.qinv(l["R"][-1])
                local_r = glb.qmul(inv,r["R"][-1])
                target = glb.qrot(inv,r["T"][-1]-l["T"][-1])
                key("handGuide",T=weight*target,
                    R=glb.qslerp(glb.qeuler(),local_r,weight))
            key("impact",T=impacts[0]+(impacts[1]-impacts[0])*weight)
    return glb.Clip(length/glb.FPS,loop=name in ("idle","victory"),hits=HITS.get(beat,[]),
                    section=(24,54) if name=="ultimate" else None,tracks=tracks)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fighter", nargs="?", choices=FACES)
    fighter = parser.parse_args().fighter
    for name in ([fighter] if fighter else FACES):
        model = Model(name)
        if model.iris:
            model.iris_flower()
        else:
            model.boxer()
        clips = {k:make_clip(model,k,n) for k,n in LENGTHS.items()}
        if name == "fist-radish":
            clips["attack_right"] = make_clip(model,"attack_right",LENGTHS["attack"])
        target = ART / "out" / "plants" / (name+".glb")
        with TemporaryDirectory(prefix=name) as folder:
            glb.write(str(target),model.joints,model.tiers,[material(folder,model.iris)],clips,model.attach)


if __name__ == "__main__":
    main()
