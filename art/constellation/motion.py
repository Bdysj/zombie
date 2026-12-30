"""All eight 30fps tracks are authored here; none read or retarget a previous actor."""
import numpy as np
from numpy import array as V, sin, cos, pi
from solids import glb, X,Y,Z,TAU

HITS = {"attack":[12], "cast":[15], "ultimate":[30,40,50]}
FRAMES = {"idle":60,"attack":29,"hit":9,"cast":35,"death":38,"victory":60,"ultimate":78}


def pulse(f, start, peak, end):
    t = (f-start)/(peak-start) if f<peak else (end-f)/(end-peak)
    return .5-.5*cos(pi*max(0,min(1,t)))


class Beat:
    def __init__(self,name,f,n):
        self.name,self.f = name,f
        self.phase = TAU*f/n
        self.loop = TAU*(f-24)/30 if name=="ultimate" and 24<=f<=54 else 0
        self.sway = sin(self.phase)
        self.breath = .5-.5*cos(self.phase)
        self.attack,self.spell,self.prime,self.death,self.joy,self.hit,self.arc,self.skip = [0.]*8
        if name=="attack":
            self.prime = pulse(f,0,9,12)
            self.attack = pulse(f,9,12,21)-.19*pulse(f,18,23,29)
        elif name=="cast":
            self.prime = pulse(f,0,11,16)
            self.spell = pulse(f,10,15,27)-.14*pulse(f,23,28,35)
            self.arc = pulse(f,3,15,32)
        elif name=="hit":
            self.hit = pulse(f,0,1,6)-.22*pulse(f,5,7,9)
        elif name=="ultimate":
            self.arc = 1 if 24<=f<=54 else pulse(f,2,24,47) if f<24 else pulse(f,37,54,76)
            self.prime = pulse(f,4,15,23)+sum(pulse(f,a-6,a-3,a) for a in HITS[name])
            self.spell = sum(pulse(f,a-3,a,a+4) for a in HITS[name])
            self.sway = sin(self.loop) if self.arc==1 else sin(pi*f/12) if f<24 else sin(pi*(f-54)/12)
            self.breath = sin(self.loop)**2 if self.arc==1 else sin(pi*f/6)**2
        elif name=="death":
            self.hit = pulse(f,0,4,12)
            self.death = pulse(f,3,29,85) if f<29 else 1
        elif name=="deploy":
            self.skip = 1-pulse(f,-21,0,18)+.14*pulse(f,13,18,24)
        elif name=="victory":
            self.joy = sin(self.phase)**2
            self.arc = .6*self.joy
        if name=="ultimate" and f==54:
            self.sway = self.breath = self.loop = 0
        self.blink = pulse(f,36,39,42) if name=="idle" else max(0,self.hit,self.death)
        self.kick = self.attack + self.spell


def botanical(m,b,set_pose):
    w,p,h,d,j,s = b.sway,b.prime,b.hit,b.death,b.joy,b.spell
    a,u,k=b.attack,b.arc,b.kick
    height=.024*w-.057*p+.053*s-.054*h+.074*j
    scale=1-.059*p+.041*k-.5*d
    if b.name=="deploy":
        scale *= .18+.82*b.skip
        height -= .188*(1-b.skip)
    nod=4*w-19*p+12*a+16*s-21*h-12*j+36*d
    yaw=6*w+28*j*w-11*h
    for side in (-1,1):
        set_pose("pip"+str(side),scale=(1,1-.92*b.blink,1))
    def posture(key, amplification=1,roll=0):
        set_pose(key,rot=(nod*amplification,yaw,roll+13*d),
                 delta=(.022*w,height-.118*d,.071*k-.04*p-.068*h),
                 scale=(scale**.5,scale,scale**.5))
    if m.name=="chrono-bloom":
        posture("dial",.79,4*w)
        set_pose("escapement",rot=(0,0,7*w+39*p-55*k+45*b.breath+36*u),scale=1+.138*s-.132*p)
        set_pose("minutes",rot=(0,0,39-69*b.breath+120*s-80*p-99*j))
        set_pose("hours",rot=(0,0,-48-12*b.breath-52*s+11*p))
        set_pose("pendulum",rot=(9*w-26*p+17*a,0,26*w+35*s+12*p))
    elif m.name=="snare-vine":
        posture("bulb",.6,-12*b.attack)
        for side in (-1,1):
            lead = k if side==1 else s-.2*a
            key = "whip"+str(side)
            set_pose(key,rot=(8*w-19*p+63*lead-26*u-12*j,side*24*s,side*(-7*w-19*p+23*lead)))
            set_pose("trap"+str(side),rot=(-13*w+28*p-38*lead,-side*(22+24*s),side*14*s))
            for lip in (-1,1):
                set_pose(key+"_lip"+str(lip),rot=(0,0,lip*(7*w-28*p+25*lead-19*j)))
    elif m.name=="hive-tree":
        posture("oak",.46,8*w+8*p)
        set_pose("skep",rot=(nod*.74+12*a,11*w-20*p+28*k,6*w),delta=(0,.06*u+.042*s,0),scale=(1+.069*p,1-.163*p+.122*s,1))
        for side in (-1,1):
            set_pose("bough"+str(side),rot=(4*w+17*a-18*p,side*14*u,side*(8*w+35*s+13*j)))
            set_pose("bee"+str(side),rot=(16*p-25*k,side*16*w,19*w),
                     delta=(side*(.039*w-.112*k),.061*b.breath+.072*u+.092*j,.23*k-.04*p))
    elif m.name=="mirror-orchid":
        posture("bud",.65,9*w+15*p-12*k)
        for side in (-1,1):
            set_pose("glass"+str(side),rot=(-34*k+13*p+16*w,-side*(39*a+26*s+15*u),
                                          side*(12*w+31*k+35*u+27*j-19*p)))
            for i in range(2):
                set_pose(f"parasol{side}_{i}",rot=(13*w+26*p-25*s,side*(11*w+34*p-19*k),
                                                side*(7*w-11*p+7*k)*(i*2-1)))
    else:
        posture("stalk",.59,-7*w)
        set_pose("nebula",rot=(6*w+24*p-24*k,23*w+45*u+63*s,6*w-6*p),
                 delta=(0,.041*w-.044*p+.11*s+.09*j,0),scale=(1+.09*s,1-.23*p+.17*k,1+.05*s))
        set_pose("horizon",rot=(14*w,44*b.breath,97*w+93*p-163*k),
                 delta=(0,.026*w+.124*u+.109*j+.042*p,.094*k-.037*p),scale=1+.182*b.breath+.36*p+.284*u-.31*a)
        set_pose("quasar",rot=(0,56*w,45*s-23*p),scale=1+.24*u)
        for side in (-1,1):
            set_pose("cup"+str(side),rot=(-19*k+13*p,-side*21*a,side*(14*w+21*u+23*j)))


def undead(m,b,set_pose):
    w,p,h,d,j,s=b.sway,b.prime,b.hit,b.death,b.joy,b.spell
    k,a,u=b.kick,b.attack,b.arc
    root=m.joints[2].name
    walking=b.name=="move"
    step=sin(b.phase) if walking else 0
    march=sin(2*b.phase) if walking else 0
    lift=.013*w+.035*abs(step)+.072*j-.03*p+.037*s-.096*d
    lean=3*w+8*abs(step)+36*d-15*h+11*k-7*p-9*j
    turn=-7*w+17*a-17*p-13*h+19*step
    roll=3*w-19*d+19*j*w
    profile={
        # Step, shoulder recoil, head counterturn, spine bend, swing amplitude.
        "smock":   (.122,1.0, .42,.9, .72),
        "tails":   (.142,.83, .81,.68,1.19),
        "gown":    (.083,.45, .68,.5, .39),
        "coveralls":(.102,1.1,.31,1.1,.89),
        "frock":   (.155,.57, .45,.7, 1.24),
    }[root]
    stride,recoil,counter,bend,swing=profile
    set_pose(root,delta=(.022*w,lift,.063*k*recoil-.049*p-.084*h+.034*march),rot=(lean*bend,turn,roll))
    set_pose("mask",rot=(-lean*.53-9*s+11*b.breath,-turn*counter,4*w-19*h+13*d))
    for side in (-1,1):
        set_pose("socket"+str(side),scale=(1,1-.89*b.blink,1))
        advance=side*step*stride
        hop=max(0,side*cos(b.phase))**2*stride*.52 if walking else 0
        set_pose("boot"+str(side),rot=(hop*119,0,0),delta=(0,hop,advance))
        shin=m.pos["shin"+str(side)]
        length=m.pos[root][1]-shin[1]
        ang=np.degrees(np.arctan2(-advance-.076*h+.038*k,length))
        set_pose("shin"+str(side),rot=(ang-hop*118,0,0),scale=(1,max(.74,1+(lift-hop)/length*.61),1))
        motion=side*step*11*swing
        if root=="smock":
            arm=(motion+3*w+21*p-26*k-18*j if side==1 else motion+4*w+13*p-39*s-61*j-.8*turn)
            set_pose("sleeve"+str(side),rot=(arm,-side*(14*p-18*k),side*13*u))
            set_pose("grip"+str(side),rot=(-arm*.72,side*(12*p+14*j),side*11*s))
        elif root=="tails":
            rake=31*k-22*p if side==1 else 46*s-18*p
            set_pose("sleeve"+str(side),rot=(motion-rake-45*j,-side*16*k,side*(23*u+13*j)))
            set_pose("grip"+str(side),rot=(rake*.77,side*9*s,side*13*u))
        elif root=="gown":
            raise_arm=(9*s+23*a-9*p+19*j) if side==1 else 28*s+25*j
            set_pose("sleeve"+str(side),rot=(motion-raise_arm,side*(13*s+17*a-11*p),side*(4*w+14*u)))
            set_pose("grip"+str(side),rot=(raise_arm*.77,side*10*s,-side*(11*u+23*j)))
        elif root=="coveralls":
            arm=motion-(58*p+13*k+32*j if side==1 else 4*p+23*s+16*j)
            set_pose("sleeve"+str(side),rot=(arm,side*(13*p-8*k),side*(18*j+14*u)))
            set_pose("grip"+str(side),rot=(-arm*.3,-side*turn*.6,side*14*s))
        else:
            arm=motion-4*w+(54*k-41*p-31*u-42*j if side==-1 else 4*k-11*p-13*j)
            set_pose("sleeve"+str(side),rot=(arm,side*(8*w-17*p+11*k),-side*(14*u+18*j)))
            set_pose("grip"+str(side),rot=(-arm*.6,side*7*w,side*3*s))
    if root=="smock":
        set_pose("barrel",rot=(11*p-8*a-16*s,3*w,23*k),delta=(0,0,.061*a-.031*p-.047*s))
        set_pose("loupe",rot=(7*w,15*p,19*a+20*j),delta=(0,-.104*p-.078*u,0))
    elif root=="tails":
        set_pose("hat",rot=(17*p-19*s-13*j,17*w+36*u,6*w),delta=(0,.048*j+.081*s,0))
        set_pose("portal",rot=(23*s,39*w-47*p+54*k,61*s-21*p),scale=1+.24*s+.18*u-.15*p)
        set_pose("cards",rot=(37*k-12*p,41*s-31*p,29*w-41*k),delta=(0,.061*k,.039*s))
    elif root=="gown":
        set_pose("yoke",rot=(11*w-9*p,32*k+17*u,9*w+17*k-11*p))
        set_pose("doll",rot=(-19*w+23*p-12*k,26*w+54*k,-21*w-29*k),scale=1+.11*u)
    elif root=="coveralls":
        set_pose("charge",rot=(32*k-26*p,16*w,19*s),delta=(0,.056*a,.081*a))
        set_pose("detonator",rot=(-11*p+12*s,0,8*w))
        set_pose("plunger",delta=(0,-.093*s-.041*a+.035*p,0))
    else:
        set_pose("bell",rot=(-9*w+23*k-22*p,19*s-9*p,13*w),scale=(1+.135*s,1+.11*k,1+.11*k))
        set_pose("plume",rot=(22*w-22*k+12*p,7*w,24*march+17*j))
        set_pose("baton",rot=(51*k-34*p+13*w,-15*k,32*w-51*k+12*p))


def clips(m, plant):
    lengths = {**FRAMES,**({"deploy":24} if plant else {"move":30})}
    rest={j.name:t for j,t in zip(m.joints,glb.rest_local(m.joints)[0])}
    result={}
    for name,n in lengths.items():
        tracks = {}
        def place(key,rot=None,delta=None,scale=None):
            data=tracks.setdefault(key,{})
            if rot is not None:
                data.setdefault("R",[]).append(glb.qeuler(*rot))
            if delta is not None:
                data.setdefault("T",[]).append(rest[key]+delta)
            if scale is not None:
                data.setdefault("S",[]).append(np.broadcast_to(scale,(3,)))
        for frame in range(n+1):
            beat=Beat(name,frame,n)
            (botanical if plant else undead)(m,beat,place)
        for track in tracks.values():
            for key,values in track.items():
                assert len(values)==n+1, (name,key,len(values),n)
                track[key]=np.asarray(values)
        result[name]=glb.Clip(n/30, loop=name in ("idle","victory","move"),
                              tracks=tracks,hits=HITS.get(name,[]),
                              section=(24,54) if name=="ultimate" else None)
    return result
