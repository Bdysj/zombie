"""Five independent botanical designs. +Z forward, Y up; units are metres."""
import numpy as np
from numpy import array as V, sin, cos, pi
from solids import X,Y,Z,TAU,mesh,xyz


def chrono(m):
    # Open watch with a living sunburst bezel and a swinging seed pendulum.
    m.rosette(7,.441,.301)
    c = m.bone("dial","aim",[0,.728,-.015])
    m.path([[0,.11,0],[-.21,.22,-.14],[.22,.35,-.2],c],[.12,.064,.096],0,"aim",n=13,steps=14)
    m.ball(c-Z*.052,[.293,.296,.185],0,"dial",seg=(26,12))
    m.ball(c+.074*Z,[.262,.262,.095],1,"dial",seg=(28,14))
    m.ring(c+Z*.098,.27,.038,9,"dial",n=32)
    m.ring(c+Z*.147,.216,.012,8,"dial",n=28)
    m.bone("escapement","dial",c)
    for i in range(12):
        a = i*TAU/12
        r = sin(a)*X+cos(a)*Y
        m.ball(c+.231*r+.146*Z,[.014,.033 if i%3==0 else .019,.012],9 if i%3 else 12,
               "dial",(0,0,-i*30),(6,4),.57)
        m.petal([c+.187*r-.077*Z,c+.316*r-.12*Z,c+.473*r-.02*Z,
                 c+(.451 if i%2 else .501)*r+.047*Z],.112,4 if i%2 else 5,
                "escapement",None,.039,.012,(10,8))
    m.seeds(c+[0,-.042,.157],"dial",.083,1.08,4)
    h = c+[0,.054,.185]
    for n,l,t in [("minutes",.148,9),("hours",.118,6)]:
        m.bone(n,"dial",h)
        m.ball(h+.5*l*Y,[.023,.65*l,.016],t,n,seg=(8,6),power=1.72)
    m.ball(h+.016*Z,.034,13,"dial")
    p = m.bone("pendulum","dial",c+[0,-.245,.064])
    m.path([p,p-.186*Y],.012,8,"pendulum")
    m.ring(p-.18*Y,.066,.014,9,"pendulum",n=16)
    m.gem(p-.18*Y,[.048,.05,.033],12,"pendulum")
    m.sockets("dial",c+.443*Y,"dial",h+.075*Z,"pendulum",p-.18*Y)
    m.star(1)
    for s in (-1,1):
        m.sprig([0,.136,0],[s*.393,.236,.067],.114,1,"root")
    m.star(2)
    for s in (-1,1):
        m.petal([c-.23*Y,c+V([s*.28,-.393,-.075]),c+V([s*.439,-.041,-.161]),
                 c+V([s*.546,-.046,-.082])],.072,6,"dial",None,.036)
    m.star(3)
    m.ring(c-.212*Z,.526,.018,9,"escapement",n=36)
    for i in range(8):
        a=i*TAU/8
        m.gem(c-.211*Z+.539*(sin(a)*X+cos(a)*Y),[.035,.059,.032],12,"escapement",(0,0,-45*i))
    m.star(4)
    for s in (-1,1):
        m.petal([c+.31*Y,c+V([s*.101,.598,0]),c+V([s*.361,.607,0]),
                 c+V([s*.419,.51,.048])],.072,9,"dial")
        m.gem(c+[s*.219,.579,.024],[.048,.096,.046],12,"dial",(0,0,-s*23))
    m.star(5)


def snare(m):
    # Buried thorn bulb. Each arm ends in two separately hinged trap jaws.
    m.rosette(9,.455,.214)
    c = m.bone("bulb","aim",[0,.395,0])
    m.ball(c,[.274,.261,.241],0,"bulb",seg=(24,12),power=.81)
    m.ball(c+[0,.02,.052],[.24,.197,.214],2,"bulb",seg=(21,10))
    m.seeds(c+[0,.01,.252],"bulb",.091,1.12,-24)
    for i in range(5):
        a=(i-2)*.76
        m.sprig(c+[0,.13,-.081],[.276*sin(a),.246*cos(a)+.115,-.171],.105,4 if i%2 else 5,"bulb")
    for s in (-1,1):
        k = "whip"+str(s)
        p = m.bone(k,"bulb",c+[s*.133,-.059,-.065])
        h = m.bone("trap"+str(s),k,[s*.366,.734+.043*s,.05])
        m.path([p,[s*.594,.163,-.17],[s*.506,.648,-.235],h],[.099,.046,.051,.079],1,k,n=12,steps=13)
        for y in (.31,.49):
            m.sprig([s*.425,y,-.114],[s*.122,.117,-.036],.044,2,k,X,.028)
        m.ball(h,.097,0,"trap"+str(s))
        for side in (-1,1):
            jaw = k+"_lip"+str(side)
            p = m.bone(jaw,"trap"+str(s),h)
            m.ball(p+[side*.063,.104,.042],[.072,.16,.13],4,jaw,(-7,0,-side*26),(15,8))
            m.ball(p+[side*.032,.124,.06],[.035,.142,.111],5,jaw,(-7,0,-side*26),(12,7))
            for j in range(4):
                a = p+V([side*(.023+.026*j),.07+.041*j,.145-.016*j])
                m.path([a,a+[-side*.092,.047,.006]],[.032,.001],8,jaw,Z,7)
        m.gem(h+.115*Z,[.042,.051,.034],12,"trap"+str(s))
    m.sockets("bulb",[0,.964,0],"trap1",[.356,.88,.214],"trap-1",[-.355,.78,.214])
    m.star(1)
    for s in (-1,1):
        m.petal([c,c+V([s*.295,-.135,.23]),[s*.488,.128,.303],[s*.549,.24,.405]],.102,4,"bulb",X,.04)
    m.star(2)
    for s in (-1,1):
        m.sprig(c+[s*.086,.05,-.16],[s*.131,.452,-.217],.106,2,"bulb")
        m.ring(m.pos["trap"+str(s)],.124,.018,9,"trap"+str(s),(85,0,0),16)
    m.star(3)
    for s in (-1,1):
        m.path([c-.14*Z,[s*.37,.723,-.4],[s*.095,1.04,-.39],[s*.289,1.14,-.29]],
               [.063,.043,.006],1,"bulb",Z,n=9)
        m.gem([s*.277,1.116,-.29],[.072,.119,.063],5,"bulb",(0,0,-s*21))
    m.star(4)
    for s in (-1,1):
        for j in (-1,1):
            p=m.pos["trap"+str(s)]
            m.sprig(p,[j*.222,.411,-.077],.089,6,"trap"+str(s))
    m.star(5)


def hive(m):
    # Hollow oak, a spiralling amber skep for a canopy, a sentry bee over each bough.
    m.rosette(5,.457,.285)
    c = m.bone("oak","aim",[0,.448,0])
    m.lathe(c,[(.002,-.397),(.33,-.394),(.251,-.252),(.204,-.128),(.19,.06),
               (.224,.215),(.318,.326),(.001,.334)],0,"oak",n=30,lobes=5)
    for j in (-1,1):
        m.path([c+[j*.128,.063,0],c+[j*.19,-.17,0],[j*.24,.045,.207],[j*.37,.028,.265]],
               [.116,.084,.014],1,"oak",n=10)
    m.ball(c+[0,-.016,.084],[.219,.191,.154],1,"oak",seg=(20,10))
    m.seeds(c+[0,-.006,.226],"oak",.091,1.03,-7)
    h=m.bone("skep","oak",[0,.841,-.056])
    for i in range(5):
        m.ball(h+[0,.089*i,-.006*i],[.373-.012*i*i,.119,.34-.012*i*i],
               8 if i%2==0 else 9,"skep",seg=(22,8),power=.82)
    m.ball(h+[0,.088,.307],[.127,.142,.055],9,"skep",seg=(13,8))
    m.ball(h+[0,.089,.319],[.099,.113,.061],11,"skep",seg=(13,8))
    m.ring(h+[0,.09,.363],.082,.015,13,"skep",n=6)
    for s in (-1,1):
        k="bough"+str(s)
        base=m.bone(k,"oak",c+[s*.121,0,-.01])
        end=V([s*.42,.597,.055])
        m.path([base,[s*.383,.362,-.08],end-.193*Y,end],[.116,.079,.045],1,k,n=10)
        m.sprig(end-.073*Y,[s*.128,.122,-.169],.113,5,k,X)
        m.sprig(end-.042*Y,[-s*.056,.037,.197],.069,4,k,X)
        bee="bee"+str(s)
        p=m.bone(bee,k,end+[0,.082,.101])
        m.ball(p,[.076,.073,.104],9,bee)
        m.ball(p-.02*Z,[.08,.077,.032],11,bee)
        for j in (-1,1):
            m.ball(p+[j*.035,.016,.085],.012,14,bee,seg=(6,4))
            m.ball(p+[j*.041,.076,-.028],[.049,.069,.022],15,bee,(21,j*16,-j*38),(8,5))
    m.anchor("oak",.095,.32)
    m.sockets("oak",[0,1.31,0],"skep",h+[0,.09,.381],"bee1",m.pos["bee1"])
    m.star(1)
    for s in (-1,1):
        m.sprig(h+[0,.33,0],[.244*s,.135,.051],.115,5,"skep")
    m.star(2)
    for s in (-1,1):
        for j in (0,1):
            m.ring(h+[s*(.365+.057*j),.158*j,-.074],.097,.028,9,"skep",n=6)
    m.star(3)
    for s in (-1,1):
        m.sprig(h+[s*.14,.184,-.11],[s*.368,.224,-.087],.133,4,"skep")
        m.gem(h+[s*.37,-.145,.161],[.065,.11,.067],13,"skep")
    m.star(4)
    for i in range(7):
        a=i*TAU/7
        m.gem(h+[.117*sin(a),.484,.117*cos(a)],[.07,.141,.061],9,"skep",(0,0,-19*sin(a)))
    m.gem(h+.615*Y,[.074,.105,.077],13,"skep")
    m.star(5)


def orchid(m):
    # A dancing orchid with articulated handheld mirrors and a fan of reflector petals.
    m.rosette(5,.39,.39)
    c=m.bone("bud","aim",[0,.714,.072])
    m.path([[0,.144,0],[-.19,.285,-.14],[.071,.571,-.181],c],[.125,.061,.069,.116],0,"aim",n=14,steps=14)
    m.ball(c,[.191,.184,.152],5,"bud",seg=(20,10))
    m.seeds(c+[0,.008,.137],"bud",.071,.87,17,True)
    for s in (-1,1):
        for j in range(2):
            h = m.bone(f"parasol{s}_{j}","bud",c+[s*.095,.033,-.079])
            target=V([s*(.211+.279*j),.489-.244*j,-.177])
            m.petal([h,h+target*.49,h+target*.74+.136*Z,h+target],.236-.06*j,4+j,f"parasol{s}_{j}",
                    None,.059,.024,(14,10))
            m.petal([h,h+target*.44,h+target*.61+.129*Z,h+.86*target+.057*Z],.115-.024*j,6,
                    f"parasol{s}_{j}",None,.03,.011,(10,8))
        k="glass"+str(s)
        base=m.bone(k,"bud",c+[s*.062,-.129,0])
        p=c+[s*.349,-.23,.189]
        m.path([base,base+[s*.033,-.242,-.046],p-.21*Y,p],[.074,.044,.026],1,k,n=10)
        m.ball(p,[.132,.176,.025],11,k,(0,s*20,-s*27),(18,8),power=1.44)
        m.ball(p+.009*Z,[.114,.164,.024],12,k,(0,s*20,-s*27),(16,8),power=1.46)
        m.ring(p,[.136,.19],.025,9,k,(0,s*20,-s*27),8)
        m.gem(p+.044*Z,[.023,.08,.021],15,k,(0,0,-s*27))
        m.sprig(c-.074*Y,[s*.15,-.23,.168],.083,6,"bud")
    m.gem(c+[0,.16,.065],[.058,.117,.056],9,"bud")
    m.sockets("bud",c+.524*Y,"glass1",c+[.349,-.23,.237],"glass-1",c+[-.349,-.23,.237])
    m.star(1)
    for s in (-1,1):
        m.sprig([0,.107,.046],[s*.369,.256,-.241],.079,2,"root")
    m.star(2)
    m.gem(c+[0,.4,-.163],[.122,.261,.084],10,"bud")
    m.gem(c+[0,.421,-.125],[.081,.198,.078],12,"bud")
    m.star(3)
    for s in (-1,1):
        m.sprig(c+[s*.113,.023,-.096],[s*.471,.03,-.214],.114,4,"bud")
        m.sprig(c+[s*.379,.069,-.277],[s*.169,.256,-.025],.068,9,"bud")
    m.star(4)
    for s in (-1,1):
        p=c+[s*.339,.372,-.197]
        m.ring(p,[.182,.27],.019,9,"bud",(0,s*37,-s*36),12)
        for i in (-1,1):
            m.gem(p+[s*(.138+.033*i),.109+.085*i,.032],[.044,.099,.042],12,"bud",(0,0,-32*s))
    m.star(5)


def void(m):
    # Soft bell cap and a tiny gravitational singularity suspended between two hands.
    c=m.bone("stalk","aim",[0,.366,.029])
    m.lathe(c,[(.001,-.362),(.17,-.355),(.238,-.274),(.211,-.103),(.232,.063),
               (.294,.175),(.31,.21),(.003,.269)],1,"stalk",n=26,lobes=3)
    m.ball(c+[0,.014,.075],[.226,.174,.164],2,"stalk",seg=(18,10))
    m.seeds(c+[0,.047,.219],"stalk",.082,1.02,9)
    h=m.bone("nebula","stalk",[0,.55,0])
    m.lathe(h,[(.002,-.045),(.178,-.027),(.353,-.057),(.446,-.009),(.462,.028),
               (.446,.143),(.364,.268),(.274,.365),(.182,.435),(.084,.467),(.003,.476)],5,
            "nebula",(-8,0,9),n=36,lobes=6)
    m.ring(h+.012*Y,.465,.036,8,"nebula",(82,0,9),32)
    for i in range(16):
        d=sin(TAU*i/16)*X+cos(TAU*i/16)*Z
        m.path([h+d*.212-.028*Y,h+d*.386-.023*Y],[.02,.012],6 if i%2 else 12,"nebula",Y,6)
        r=.352 if i%2 else .456
        m.gem(h+d*r+Y*(.294 if i%2 else .107)+Y*.059*d[0]+Y*.041*d[2],
              [.036,.05,.039],9 if i%2 else 12,"nebula")
    for s in (-1,1):
        k="cup"+str(s)
        p=m.bone(k,"stalk",c+[s*.129,-.018,-.018])
        end=V([s*.132,.168,.322])
        m.path([p,[s*.41,.395,0],[s*.295,.079,.317],end],[.086,.071,.04,.075],0,k,n=11)
        m.ball(end,[.072,.048,.066],2,k)
        m.ball([s*.143,.063,-.008],[.113,.063,.154],3,"root",seg=(14,7))
    p=m.bone("horizon","stalk",[0,.171,.349])
    m.ball(p,.102,14,"horizon",seg=(18,10))
    m.ring(p,.118,.019,12,"horizon",n=20)
    m.ring(p,.158,.011,9,"horizon",(72,0,-22),22)
    m.anchor("stalk",.052,.18)
    m.sockets("stalk",[.004,1.011,0],"horizon",p+.099*Z,"cup1",[.132,.168,.322])
    m.star(1)
    for s in (-1,1):
        m.gem(h+[s*.454,.106,-.078],[.073,.143,.085],10,"nebula",(0,0,-s*54))
    m.star(2)
    m.ring(h+.272*Y,.489,.024,9,"nebula",(63,0,12),30)
    m.ball(h+[.463,.443,0],.067,12,"nebula")
    m.star(3)
    for s in (-1,1):
        m.sprig(h+[s*.171,.267,-.061],[s*.168,.322,-.162],.128,4,"nebula")
    m.star(4)
    m.bone("quasar","nebula",h+.562*Y)
    m.ring(h+.562*Y,.141,.027,9,"quasar",n=20)
    m.gem(h+.562*Y,[.091,.122,.071],12,"quasar")
    for s in (-1,1):
        m.gem(h+[s*.482,.164,-.268],[.063,.155,.074],12,"nebula",(0,0,-s*33))
    m.star(5)
