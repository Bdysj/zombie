"""Build the light, guard and healing plants: python -B art/plants/trio.py.

Reuse the garden mesh primitives and the common 30-fps beat sheet. The three
rigs have different moving parts, silhouettes and contact points, in metres.
"""
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import clip, cos, exp, pi, sin
from PIL import Image

from lantern_berry import ART, PALETTE, X, Y, Z, TAU, bez, glb, mesh, unit, xyz
from storm_pair import HITS, LENGTHS, Model, ORIGIN, sample


def paint(folder):
    # Ramp stops are in sRGB; the packed map stores occlusion, roughness and metal.
    colors = PALETTE.copy()
    colors[0] = ("312180", "436ddb", "67dcf9", "f1ffff", .33, .06)
    colors[2] = ("073136", "09634c", "259775", "91d87b", .42, 0)
    colors[3] = ("145336", "348648", "75c560", "d7eb7e", .43, 0)
    colors[8] = ("341c77", "724cd3", "b688fc", "eaf7ff", .38, .04)
    colors[9] = ("492236", "763528", "ab542b", "de9043", .70, 0)
    colors[10] = ("4432b9", "4895ea", "43f8ff", "eeffff", .22, .21)
    colors[11] = ("88522a", "db974d", "ffe28a", "fff4cd", .52, .05)
    colors[12] = ("192b2d", "254230", "4d7030", "b5be45", .57, .08)
    colors[13] = ("7ddcbc", "fff7da", "fffced", "c5edbc", .47, 0)
    colors[14] = ("77371e", "bc5c28", "eda344", "fff0a3", .64, 0)
    colors[15] = ("166451", "28ac88", "7aeeba", "efffb9", .31, .03)
    n = 256
    atlas = np.zeros((n*4,n*4,3))
    orm, glow = np.zeros_like(atlas), np.zeros_like(atlas)
    v, u = np.mgrid[0:n, 0:n]/(n-1)
    a, w = u*TAU, np.abs(sin(u*TAU))
    for i, (*stops, rough, metal) in enumerate(colors):
        rgb = np.array([list(bytes.fromhex(k)) for k in stops])
        color = xyz(*[np.interp(v,[0,.31,.72,1],c) for c in rgb.T])
        light = np.zeros_like(color)
        if i in (0,8,2,3):
            vein = exp(-(w/.053)**2)
            if i in (0,8):
                vein += .52*exp(-((w-.33-.27*v)/.035)**2) + .9*w**14
                color *= (.94+.075*cos(11*w+v*2))[...,None]
                light = (vein*sin(v*pi))[...,None]*[24,85,105]
            else:
                for h in (.18,.37,.55,.74):
                    vein += .52*exp(-((v-h-.212*w**1.3)/.011)**2)*(1-w**3)
            color += (vein*sin(v*pi)**.5)[...,None]*[93,67,28]
        elif i in (9,12):  # overlapping oak scales with a gilded upper edge
            for j in range(5):
                arc = (j+.56+.45*cos(12*a+j*pi))/5
                color *= (1-.29*exp(-((v-arc)/.019)**2))[...,None]
                color += exp(-((v-arc-.024)/.009)**2)[...,None]*[32,25,8]
        elif i == 10:  # broad bands refract differently on adjacent facets
            color *= (.91+.09*cos(4*a)+.077*sin(7*a+v*8))[...,None]
            color += (clip(cos(6*a-14*v),0,1)**15)[...,None]*[46,55,44]
            light = color*[.11,.49,.62]
        elif i == 13:
            color *= (.968+.032*cos(6*a))[...,None]
            lace = exp(-((v-.148-.026*cos(12*a))/.015)**2)
            color += lace[...,None]*[28,22,9]
            light = lace[...,None]*[18,101,76]
        elif i == 14:
            color *= (.97+.027*cos(14*a+v*4)+.017*cos(27*a-v*8))[...,None]
        elif i in (1,6,15):
            light = color*([.14,.53,.37] if i==15 else [.42,.31,.12])
        row, col = divmod(i,4)
        tile = np.s_[row*n:(row+1)*n,col*n:(col+1)*n]
        atlas[tile], orm[tile], glow[tile] = color, [255,255*rough,255*metal], light

    def png(name, data):
        path = Path(folder)/(name+".png")
        Image.fromarray(clip(data,0,255).astype(np.uint8)).save(path)
        return str(path)

    return glb.Material("glasshouse", png("base",atlas), orm=png("orm",orm), emissive=png("emit",glow))


def radial(degrees):
    a = np.deg2rad(degrees)
    return sin(a)*X+cos(a)*Z, -cos(a)*X+sin(a)*Z


class Plant(Model):
    def __init__(self):
        self.joints, self.parts, self.tiers = [], [], []
        self.joint("root", None, ORIGIN)
        self.joint("aim", "root", ORIGIN)
        self.joint("body", "aim", self.face)
        self.attach = {"ground": ("root",ORIGIN), "center": ("body",self.face),
                       "head": ("body",self.face+Y*self.height)}
        self.build()

    def expression(self, offset, radius, style):
        for s in (-1,1):
            j = f"eye{s}"
            eye = self.joint(j,"body",self.face+offset*[s,1,1])
            self.oval(eye,[radius,radius*1.28,radius*.73],5,j,(0,s*19,s*5),(16,10))
            self.oval(eye+[-.18*radius,.47*radius,(.61+.03*s)*radius],
                      radius*np.array([.31,.33,.19]),6,j,seg=(10,6))
            self.oval(eye+[.24*radius,-.41*radius,.66*radius],
                      radius*np.array([.135,.15,.09]),1,j,seg=(8,4))
            self.oval(eye+[s*.92*radius,-1.24*radius,-.35*radius],
                      radius*np.array([.79,.31,.26]),7,"body",(4,s*32,0),(12,6))
            if style == "guard":
                line = [(-1,.83,.28),(-.23,1.1,.38),(.66,1.88,.13),(1.53,1.78,-.91)]
            elif style == "soft":
                line = [(.28,.78,.15),(.61,.55,.13),(1.18,.73,-.31),(1.28,1.17,-.46)]
            else:
                continue
            points = bez([eye+radius*np.array([s*x,y,z]) for x,y,z in line],np.linspace(0,1,9))
            self.tube(points,radius*np.array([.09,.22,.26,.29,.26,.21,.16,.11,.02]),5,"body",Y,7)

    def ring(self, center, r, band, tile, bone, tilt=0, sides=28):
        a,t = mesh(6,sides)
        p = xyz((r+band*cos(a))*sin(TAU*t), -band*sin(a), (r+band*cos(a))*cos(TAU*t))
        self.grid(center+glb.qrot(glb.qeuler(tilt),p),tile,bone)

    def gem(self, center, radii, bone, tile=10, sides=8):
        # Duplicate perimeter vertices at each facet so a single light catches one face.
        a,t = mesh(sides,4)
        r = np.interp(t,[0,.25,.5,.75,1],[.003,.811,1,.79,.003])
        p = center + xyz(r*sin(a),2*t-1,r*cos(a))*radii
        for i in range(sides):
            v = p[:,i:i+2]
            self.grid(v,tile,bone)
            du = v[:,1]-v[:,0]
            shade = unit(np.cross(du,np.gradient(v.mean(axis=1),axis=0)))
            self.parts[-1].normals = np.repeat(shade,2,axis=0)

    def sprout(self, base, angle, profile, width, tile, bone, seg=(10,8), thick=.031):
        r, side = radial(angle)
        self.blade([base+r*d+Y*h for d,h in profile],width,tile,bone,side,thick,seg=seg)

    def ground_leaves(self, size, count, tile):
        self.oval(Y*.097,[.179,.097,.157],2,"root",seg=(20,12))
        for i in range(count):
            a = 360*(i+.5)/count
            self.sprout(ORIGIN,a,[(.05,.12),(.225,.24),(.34,.072),(size,.049)],
                        .122,tile if i%2 else 3,"root")


class Lotus(Plant):
    name = "prism-lotus"
    face = np.array([0.,.501,.034])
    height = .32
    crystal = np.array([0.,.445,.005])

    def build(self):
        c = self.face
        # A floating lily pad with a cleft, wavy edge and beads of water.
        a,t = mesh(56,14)
        r = .493*sin(pi*t)*(.991+.024*cos(9*a)-.49*exp(-((a-4.23)/.17)**2))
        self.grid(xyz(r*sin(a),.063-.063*cos(pi*t)+.042*r*sin(pi*t)*sin(5*a),r*cos(a)),2,"root")
        for angle in (24,68,145,196,287,331):
            d,_ = radial(angle)
            self.oval(Y*.112+d*.367,[.037,.029,.039],10,"root",seg=(10,6))
        self.joint("stem","aim",Y*.079)
        self.tube(bez([Y*.079,[-.042,.20,-.022],[.106,.26,-.08],c],np.linspace(0,1,11)),
                  np.linspace(.116,.082,11),2,"stem",X,14)
        self.oval(c,[.256,.203,.205],8,"body",seg=(24,14))
        self.oval(c+[0,-.009,.156],[.224,.194,.169],4,"body",seg=(24,14))
        self.expression(np.array([.095,-.014,.312]),.048,"calm")
        for s in (-1,1):
            arm = self.joint(f"fin{s}","body",c+[s*.121,-.085,0])
            self.blade([arm,c+[s*.24,-.22,.01],c+[s*.379,-.199,.095],c+[s*.435,-.07,.159]],
                       .099,0,f"fin{s}",None,.039,seg=(12,10))
            self.blade([c+[s*.03,.135,.207],c+[s*.173,.212,.199],c+[s*.23,.031,.186],
                        c+[s*.24,-.057,.216]],.069,8,"body",None,.024,seg=(10,8))
        self.attach["hand"] = ("fin-1",c+[-.42,-.091,.154])
        cup = self.joint("cup","body",c+Y*.16-Z*.06)
        self.ring(cup,.186,.032,1,"cup")
        # The two whorls open at different rates; leave the front petals lower.
        for i in range(8):
            angle = i*45+22.5
            reach = .47+.057*cos(i*pi)
            high = .175-.078*cos(np.deg2rad(angle))
            self.sprout(cup,angle,[(.04,.048),(.211,-.009),(.364,.058),(reach,high)],
                        .164,8 if i%2 else 0,"cup",(14,10),.045)
        for i in range(6):
            angle = i*60
            high = .324-.15*cos(np.deg2rad(angle))
            self.sprout(cup,angle,[(.032,.011),(.184,.033),(.292,.155),(.325,high)],
                        .131,0,"cup",(12,10),.039)
        jewel = self.joint("prism","body",c+self.crystal)
        self.gem(jewel,[.147,.308,.148],"prism",sides=10)
        self.ring(jewel,.143,.013,1,"prism",-21,24)
        self.gem(jewel+Z*.145,[.041,.081,.023],"prism",6,6)
        self.attach["muzzle"] = ("prism",jewel+Z*.174)
        self.tier("lotus")

        for s in (-1,1):
            self.sprout(cup,s*111,[(.124,.051),(.339,.064),(.541,.24),(.613,.476)],
                        .156,8,"cup",(16,11),.046)
            self.gem(cup+[s*.481,.309,-.155],[.059,.145,.061],"cup")
        self.tier("star2")
        for a in (43,108,166,223,291,341):
            direction,_ = radial(a)
            self.gem(direction*.42+Y*.249,[.087,.225,.083],"root",10,7)
            self.sprout(ORIGIN,a,[(.177,.073),(.336,.101),(.485,.167),(.596,.251)],
                        .092,0,"root",(8,6))
        self.tier("star3")
        halo = c+[0,.412,-.156]
        self.ring(halo,.456,.024,1,"body",78,44)
        for i in range(5):
            a = i*TAU/5
            self.gem(halo+.455*(sin(a)*X+cos(a)*(Y*.978-Z*.208)),[.052,.084,.048],"body",10,6)
        self.tier("star4")
        for s in (-1,1):
            for i in range(3):
                self.sprout(cup,s*(99+28*i),[(.13,.01),(.221,.389),(.276,.623),(.39-.044*i,.719+.052*i)],
                            .109,8 if i==1 else 0,"cup",(12,10),.039)
            self.gem(halo+[s*.202,.381,-.105],[.086,.167,.09],"body",10)
        self.tier("star5")

    def pose(self,key,lift,lean,twist,pull,left,right,cheer,drag,wilt):
        shot = max(left,right)
        pos = self.face+[twist*.002, lift*1.09, lean*.007+shot*.086]
        key("body", T=pos,R=glb.qeuler(-7+lean*.49+10*wilt,twist*.49,-twist*.31))
        start = Y*.079
        key("stem",R=glb.qfromto(self.face-start,pos-start),S=[1,pos[1]/self.face[1],1])
        key("cup",R=glb.qeuler(-drag*.28,25*pull-29*shot+23*cheer,0),
            S=[1-.21*pull+.085*shot,1+.19*pull-.21*shot-.37*wilt,1-.17*pull+.076*shot])
        key("prism",T=self.crystal+[0,.074*pull+.069*cheer-.10*wilt,.156*shot],
            R=glb.qeuler(-15*pull+23*shot,-75*pull,twist*.47),
            S=[1+.25*shot,1+.105*pull-.43*wilt,1+.25*shot])
        for s in (-1,1):
            key(f"fin{s}",R=glb.qeuler(-drag*.44,-s*pull*34,s*(39*cheer+24*shot-14*pull)))


class Pod(Plant):
    name = "thorn-pod"
    face = np.array([0.,.465,0.])
    height = .409

    def spur(self, start, vector, r, bone, tile=11, curve=.046, seg=8):
        # Thick thorn with a bent tip and a broad reddish socket.
        t = np.linspace(0,1,8)
        up = Y if abs(unit(vector)@Y)<.9 else Z
        line = start + t[:,None]*vector - (t*(1-t)*curve*4)[:,None]*up
        self.tube(line,r*(1-t)**1.32+.002,tile,bone,up,seg)

    def build(self):
        c = self.face
        self.ground_leaves(.438,6,12)
        self.oval(c,[.379,.37,.337],14,"body",seg=(32,20),power=.89)
        self.expression(np.array([.132,.012,.33]),.061,"guard")
        # An acorn cupule formed by embossed scales and a wavy rim.
        hat = self.joint("cap","body",c+Y*.203)
        a,t = mesh(40,15)
        r = .401*cos(t*1.568)**.83*(1+.028*cos(12*a)*sin(pi*t))
        h = .297*sin(t*1.568)+.021*cos(6*a)*(1-t)**3
        self.grid(hat+xyz(r*sin(a),h,r*cos(a)),9,"cap")
        self.oval(hat,[.414,.061,.41],9,"cap",seg=(32,8))
        self.ring(hat+Y*.019,.399,.027,11,"cap",sides=36)
        for i in range(8):
            d,_ = radial(i*45+22.5)
            self.spur(hat+d*.305+Y*.134,d*.192+Y*.184,.083,"cap",12,.022,10)
        self.spur(hat+[0,.035,.317],np.array([0,.081,.283]),.115,"cap",11,.031,12)
        self.attach["muzzle"] = ("cap",hat+[0,.116,.602])
        twig = bez([hat+Y*.235,hat+Y*.409,hat+[-.12,.374,-.021],hat+[-.118,.448,-.055]],
                   np.linspace(0,1,10))
        self.tube(twig,np.linspace(.068,.028,10),9,"cap",Z,10)
        self.blade([twig[5],twig[5]+[.059,.143,0],twig[5]+[.177,.174,-.095],twig[5]+[.262,.111,-.115]],
                   .083,3,"cap",None,.036,seg=(10,9))
        # Cuirass: overlapping olive plates, each ending in a stout point.
        for i in range(7):
            d,_ = radial(i*360/7)
            self.oval(c+d*.267-Y*.176,[.179,.142,.105],12,"body",(19,i*360/7,0),(12,8),.86)
            self.spur(c+d*.308-Y*.164,d*.164+Y*.047,.062,"body",11,.02)
        for s in (-1,1):
            bone = f"shield{s}"
            base = self.joint(bone,"body",c+[s*.312,-.056,-.012])
            self.oval(base,[.169,.197,.235],2,bone,seg=(18,12),power=.78)
            self.oval(base+[s*.057,.06,0],[.162,.18,.245],12,bone,seg=(16,10),power=.86)
            self.spur(base+[s*.092,.047,.108],np.array([s*.104,.053,.215]),.095,bone,11,.013,10)
            self.spur(base+[s*.093,.055,-.03],np.array([s*.171,.112,-.067]),.083,bone,11,.027,10)
        self.attach["hand"] = ("shield-1",c+[-.501,.044,.309])
        self.tier("acorn")

        # Forked crown, bramble bracers, back quills, finally a pair of ivory rams.
        for s in (-1,1):
            p = bez([hat+[s*x,y,z] for x,y,z in ((.144,.204,.014),(.391,.313,.09),
                     (.435,.429,.09),(.372,.563,-.091))],np.linspace(0,1,15))
            self.tube(p,np.linspace(.107,.003,15),11,"cap",Z,12)
        self.tier("star2")
        for s in (-1,1):
            b = f"shield{s}"
            for i in range(4):
                self.spur(c+[s*.421,.042,-.135+i*.076],np.array([s*(.212-.021*i),.24, -.299+i*.185]),
                          .076,b,3 if i%2 else 12,.048,9)
        self.tier("star3")
        for i in range(7):
            d,_ = radial(93+i*29)
            self.spur(c+d*.247+Y*.087,d*.38+Y*(.51+.09*cos(pi*i)),.125,"body",12,.104,12)
        self.tier("star4")
        for s in (-1,1):
            line = bez([hat+[s*x,y,z] for x,y,z in ((.188,.202,-.06),(.164,.535,-.317),
                        (.57,.798,-.219),(.29,.781,.095))],np.linspace(0,1,18))
            self.tube(line,np.linspace(.13,.009,18),11,"cap",Z,12)
            for i in (5,9,12):
                self.spur(line[i],np.array([s*.151,.074,-.082]),.081,"cap",12,.021,8)
        self.tier("star5")

    def pose(self,key,lift,lean,twist,pull,left,right,cheer,drag,wilt):
        # Brace into the ground and ram with the front thorn. Shoulders lock forward.
        shot, smash = max(left,right),min(left,right)
        pos = self.face+[twist*.002,lift*.58-.03*shot,lean*.006+.236*shot+.072*smash]
        key("body",T=pos,R=glb.qeuler(lean*.44+9*shot,twist*.63,-twist*.39),
            S=[1+.075*pull,1-.127*pull+.044*cheer,1+.033*pull])
        key("cap",R=glb.qeuler(-drag*.30+6*shot+6*wilt,0,twist*.15),
            T=[0,.203+.033*cheer+.012*pull,.045*shot])
        for s in (-1,1):
            force = left if s<0 else right
            key(f"shield{s}",R=glb.qeuler(-7*shot,-s*(19*force-15*pull),s*(28*cheer+16*pull)),
                T=[s*(.312+.053*pull-.03*force),-.056+.092*cheer+.055*force,-.012+.218*force])


class Bell(Plant):
    name = "mist-bell"
    face = np.array([.069,.754,.106])
    height = .216
    root = np.array([-.047,.091,-.088])
    tip = Y*.194

    def arch(self,end):
        # Leave air between the flower skirt and stalk. The hooked end follows the bell.
        top = end + [-.174,.247,-.18]
        t = np.linspace(0,1,13)
        stem = bez([self.root,[-.234,.369,-.381],top+[-.226,-.018,-.174],top],t)
        hook = bez([top,top+[.133,.018,.092],end+Y*.171,end],t)
        return np.vstack([stem,hook[1:]])

    def chime(self, c, scale, bone, main=False):
        # Reverse the lower skin into a recessed open bell instead of capping a sphere.
        sides = 36 if main else 18
        a,t = mesh(sides,18 if main else 10)

        r = (.234+.099*exp(-t*10))*np.maximum(.001,1-clip((t-.589)/.412,0,1)**2)**.52
        r *= 1+.071*cos(a*6)*exp(-t*6)
        h = (t-.5)*.445-.046*cos(a*6)*(1-t)**6
        self.grid(c+scale*xyz(r*sin(a),h,r*cos(a)),13,bone)
        a,t = mesh(sides,5)
        r = (.001+.332*t)*(1+.071*cos(a*6)*t**4)
        h = -.062-.1605*t**1.66-.046*cos(a*6)*t**6
        self.grid(c+scale*xyz(r*sin(a),h,r*cos(a)),15,bone)
        self.oval(c-Y*.24*scale,scale*np.array([.072,.112,.072]),1,bone,seg=(12,7))
        self.oval(c+Y*.204*scale,scale*np.array([.115,.073,.12]),3,bone,seg=(14,7))
        if main:
            for a in (0,72,144,216,288):
                self.sprout(c,a,[(0,.254),(.078,.244),(.157,.24),(.224,.106)],
                            .087,3,bone,(8,7),.028)
            for i in range(6):
                d,_ = radial(60*i)
                self.oval(c+d*.285-Y*.192,[.026,.036,.026],1,bone,seg=(8,5))

    def pendant(self,origin,center,scale,bone="aim"):
        end = center+Y*.205*scale
        self.tube(bez([origin,origin+Y*.227,end+Y*.199,end],np.linspace(0,1,12)),
                  np.linspace(.035,.02,12),2,bone,X,7)
        self.chime(center,scale,bone)

    def build(self):
        c = self.face
        self.ground_leaves(.462,6,2)
        path = self.arch(c+self.tip)
        self.tube(path,np.linspace(.068,.037,len(path)),2,"aim",Z,12)
        stem = self.parts[-1]
        # One continuous surface, with one animated joint per cross-section.
        self.ids = [f"arc{i}" for i in range(len(path))]
        for i,(j,p) in enumerate(zip(self.ids,path)):
            self.joint(j,"aim",p)
            stem.joints[13*i:13*(i+1)] = len(self.joints)-1
        self.tangents = np.gradient(path,axis=0)
        self.chime(c,1,"body",True)
        self.expression(np.array([.103,.002,.218]),.043,"soft")
        self.attach["muzzle"] = ("body",c-Y*.337+Z*.055)
        # Side flowers keep their own stationary stalk as the lead flower swings.
        self.tube(path[:9]+np.linspace(0,-.014,9)[:,None]*Z,.042,2,"aim",Z,9)
        self.pendant(path[4],np.array([-.387,.688,-.225]),.47)
        self.pendant(path[3],np.array([-.419,.477,-.152]),.358)
        for s in (-1,1):
            j = f"arm{s}"
            b = self.joint(j,"aim",self.root+Y*.112)
            self.blade([b,b+[s*.13,.211,.291],b+[s*.365,.044,.254],b+[s*.476,.233,.255]],
                       .104,3,j,None,.033,seg=(14,10))
            self.blade([self.root,[s*.207,.246,-.343],[s*.307,.408,-.473],[s*.308,.802,-.361]],
                       .151,2,"root",X,.036,seg=(14,12))
        self.attach["hand"] = ("arm1",self.root+[.457,.323,.246])
        self.tier("bell")

        # Pair a taller sprig with the existing two bells, then unfold a second fan.
        self.pendant(path[6],np.array([-.394,.938,-.295]),.566)
        self.tier("star2")
        for s in (-1,1):
            for i in range(2):
                self.sprout(self.root,s*(93+42*i),[(.02,.04),(.271,.199),(.449,.225),(.566,.604-.18*i)],
                            .172,3 if i else 2,"root",(12,10),.044)
        self.tier("star3")
        self.pendant(path[5],np.array([.418,.889,-.278]),.618)
        self.tier("star4")
        self.pendant(path[8],np.array([.143,1.239,-.302]),.63)
        for s in (-1,1):
            self.blade([path[7],path[7]+[s*.19,.17,-.146],[-.019+s*.281,1.239,-.394],
                        [s*.394,1.366,-.273]],.083,15,"aim",X,.027,seg=(10,8))
        self.tier("star5")

    def pose(self,key,lift,lean,twist,pull,left,right,cheer,drag,wilt):
        shot = max(left,right)
        pos = self.face+[.0038*twist,lift*1.18,lean*.006+.116*shot]
        # The bell sweeps its opening from down to forward, pointing the mint stamen.
        rot = glb.qeuler(-10+27*pull-47*shot-16*cheer+19*wilt,twist*.59,-twist*.69+drag*.16)
        key("body",T=pos,R=rot)
        path = self.arch(pos+glb.qrot(rot,self.tip))
        for j,p,old,new in zip(self.ids,path,self.tangents,np.gradient(path,axis=0)):
            key(j,T=p,R=glb.qfromto(old,new))
        for s in (-1,1):
            key(f"arm{s}",R=glb.qeuler(-drag*.24,-s*(19*pull+9*shot),s*(28*shot+36*cheer-13*pull)))


def clip_for(model, name, length):
    tracks = {}

    def key(joint, **channels):
        tr = tracks.setdefault(joint,{})
        for channel,value in channels.items():
            tr.setdefault(channel,[]).append(value)

    for f in range(length+1):
        pose = sample(name,f)
        delayed = f-2
        if name == "ultimate" and 24<=f<26:
            delayed += 30
        elif name in ("idle","victory"):
            delayed %= length
        drag = pose[1]-sample(name,max(0,delayed))[1]
        if name not in ("idle","victory"):
            drag *= min(1,(length-f)/2)
        blink = 1.
        for at in {"idle":[41],"attack":[8],"hit":[1],"cast":[11],
                   "victory":[7,37],"ultimate":[7,46]}.get(name,[]):
            blink -= .93*exp(-((f-at)/.82)**2)
        wilt = 0
        if name == "deploy":
            key("root",S=[np.interp(f,[0,5,10,14,19,24],[.033,.246,1.05,.95,1.02,1])]*3)
            blink = np.interp(f,[0,8,13],[.07,.07,1])
        if name == "death":
            key("root",S=[np.interp(f,[0,28,36],[1,1,.031])]*3)
            blink = np.interp(f,[0,4],[1,.069])
            wilt = np.interp(f,[0,6,14,19,27],[0,.28,.92,.73,1])
        for side in (-1,1):
            key(f"eye{side}",S=[1,blink,1])
        model.pose(key,*pose,drag,wilt)
    return glb.Clip(length/glb.FPS,loop=name in ("idle","victory"),hits=HITS.get(name,[]),
                    section=(24,54) if name=="ultimate" else None,tracks=tracks)


def main():
    with TemporaryDirectory(prefix="glasshouse-") as folder:
        material = paint(folder)
        for species in (Lotus,Pod,Bell):
            model = species()
            clips = {k:clip_for(model,k,n) for k,n in LENGTHS.items()}
            out = ART/"out"/"plants"/(model.name+".glb")
            glb.write(str(out),model.joints,model.tiers,[material],clips,model.attach)


if __name__ == "__main__":
    main()
