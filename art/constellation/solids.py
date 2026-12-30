"""Procedural solids and authored bones. No character files or existing rigs are inputs."""
from pathlib import Path
import sys
import numpy as np
from numpy import array as V, sin, cos, pi

ART = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ART / "plants"))
from storm_pair import Model as Surfaces
from lantern_berry import X,Y,Z,TAU,bez,glb,mesh,unit,xyz


class Actor(Surfaces):
    """Only use the generic oval, tube, blade, grid and tier tessellators from Surfaces."""
    def __init__(self, name):
        self.name = name
        self.joints, self.parts, self.tiers = [], [], []
        self.pos, self.attach = {}, {}
        self.bone("root",None,Y*0)
        self.bone("aim","root",Y*0)
        self.attach["ground"] = ("root",Y*0)


    def bone(self, name, parent, point):
        assert name not in self.pos and (not parent or parent in self.pos)
        self.pos[name] = V(point,float)
        return self.joint(name,parent,self.pos[name])

    def sockets(self, face, head, origin, tip, hand=None, palm=None):
        self.attach.update(center=(face,self.pos[face]),head=(face,V(head)),
                           muzzle=(origin,V(tip)),hand=(hand or origin,V(palm if palm is not None else tip)))

    def ball(self, c, r, tile, bone, rot=(0,0,0), seg=(12,7), power=1):
        self.oval(V(c),r,tile,bone,rot,seg,power)

    def path(self, pts, widths, tile, bone, axis=X, n=7, steps=9):
        p = V(pts, float)
        if len(pts)==4:
            p = bez(p,np.linspace(0,1,steps))
        if np.ndim(widths) and len(widths)!=len(p):
            widths = np.interp(np.linspace(0,1,len(p)),np.linspace(0,1,len(widths)),widths)
        if np.min(np.linalg.norm(np.cross(axis,unit(np.gradient(p,axis=0))),axis=1))<.05:
            axis = unit(V([.419,.567,.955]))
        self.tube(p,widths,tile,bone,axis,n)

    def ring(self, c, radius, thick, tile, bone, rot=(0,0,0), n=26, sides=6):
        # Torus lying in the XY plane. Ellipses are supported.
        a = np.linspace(0,TAU,n+1)
        rx,ry = np.broadcast_to(radius,(2,))
        track = xyz(rx*sin(a),ry*cos(a),0)
        q = glb.qeuler(*rot)
        self.tube(glb.qrot(q,track)+c,thick,tile,bone,glb.qrot(q,Z),sides)

    def lathe(self, c, profile, tile, bone, rot=(0,0,0), n=24, lobes=0):
        # Radius/Y along a path; profile can turn inward to make hollow bells.
        profile = V(profile)
        a,t = mesh(n,len(profile)-1)
        radius = profile[:,0,None]*(1+(.065*cos(lobes*a) if lobes else 0))
        v = xyz(radius*sin(a),profile[:,1,None],radius*cos(a))
        self.grid(c+glb.qrot(glb.qeuler(*rot),v),tile,bone)

    def petal(self, pts, width, tile, bone, side=None, thick=.029, ruffle=0, seg=(10,7)):
        self.blade(V(pts),width,tile,bone,side,thick,ruffle,seg)

    def gem(self, center, size, tile, bone, rot=(0,0,0)):
        self.ball(center,size,tile,bone,rot,(8,4),power=1.74)

    def sprig(self, p, d, size, tile, bone, side=None, thick=.03):
        p,d = V(p),V(d)
        self.petal([p,p+.32*d+.061*Y,p+.73*d+.045*Z,p+d],size,tile,bone,side,thick,seg=(8,6))

    def rosette(self, n, width, height, tile=1, bone="root"):
        self.ball(Y*.102,[.19,.103,.17],tile,bone,seg=(16,8))
        for i in range(n):
            a = TAU*(i+.5)/n
            r = sin(a)*X+cos(a)*Z
            self.petal([Y*.095,Y*height+r*.12,Y*.08+r*width*.77,
                        Y*.045+r*width],.65*width*sin(pi/n),tile if i%2 else 3,bone,
                       -cos(a)*X+sin(a)*Z,.035,seg=(8,7))

    def seeds(self, c, bone, gap=.086, size=1, angle=0, lashes=False):
        for s in (-1,1):
            key = "pip"+str(s)
            p = self.bone(key,bone,V(c)+X*gap*s)
            self.ball(p,V([.045,.061,.034])*size,14,key,(0,s*14,s*angle))
            self.ball(p+V([-.009,.025,.029])*size,.013*size,15,key,seg=(8,5))
            self.ball(p+V([.01,-.02,.029])*size,.006*size,12,key,seg=(6,4))
            if lashes:
                self.path([p+V([s*.021,.026,0]),p+V([s*.071,.064,.003])],[.021,.001],14,key,Z)
            self.ball(p+V([s*.036,-.069,-.019])*size,[.032,.012,.014],6,bone,(10,s*24,0),(8,4))

    def anchor(self, key, low, high):
        """Pin the bottom of a stalk/skirt; blend the rest up to the moving bone."""
        i=next(i for i,j in enumerate(self.joints) if j.name==key)
        for mesh in self.parts:
            if mesh.joints.shape[1]!=1 or not np.all(mesh.joints==i):
                continue
            blend=np.clip((mesh.verts[:,1]-low)/(high-low),0,1)
            if blend.min()>=1:
                continue
            mesh.joints=np.stack([np.full(len(blend),i),np.ones(len(blend),dtype=int)],1)
            mesh.weights=np.stack([blend,1-blend],1)
            if np.any(blend==0):
                mesh.joints[blend==0,0]=0
            if np.any(blend==1):
                mesh.joints[blend==1,1]=0

    def star(self, n):
        if any(p.joints.shape[1]==2 for p in self.parts):
            for mesh in self.parts:
                if mesh.joints.shape[1]==1:
                    mesh.joints=np.pad(mesh.joints,((0,0),(0,1)))
                    mesh.weights=np.pad(mesh.weights,((0,0),(0,1)))

        self.tier("base" if n==1 else f"star{n}")

    def validate(self):
        assert not self.parts and len(self.tiers)==5 and len(self.joints)<=64
        assert set(self.attach)=={"muzzle","head","center","ground","hand"}
        return np.cumsum([len(p.tris) for p in self.tiers]).tolist()
