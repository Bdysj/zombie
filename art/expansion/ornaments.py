"""Low-poly jewelry, authored in rest coordinates (Y up, +Z forward, metres).

Each face is rigidly weighted to its actual moving part. Only the named star
mesh carries temporary equipment; it disappears with the original prop.
"""
from collections import defaultdict
from math import cos, sin, tau

import numpy as np

BRASS, ENAMEL, GEM, LIGHT = range(4)
FRONT = (0, 0, 1)
UP = (0, 1, 0)
LEAF = (-.68, .15, .72)


def unit(v):
    return v / np.linalg.norm(v)


def plane(normal):
    z = unit(np.asarray(normal))
    x = unit(np.cross(UP if abs(z[1]) < .95 else FRONT, z))
    return x, np.cross(z, x), z


class Forge:
    def __init__(self, model):
        self.groups = defaultdict(list)
        self.joints = {model.nodes[n]["name"]: i for i, n in enumerate(model.g["skins"][0]["joints"])}
        self.body = model.prims[0]["name"]
        self.on("head")

    def on(self, joint, node=None):
        self.part = self.groups[node or self.body]
        self.joint = self.joints[joint]

    def tri(self, a, b, c, tint):
        self.part.append(((a, b, c), self.joint, tint))

    def jewel(self, center, normal, width, height, depth, tint=GEM, sides=6, inset=1):
        """Bevel-cut cabochon. Inset < 1 cuts alternating points into a star."""
        x, y, z = plane(normal)
        mid = np.asarray(center)
        ring = [mid + (x*width*cos(a) + y*height*sin(a)) * (inset if i % 2 else 1)
                for i, a in enumerate(np.arange(sides)*tau/sides + tau/4)]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            self.tri(a, b, mid + z*depth, tint)
            self.tri(b, a, mid - z*depth, BRASS)

    def strand(self, path, radii, colors, sides=6):
        """Swept round or tapering ferrule; parallel transport avoids twisting."""
        p = np.asarray(path)
        x = plane(p[1] - p[0])[0]
        rings = []
        for i, center in enumerate(p):
            z = unit(p[min(i+1, len(p)-1)] - p[max(0, i-1)])
            y = unit(np.cross(z, x))
            x = np.cross(y, z)
            rings.append([center + radii[i]*(x*cos(t) + y*sin(t)) for t in np.arange(sides)*tau/sides])
        for k in range(sides):
            self.tri(p[0], rings[0][k], rings[0][k-1], colors[0])
            self.tri(p[-1], rings[-1][k-1], rings[-1][k], colors[-1])
            for a, b, tint in zip(rings[:-1], rings[1:], colors, strict=True):
                self.tri(a[k-1], a[k], b[k], tint)
                self.tri(a[k-1], b[k], b[k-1], tint)

    def halo(self, center, normal, radius, wire, tint, segments=16):
        x, y, _ = plane(normal)
        points = [center + radius*(x*cos(a) + y*sin(a)) for a in np.linspace(0, tau, segments+1)]
        self.strand(points, [wire]*(segments+1), [tint]*segments, 5)


def ember_pea(f):
    # A five-point fire opal on the hood and a flared, three-fin furnace muzzle.
    f.jewel((-.184,.945,.151), LEAF, .105,.105,.04, BRASS, 10,.53)
    f.jewel((-.206,.954,.174), LEAF, .071,.071,.035, LIGHT, 10,.48)
    for i in range(3):
        x = -.222 + .04*i
        f.strand([(x,.885,.032),(x-.045,.974,.018),(x-.056,1.01+.045*i,-.036),
                  (x-.024,1.09+.045*i,-.09)], [.046,.042,.03,.002], [ENAMEL,GEM,LIGHT])
    f.on("muz", "star1to4")
    f.halo((.15,1.087,.54), (0,.18,1), .094,.014, BRASS)
    for a in (0, tau/3, 2*tau/3):
        d = np.array([cos(a), sin(a), 0])
        f.strand([(.15,1.087,.54)+d*.087, (.15,1.087,.51)+d*.126, (.15,1.064,.414)+d*.15],
                 [.02,.022,.002], [BRASS,LIGHT], 5)


def jade_wall(f):
    # Paired jade bosses belong to the moving shell doors, not to the face.
    for s, bone in ((-1,"shellR"), (1,"shellL")):
        f.on(bone)
        n = (s,0,0)
        f.jewel((s*.381,.51,.016), n, .205,.295,.052, BRASS)
        f.jewel((s*.407,.51,.016), n, .159,.223,.06, ENAMEL)
        f.jewel((s*.446,.51,.016), n, .102,.155,.058, GEM, 4)
        f.jewel((s*.488,.51,.016), n, .054,.088,.037, LIGHT, 4)
        for t in (-1,1):
            f.strand([(s*.355,.56,t*.126),(s*.388,.672,t*.121),(s*.34,.83,t*.085),
                      (s*.28,1.006,t*.045)], [.035,.044,.036,.004], [BRASS,GEM,LIGHT])
    f.on("head")
    f.jewel((-.162,.878,.148), LEAF,.108,.092,.052,BRASS,4)
    f.jewel((-.183,.882,.171), LEAF,.066,.071,.049,GEM,4)


def tide_bloom(f):
    # A pearl compass and five droplets, each following its individual petal.
    f.on("lamp")
    n = np.array([-.79,.30,.53])
    c = np.array([.072,.86,-.08]) + n*.087
    f.halo(c,n,.092,.012,BRASS)
    f.jewel(c,n,.073,.077,.063,LIGHT,8)
    tips = [(.11,1.312,-.097),(-.123,1.105,-.410),(-.242,.683,-.355),
            (-.128,.468,.013),(.104,.675,.327),(.223,1.096,.272)]
    for i, tip in enumerate(tips):
        if i == 3:  # Leave the bottom of the disk open around the eyes.
            continue
        f.on(f"petal{i*2:02d}")
        d = unit(tip - np.array([.16,.83,-.13]))
        f.strand([tip-.035*d,tip+.015*d,tip+.065*d,tip+.088*d],
                 [.015,.029,.046,.013],[BRASS,GEM,LIGHT],7)
    f.on("head")
    f.jewel((-.145,.673,.151),LEAF,.044,.067,.037,LIGHT,4)


def comet_gourd(f):
    # The small satellite orbits the ammunition, not the lever.
    f.on("amel", "star1to4")
    c = np.array([.033,1.192,-.451])
    n = (-.32,1,.28)
    f.halo(c,n,.238,.014,BRASS,24)
    f.halo(c,n,.263,.006,LIGHT,24)
    x,y,_ = plane(n)
    for a in (.4, 2.4, 4.4):
        f.jewel(c+.25*(x*cos(a)+y*sin(a)),LEAF,.039,.05,.041,LIGHT,8,.58)
    f.on("head")
    f.jewel((-.165,.646,.157),LEAF,.093,.094,.043,BRASS,8,.45)
    f.jewel((-.185,.652,.18),LEAF,.064,.066,.04,LIGHT,8,.40)
    for i in range(3):
        h = .594+i*.045
        f.strand([(-.179,h,.105),(-.235,h+.035,.018),(-.246,h+.066,-.102),
                  (-.201,h+.095,-.205-i*.046)], [.017,.031,.021,.003], [GEM,BRASS,LIGHT])


def moon_bell(f):
    # A tapered crescent around the bell, plus separate fixed hairpin.
    f.on("bell", "star1to4")
    c = np.array([-.166,.84,.477])
    x,y,n = plane(LEAF)
    ts = np.linspace(1.02, tau-1.02, 17)
    f.strand([c+.155*(x*cos(a)+y*sin(a)) for a in ts],
             [.003+.052*sin(i*tau/32) for i in range(17)], [LIGHT]*16, 7)
    f.jewel(c+.035*x, n, .073,.092,.05, BRASS, 8,.4)
    f.jewel(c+.035*x+.026*n,n,.054,.072,.04,LIGHT,8,.38)
    for i in (-1,0,1):
        a = c+x*i*.122-y*.172
        f.strand([a,a-(.0,.07,.0)], [.009,.008], [BRASS], 5)
        f.jewel(a-(0,.086,0), n,.027,.047,.028,GEM,4)
    f.on("head")
    f.jewel((-.174,.569,.067),LEAF,.066,.069,.033,LIGHT,8,.42)


def ash_walker(f):
    # Blackened cinder mask, with a split plume of live coals.
    for s in (-1,1):
        f.jewel((s*.072,.93,.211),(s*.27,0,1),.087,.062,.04,ENAMEL,6)
        f.jewel((s*.072,.931,.244),(s*.27,0,1),.061,.026,.018,LIGHT,4)
        f.strand([(s*.145,.922,.179),(s*.196,.988,.15),(s*.225,1.088,.089),
                  (s*.24,1.166,.019)], [.03,.055,.034,.003], [ENAMEL,GEM,LIGHT])
    for i in (-1,0,1):
        x=i*.065
        f.strand([(x,1.044,.161),(x,1.135,.187),(x-.039,1.224,.167),
                  (x,1.383-.11*abs(i),.118)], [.045,.055,.035,.002],[ENAMEL,GEM,LIGHT])


def copper_guard(f):
    # Riveted copper kettle helm and a patinated shield boss on the moving armor.
    f.strand([(0,1.076,.067),(0,1.11,.067),(0,1.14,.067),(0,1.248,.052),
              (0,1.29,.046)], [.259,.265,.202,.15,.062],[BRASS,ENAMEL,BRASS,ENAMEL],16)
    for s in (-1,1):
        f.strand([(s*.164,1.126,.068),(s*.247,1.181,.064),(s*.303,1.302,.056)],
                 [.046,.05,.004], [ENAMEL,BRASS], 6)
    f.jewel((0,1.156,.267), FRONT,.084,.102,.043, ENAMEL,6)
    f.jewel((0,1.16,.294), FRONT,.049,.067,.049, LIGHT,4)
    f.on("armor")
    f.jewel((0,.57,.317), FRONT,.152,.19,.065,BRASS,6)
    f.jewel((0,.57,.354), FRONT,.123,.153,.06,ENAMEL,6)
    f.jewel((0,.57,.391), FRONT,.078,.10,.04,GEM,4)


def rift_miner(f):
    # Amethyst geode lamp with a spray of fractured rock behind the goggles.
    f.halo((0,1.185,.278), FRONT,.065,.019,ENAMEL,14)
    f.jewel((0,1.185,.278),FRONT,.06,.06,.056,LIGHT,8)
    for s in (-1,1):
        for i in range(3):
            x=s*(.078+.036*i)
            f.strand([(x,1.128,.111),(x+s*.021,1.24,.086),
                      (x+s*(.024+.043*i),1.392-.052*i,.075),
                      (x+s*(.032+.057*i),1.467-.056*i,.061)],
                     [.046,.06,.046,.002],[ENAMEL,GEM,LIGHT],5)
        f.jewel((s*.158,1.057,.108),(s,0,.18),.073,.108,.068,GEM,6)


def thunder_ram(f):
    # Swept lightning horns arc forward to the impact line.
    for s in (-1,1):
        f.strand([(s*.121,1.046,.185),(s*.228,1.112,.173),(s*.295,1.213,.166),
                  (s*.313,1.305,.231),(s*.281,1.361,.325),(s*.251,1.379,.439)],
                 [.062,.083,.067,.057,.032,.003], [ENAMEL,BRASS,ENAMEL,GEM,LIGHT],8)
        f.strand([(s*.267,1.169,.169),(s*.348,1.228,.138),(s*.42,1.29,.159)],
                 [.036,.039,.002],[BRASS,LIGHT],6)
    f.jewel((0,1.097,.306), FRONT,.094,.093,.051, ENAMEL,4)
    f.jewel((0,1.104,.342), FRONT,.052,.074,.037,LIGHT,4)


def dusk_hurler(f):
    # A dusk sunburst behind the hat and a matching cannon sight on the cart.
    f.halo((0,1.143,-.393), FRONT,.257,.014,BRASS,16)
    for i in range(-3,4):
        a = i*.42
        d = np.array([sin(a),cos(a),0])
        c = np.array([0,1.143,-.393])
        f.strand([c+.19*d,c+.26*d,c+(.351-.04*(i%2))*d], [.016,.042,.002], [BRASS,GEM], 5)
    f.on("cart")
    f.halo((0,.424,.51), FRONT,.119,.021,ENAMEL,10)
    f.jewel((0,.424,.511),FRONT,.101,.101,.049,GEM,8)
    f.jewel((0,.424,.551),FRONT,.065,.081,.028,LIGHT,8,.4)


SMITHS = {fn.__name__.replace("_", "-"): fn for fn in (
    ember_pea, jade_wall, tide_bloom, comet_gourd, moon_bell,
    ash_walker, copper_guard, rift_miner, thunder_ram, dusk_hurler,
)}
