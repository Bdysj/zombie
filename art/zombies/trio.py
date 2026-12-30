"""Night patrol, frost works and express post. Run directly with numpy + Pillow.
Shares the puppet rig with storm_pair; outputs three independent, self-contained GLBs.
All dimensions in metres, Y up and Z forward. Animation keys use 30 fps.
"""
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import array as V, sin, cos, pi, radians
from PIL import Image

from storm_pair import (Costume, GOLD, BRASS, LIGHT, RED, CRIMSON, INK, CREAM,
                        LEATHER, JADE, TEAL, NIGHT, SILVER, MINT, PLUM, SKIN, WINE,
                        OUT, glb, geo, q, qrot, qfromto, puppet, uniform, unit)


GUARD, SMITH, RUNNER = "lantern-guard", "frost-smith", "bell-runner"
PAINT = {
    GUARD: {NIGHT: ("201931", "62427e"), TEAL: ("312143", "955487"),
            JADE: ("995836", "eabc73"), MINT: ("1c926e", "afff98"),
            SILVER: ("3b816e", "deffbf"), RED: ("202838", "3a665d")},
    SMITH: {NIGHT: ("20233b", "486087"), TEAL: ("26415b", "87a9bd"),
            JADE: ("77432b", "cd9555"), MINT: ("258ece", "c5fbff"),
            SILVER: ("8593a9", "fffbec"), RED: ("224575", "6cd9ff"),
            WINE: ("364571", "92ceff"), CREAM: ("9697a7", "fff3cf")},
    RUNNER: {NIGHT: ("552634", "ce643b"), TEAL: ("273042", "397d80"),
             JADE: ("b96e38", "ffe7a1"), RED: ("ac3f1c", "ffac33"),
             WINE: ("7f2925", "ed5633"), PLUM: ("422837", "ad5939")},
}


def dyes(kind, material):
    """Keep the shared atlas coordinates and vary the dye and specular bands per trade."""
    with Image.open(material.base) as image:
        tex = np.array(image)
    with Image.open(material.orm) as image:
        orm = np.array(image)
    y, x = np.mgrid[0:64, 0:128]
    for i, (dark, bright) in PAINT[kind].items():
        low, high = (V(list(bytes.fromhex(c))) for c in (dark, bright))
        ice = kind == SMITH and i in (MINT, RED, WINE)
        glass = kind == GUARD and i in (MINT, SILVER)
        if ice or glass:
            orm[i*64:i*64+64] = [255, 93, 36]
        elif i == SILVER:
            orm[i*64:i*64+64] = [249, 238, 0]
        grad = np.clip(1-y/61, 0, 1)[..., None]
        gleam = np.exp(-((x-82+.16*y)/10)**2)[..., None]
        shade = low + grad*(high-low) + gleam*(51 if ice or glass else 10)
        tex[i*64:i*64+64] = shade.clip(0, 255)
    Image.fromarray(tex).save(material.base)
    Image.fromarray(orm).save(material.orm)
    if kind == GUARD:
        # Reserve emission for the green panes and the inlaid shield lens.
        glow = np.zeros_like(tex)
        band = slice(64*MINT, 64*(MINT+1))
        glow[band] = tex[band]*[.2,.77,.46]
        material.emissive = str(Path(material.base).with_name("lantern.png"))
        Image.fromarray(glow).save(material.emissive)


class Wardrobe(Costume):
    def __init__(self, joints, kind):
        super().__init__(joints)
        self.kind = kind
        self.tailoring = True
        uniform(self, False)
        self.tailoring = False

    def mesh(self, c, v, t, n=None):
        if self.tailoring:
            # A broad quilted torso, upright guard tunic or narrow courier jacket.
            stretch = {GUARD: 1.10, SMITH: 1.29, RUNNER: .92}[self.kind]
            if self.bone == self.ids["coat"]:
                v = v * [stretch, 1, .96+.25*(stretch-1)]
                n = None
            if self.kind == SMITH and self.bone in (self.ids["arm.L"], self.ids["arm.R"],
                                                  self.ids["sleeve.L"], self.ids["sleeve.R"]):
                v = v * [1.19, 1, 1.19]
                n = None
        super().mesh(c, v, t, n)

    def ring(self, c, p, r, width, axis=(0, 0, 1), count=20, sides=5):
        profile = [(r+width*cos(a), width*sin(a)) for a in np.linspace(pi, -pi, sides+1)]
        self.lathe(c, p, profile, count, axis)

    def block(self, c, p, size, bevel=.02):
        """Chamfered parcel or ice billet. All faces have bevels, not box corners."""
        x, y, z = V(size)*.5
        d = min(bevel, .38*min(x,y,z))
        def loop(h, cut):
            a, b = x-cut, z-cut
            return V(p) + V([[a,h,b-d], [a-d,h,b], [-a+d,h,b], [-a,h,b-d],
                             [-a,h,-b+d], [-a+d,h,-b], [a-d,h,-b], [a,h,-b+d], [a,h,b-d]])
        rows = [loop(h, cut) for h, cut in [(y,d), (y-d,0), (-y+d,0), (-y,d)]]
        self.grid(c, rows)
        for row in [rows[0][::-1], rows[-1]]:
            self.mesh(c, V([row[:-1].mean(0), *row]), V([[0,i,i+1] for i in range(1,9)]))

    def spike(self, c, a, b, width, sides=6):
        self.rod(c, [a, b], [(0, .65*width), (.32, width), (.61, .83*width), (1, .002)], sides, 4)

    def gem(self, c, p, size, axis=(0, 0, 1)):
        self.lathe(c, p, [(0, .77*size), (size, .06*size), (.82*size, -.35*size), (0, -.5*size)], 6, axis)


def lamp(m, p, scale=1, small=False):
    """Faceted green glass protected by an open brass cage; local origin is its hook."""
    def point(x, y, z):
        return V(p) + V([x, y, z])*scale
    def turned(color, profile, seg=10):
        m.lathe(color, p, V(profile)*scale, seg)
    m.ring(BRASS, point(0, -.058, 0), .076*scale, .013*scale, count=12, sides=4)
    turned(GOLD, [(0,-.104), (.047,-.119), (.126,-.188), (.133,-.204), (0,-.209)])
    turned(MINT, [(0,-.188), (.094,-.20), (.102,-.29), (.074,-.391), (0,-.402)], 8)
    turned(BRASS, [(0,-.366), (.105,-.37), (.101,-.402), (.046,-.427), (0,-.446)])
    for a in np.arange(4 if small else 6)*2*pi/(4 if small else 6):
        m.rod(GOLD, [point(r*sin(a), y, r*cos(a)) for y,r in [(-.191,.117),(-.29,.112),(-.39,.089)]],
              .011*scale, 4, 2)
    if not small:
        m.band(LIGHT, -.39*scale, .108*scale, .008*scale, 10, p)
        m.gem(SILVER, point(0,-.429,0), .034*scale, (0,-1,0))


def guard(m):
    # High, fluted watch helmet and a brass eye-shaped badge.
    m.on("headPivot")
    m.lathe(NIGHT, [0,.277,.026], [(0,.186),(.055,.166),(.111,.137),(.149,.092),
                                  (.17,.041),(.196,.014),(.215,.003),(.207,-.012),(0,-.011)], 24)
    m.band(BRASS, .284, .214, .014, 24, [0,0,.026])
    m.band(GOLD, .319, .174, .009, 22, [0,0,.026])
    m.ball(INK, [0,.269,.163], [.178,.018,.099], 14)
    m.gem(GOLD, [0,.354,.186], .068)
    m.gem(MINT, [0,.354,.224], .036)
    for s in (-1,1):
        m.rod(BRASS, [[.05*s,.452,.029],[.121*s,.412,.068],[.162*s,.328,.091]], .01, 5, 6)
        m.ball(LEATHER, [.17*s,.17,.043], [.035,.089,.062], 8)
        m.rod(INK, [[0,.088,.245],[.063*s,.083,.23],[.106*s,.065,.203],[.111*s,.012,.208]],
              [(0,.018),(.42,.026),(1,.003)], 6, 7)
    m.on("crest")
    m.lathe(GOLD, [0,.093,.027], [(0,.102),(.034,.062),(.059,.019),(.042,-.015),(0,-.017)], 12)
    m.gem(MINT, [0,.195,.027], .034, (0,1,0))
    m.on("coat")
    for i in range(3):
        for s in (-1,1):
            m.ball(GOLD, [.048*s,.13+i*.054,.158], .016, 6)
    for s in (-1,1):
        m.plume(PLUM, [[.081*s,.312,-.043],[.192*s,.184,-.11],[.211*s,-.145,-.285]], .124, (.76*s,0,.7))
    m.on("grip.R")
    lamp(m, [0,0,0])

    # Narrow at the foot, vaulted on top; concentric stepped brass and enamel plates.
    m.on("grip.L")
    perimeter = [[0,.326],[.083,.257],[.197,.247],[.24,.175],[.225,-.07],[.151,-.23],
                 [0,-.329],[-.151,-.23],[-.225,-.07],[-.24,.175],[-.197,.247],[-.083,.257],[0,.326]]
    outline = geo.curve(perimeter, 41)[::-1]
    def border(k,z):
        return np.c_[outline*k, np.full(len(outline), z)]
    m.grid(BRASS, [border(.99,.069), border(1,.111), border(.96,.14)])
    m.grid(GOLD, [border(.96,.14), border(.89,.146)])
    m.grid(NIGHT, [border(.89,.146), border(.52,.184), border(.001,.196)])
    m.grid(PLUM, [border(.001,.053), border(.99,.069)])
    m.rod(JADE, border(.77,.164), .011, 4, 35)
    m.lathe(GOLD, [0,0,.18], [(0,.022),(.104,.021),(.128,.006),(.111,-.017),(0,-.014)], 20, (0,0,1))
    m.ball(MINT, [0,0,.2], [.09,.12,.053], 14)
    m.ring(LIGHT, [0,0,.2], .116, .011)
    for s in (-1,1):
        m.spike(GOLD, [0,.094*s,.197], [0,.215*s,.166], .034)
        for y in [-.061,.061,.17]:
            m.ball(LIGHT, [.185*s,y,.153], .019, 6)

    # II: swept helmet wings. III: battlement shield. IV: lamp yoke. V: aureole.
    for s in (-1,1):
        m.on("crest", 2)
        for j in range(3):
            m.plume([GOLD,PLUM,JADE][j], [[.121*s,.027,.022],[.217*s,.125-.058*j,-.08],
                                           [( .247+.039*j)*s,.337-.107*j,-.227]], .06)
        m.gem(MINT, [.167*s,.057,.029], .042)
        m.on("grip.L", 3)
        m.block(PLUM, [.215*s,.16,.098], [.086,.34,.082])
        m.band(GOLD, .302, .071, .022, 8, [.215*s,0,.098])
        m.spike(GOLD, [.215*s,.323,.098], [.361*s,.415 if s>0 else .274,.097], .059)
        m.gem(MINT, [.215*s,.278,.152], .037)
        m.spike(GOLD, [.203*s,.137,.1], [.379*s,.315 if s>0 else .209,.122], .055)
        m.on("cape", 4)
        hook = V([.426*s,.43,-.313])
        m.rod(BRASS, [[0,0,-.043],[.15*s,.25,-.213],[.23*s,.434,-.266],hook], .026, 6, 7)
        lamp(m, hook, .83, small=True)
    m.on("cape", 5)
    m.ring(GOLD, [0,.341,-.396], .398, .036, count=34, sides=6)
    m.ring(MINT, [0,.341,-.396], .347, .012, count=32, sides=4)
    for a in np.linspace(-1.79,1.79,9):
        d = V([sin(a),cos(a),0])
        c = V([0,.341,-.396])
        m.spike(GOLD, c+.371*d, c+.608*d, .071)
        m.gem(MINT, c+.448*d+[0,0,.041], .038)


def smith(m):
    # Felt trapper cap with hanging earflaps. White brows actually follow the brow joints.
    m.on("headPivot")
    m.lathe(INK, [0,.259,.031], [(0,.192),(.082,.178),(.161,.126),(.183,.06),(.185,.017),(0,.002)], 24)
    m.band(CREAM, .297, .194, .039, 22, [0,0,.031])
    for s, side in [(1,"L"),(-1,"R")]:
        m.ball(LEATHER, [.175*s,.196,.041], [.062,.137,.111], 12)
        m.ball(CREAM, [.187*s,.109,.044], [.058,.057,.095], 9)
        m.rod(BRASS, [[.183*s,.286,.112],[.194*s,.217,.139],[.192*s,.116,.121]], .016, 5, 5)
        m.gem(MINT, [.191*s,.187,.136], .032)
        m.on("brow."+side)
        m.rod(SILVER, [[-.055*s,.012,.016],[.016*s,.027,.024],[.063*s,.023,.007],[.102*s,.048,-.015]],
              [(0,.017),(.32,.033),(.8,.024),(1,.002)], 7, 8)
        m.on("headPivot")
        m.rod(CREAM, [[.007*s,.081,.246],[.077*s,.061,.235],[.135*s,.034,.213],[.161*s,.047,.189]],
              [(0,.025),(.33,.036),(.8,.021),(1,.003)], 6, 7)
        m.plume(SILVER, [[.113*s,.065,.167],[.096*s,-.039,.222],[.062*s,-.137,.198]], .059, (1,0,0), .72)
    m.on("jaw")
    m.plume(CREAM, [[0,-.039,.118],[0,-.13,.177],[0,-.234,.152]], .094, (1,0,0), .55)
    m.band(GOLD, -.169, .057, .021, 10, [0,0,.166])
    m.on("crest")
    m.ball(CREAM, [0,.107,.02], [.073,.062,.069], 10)

    # Fur ruff, broad leather apron, studded pouch and ice piton.
    m.on("coat")
    for a in np.arange(11)*2*pi/11:
        m.ball(CREAM, [.196*sin(a),.296,.14*cos(a)], [.081,.067,.084], 8)
    m.block(LEATHER, [0,.13,.159], [.262,.307,.071])
    m.band(BRASS, .07, .208, .024, 16)
    m.block(GOLD, [0,.076,.21], [.103,.075,.017])
    m.block(INK, [0,.076,.222], [.065,.042,.011])
    for s in (-1,1):
        m.rod(BRASS, [[.173*s,.272,.104],[.113*s,.226,.191],[.107*s,.126,.196]], .02, 6, 4)
        m.ball(LIGHT, [.108*s,.196,.214], .017, 5)
    m.on("grip.R")
    m.rod(BRASS, [[0,-.118,0],[0,.165,0]], .026, 7, 1)
    m.block(INK, [0,.16,0], [.139,.099,.171])
    m.spike(SILVER, [0,.159,.059], [0,.113,.231], .053)

    # Long wrapped haft. Faceted ice slabs run along +Z, the striking direction.
    m.on("grip.L")
    m.rod(LEATHER, [[0,-.224,0],[0,.59,0]], .044, 10, 1)
    for y in [-.193,-.116,.119,.31,.393]:
        m.band(GOLD, y, .054, .017, 10)
    m.gem(MINT, [0,-.221,0], .064, (0,-1,0))
    m.block(RED, [0,.59,0], [.318,.331,.57], .046)
    m.block(INK, [0,.59,0], [.347,.376,.234], .035)
    for s in (-1,1):
        m.block(MINT, [0,.59,.276*s], [.359,.377,.12], .037)
        m.block(WINE, [0,.59,.213*s], [.35,.362,.039], .01)
        m.block(GOLD, [0,.59,.107*s], [.353,.389,.031], .008)
        m.block(SILVER, [0,.59,.342*s], [.277,.288,.021], .008)
        m.gem(MINT, [.178*s,.59,0], .089, (s,0,0))
        for a in np.arange(6)*pi/3:
            d = V([0,sin(a),cos(a)])
            o = V([.184*s,.59,0])
            m.rod(SILVER, [o+.058*d,o+.148*d], .012, 4, 1)
        for z in [-.234,.234]:
            m.spike(MINT, [.071*s,.745,z], [.088*s,.841,z+.039], .046)

    # II: ram horns. III: glacier teeth. IV: a loaded crystal pack. V: forge chimneys.
    for s in (-1,1):
        m.on("crest", 2)
        horn = [[.132*s,-.029,.025],[.268*s,-.017,.025],[.352*s,.097,-.032],[.347*s,.245,-.111],[.283*s,.309,-.153]]
        m.rod(RED, horn, [(0,.069),(.29,.077),(.79,.036),(1,.005)], 8, 11)
        m.rod(MINT, [V(p)+[0,0,.044] for p in horn[:4]], .022, 5, 7)
        m.ball(GOLD, horn[0], .079, 7)
        m.on("grip.L", 3)
        for j in range(3):
            z = (j-1)*.159
            m.spike(MINT if j%2 else RED, [.097*s,.694,z], [.208*s,.969+(j%2)*.13,z*1.36], .09)
            m.spike(SILVER, [.116*s,.735,z], [.248*s,.912,z*1.24], .039, 4)
        m.on("cape", 4)
        m.block(LEATHER, [.122*s,-.074,-.206], [.221,.374,.238])
        for j in range(3):
            root = V([.119*s,-.14,-.215])
            tip = V([s*(.287+.097*j), .48-.146*j, -.49-.116*j])
            m.spike([MINT,WINE,RED][j], root, tip, .114, 7)
            m.spike(SILVER, root+[.04*s,0,.064], tip+[.012*s,-.074,.047], .041, 5)
        m.on("cape", 5)
        chimney = [.239*s,0,-.282]
        m.lathe(INK, chimney, [(0,.61),(.118,.59),(.087,.48),(.098,.19),(.128,0),(0,-.08)], 14)
        for h in [.298,.54]:
            m.band(GOLD, h, .117, .024, 12, chimney)
        m.spike(MINT, V(chimney)+[0,.559,0], [.351*s,.852,-.35], .092)
        m.spike(RED, V(chimney)+[0,.561,0], [.178*s,.742,-.401], .074)


def parcel(m, p, size, color=PLUM):
    p = V(p)
    x,y,z = size
    m.block(color, p, size, .035)
    m.block(CREAM, p, [.034,y+.012,z+.011])
    m.block(CREAM, p, [x+.011,.034,z+.012])
    m.gem(WINE, p+[0,0,-z/2-.006], .034, (0,0,-1))


def envelope(m, p, s=1):
    p = V(p)
    m.block(CREAM, p, V([.225,.142,.022])*s)
    m.rod(BRASS, [p+s*V(v) for v in [[-.103,.058,.014],[0,-.016,.014],[.103,.058,.014]]], .006*s, 4, 3)
    m.ball(RED, p+[0,-.013*s,.021*s], .022*s, 6)


def bell(m, p, scale=1, detail=True):
    # Hollow turned brass flare, dark throat and suspended clapper beneath the hem.
    profile = [(0,.137),(.065,.127),(.111,.09),(.128,.016),(.136,-.069),
               (.157,-.125),(.202,-.165),(.202,-.186),(.18,-.198),(.132,-.152),(.101,-.065),(0,-.064)]
    m.lathe(GOLD, p, V(profile)*scale, 22 if detail else 12)
    m.band(BRASS, -.11*scale, .157*scale, .013*scale, 16, p)
    m.band(LIGHT, -.164*scale, .203*scale, .012*scale, 20, p)
    m.rod(LEATHER, [V(p)+[0,y*scale,0] for y in [-.054,-.214]], .015*scale, 6, 1)
    m.ball(BRASS, V(p)+[0,-.214*scale,0], .048*scale, 8)
    if detail:
        m.band(LIGHT, .046, .124, .01, 18, p)
        for a in np.arange(9)*pi*2/9:
            m.gem(WINE, V(p)+[.133*sin(a),-.042,.133*cos(a)], .027, (sin(a),0,cos(a)))


def runner(m):
    # Racing helmet with two cream stripes, rim, ear caps and flying-envelope crest.
    m.on("headPivot")
    m.lathe(RED, [0,.258,.031], [(0,.158),(.069,.154),(.127,.131),(.171,.086),(.19,.029),
                                (.194,-.006),(.184,-.035),(0,-.037)], 26)
    m.band(LEATHER, .253, .197, .013, 24, [0,0,.031])
    m.ball(RED, [0,.275,.163], [.175,.021,.12], 16)
    m.ball(GOLD, [0,.298,.222], [.069,.06,.019], 10)
    envelope(m, [0,.302,.241], .45)
    for s in (-1,1):
        track = [[.059*s,y,z] for y,z in [(.286,.215),(.371,.158),(.41,.084),(.41,-.033),(.374,-.106),(.284,-.151)]]
        m.rod(CREAM, track, .014, 5, 12)
        m.ball(TEAL, [.18*s,.184,.016], [.043,.078,.083], 10)
        m.gem(GOLD, [.219*s,.184,.016], .05, (s,0,0))
        # Little goggles worn high rather than covering the amber eyes.
        m.ring(BRASS, [.065*s,.315,.207], .039, .011, count=12)
        m.ball(TEAL, [.065*s,.315,.206], [.037,.037,.011], 7)
    m.on("coat")
    m.rod(LEATHER, [[-.123,.317,.104],[-.054,.25,.15],[.104,.114,.143],[.159,.053,.031]], .035, 7, 7)
    m.block(GOLD, [.052,.168,.174], [.069,.056,.023])
    m.band(TEAL, .326, .168, .051, 18)
    m.on("cape")
    m.plume(TEAL, [[-.091,.011,-.063],[-.185,.093,-.311],[-.138,.091,-.626]], .073, (0,1,0))
    m.plume(WINE, [[-.081,.022,-.064],[-.098,.104,-.308],[-.086,.156,-.51]], .051, (0,1,0))
    m.block(PLUM, [0,-.139,-.193], [.391,.316,.221], .045)
    m.block(LEATHER, [0,-.062,-.213], [.417,.128,.236], .024)
    for s in (-1,1):
        m.block(BRASS, [.12*s,-.143,-.314], [.052,.236,.041])
        m.block(GOLD, [.121*s,-.128,-.337], [.071,.049,.023])
        m.ball(RED, [.206*s,-.127,-.177], [.027,.056,.067], 8)
    m.on("grip.R")
    m.block(LEATHER, [0,.057,.044], [.253,.182,.097])
    envelope(m, [0,.089,.112], 1.11)
    m.on("grip.L")
    m.rod(LEATHER, [[0,.147,0],[0,-.227,0]], .029, 8, 1)
    m.band(GOLD, .137, .047, .021, 9)
    m.band(WINE, -.137, .041, .037, 9)
    bell(m, [0,-.292,0])

    # II: helmet wings. III: twin chimes. IV: a parcel stack. V: full postal wings.
    for s in (-1,1):
        m.on("crest", 2)
        origin = [.166*s,-.049,.018]
        for j in range(3):
            m.plume([CREAM,LIGHT,RED][j], [origin, [.253*s,.05-.044*j,-.105],
                    [(.339-.032*j)*s,.212-.114*j,-.341]], .067, (0,1,.16))
        m.gem(GOLD, origin, .063, (s,0,0))
        m.on("grip.L", 3)
        m.rod(GOLD, [[0,-.141,0],[.132*s,-.108,0],[.246*s,-.171,0]], .019, 5, 5)
        bell(m, [.257*s,-.2,0], .52, False)
        m.on("cape", 5)
        for j in range(4):
            root = [.176*s,.022,-.241]
            tip = [s*(.672-j*.052), .621-j*.15, -.48-.082*j]
            m.plume([LIGHT,CREAM,RED,WINE][j], [root,[.447*s,.32-.091*j,-.37],tip], .095, (-.38*s,.85,.18))
        m.rod(GOLD, [[.108*s,-.075,-.275],[.356*s,.24,-.312],[.605*s,.493,-.437]], .022, 5, 6)
    m.on("cape", 4)
    parcel(m, [0,.09,-.297], [.392,.186,.267], RED)
    parcel(m, [-.039,.247,-.341], [.317,.134,.229], TEAL)
    parcel(m, [.038,.386,-.357], [.202,.149,.198], PLUM)


# Body pitch, yaw, crouch, advance, head tilt, weapon swing, offhand reach.
REST = {GUARD: [8,-4,0,0,-4,0,0], SMITH: [13,-8,-.018,0,6,-34,0],
        RUNNER: [24,3,-.026,.026,-7,-19,.34]}
WIND = {GUARD: [-6,22,-.051,-.067,8,-.53,.62], SMITH: [-17,21,-.04,-.062,12,-58,.62],
        RUNNER: [12,24,-.068,-.062,11,28,.92]}
STRIKE = {GUARD: [29,-23,-.074,.124,-8,1,.07], SMITH: [39,-19,-.106,.119,-14,91,.04],
          RUNNER: [41,-24,-.089,.163,-11,-91,-.14]}
CAST = {GUARD: [2,-8,-.03,.03,9,.58,1.33], SMITH: [27,7,-.074,.061,-9,82,.86],
        RUNNER: [18,-14,-.04,.081,5,-63,1.1]}
SALUTE = {GUARD: [-8,26,0,0,6,.25,1.12], SMITH: [-8,21,0,-.022,-8,-8,.93],
          RUNNER: [1,27,.014,.01,8,-76,.88]}
FALL = {GUARD: [57,-13,-.134,.08,-22,.19,-.28], SMITH: [62,16,-.147,.06,28,68,-.36],
        RUNNER: [71,19,-.144,.11,21,-43,-.22]}


def score(kind, name):
    """Key poses are modulated per role; strike keys are shared with the battle cues."""
    idle, wind, hit, cast, cheer, fall = (V(bank[kind], float) for bank in (REST, WIND, STRIKE, CAST, SALUTE, FALL))
    size = {GUARD: .17, SMITH: 13, RUNNER: -25}[kind]
    if name == "idle":
        phase = np.linspace(0, 2*pi, 49)[:,None]
        return idle + sin(phase)*[3,3,-.014,.012,3,size*.32,.09]
    if name == "move":
        phase = np.linspace(0, 2*pi, 31)[:,None]
        return idle + cos(phase)*[4,12,0,.009,5,size,-.31] - cos(phase)**2*[0,0,.036,0,0,0,0]
    recoil = V([-25,13,0,0,-21,-size,.43])
    load = (wind+idle)*.5 + [18,-8,-.048,.026,1,0,-.12]
    echo = hit + [-6,6,.019,-.03,10,0,.14]
    bounce = idle + [-8,12,-.012,0,8,-size,-.25]
    notes = {
        "attack": [(0,idle),(5,load),(9,wind),(12,hit),(14,echo),(22,bounce),(30,idle)],
        "cast": [(0,idle),(7,load),(12,wind),(15,cast),(19,cast),(24,cheer),(32,idle)],
        "ultimate": [(0,idle),(9,load),(17,cheer),(22,wind),(24,wind),
                     (27,wind),(30,hit),(32,echo),(37,wind+[6,-31,-.021,0,-17,0,-.18]),
                     (40,hit+[-6,29,.016,0,18,0,.29]),(42,echo),(47,wind+[-4,6,.03,0,-9,0,.32]),
                     (50,hit+[2,3,-.004,.024,8,0,.19]),(54,wind),(56,wind),(64,cheer),(71,load),(78,idle)],
        "hit": [(0,idle),(1,idle+recoil),(4,idle-recoil*.28),(9,idle)],
        "death": [(0,idle),(4,idle+recoil),(12,load),(20,fall),(24,fall+[-13,6,.04,-.011,8,0,.17]),
                  (28,fall),(36,fall)],
        "victory": [(0,idle),(7,load),(16,cheer),(24,cheer+[12,-8,-.05,0,-11,size,-.56]),
                    (32,cheer+[-6,3,.007,0,-6,-size*.41,.08]),(43,cast),(54,bounce),(60,idle)],
    }[name]
    times = np.arange(notes[-1][0]+1)
    return np.stack([geo.interp(times, [(t,row[i]) for t,row in notes]) for i in range(7)], 1)


def grasp(kind, s, shoulder, swing, reach, tilt, yaw, slump):
    """Place the prop first, then solve the two sleeves to its grip."""
    if s < 0:
        if kind == GUARD:
            hand = shoulder + [-.153-.047*reach, .065+.256*reach, .282+.077*reach]
            hand[1] = max(.492, hand[1])
            rotation = q(-12-6*reach, yaw*.32, 10+tilt*.38)
        elif kind == SMITH:
            hand = shoulder + [-.17, -.162+.292*reach, .054+.244*reach]
            hand[1] = max(.284, hand[1])
            rotation = q(-21+reach*17, -26, tilt-12)
        else:
            hand = shoulder + [-.135, -.136+.246*reach, -.171+.46*reach]
            rotation = q(-11-27*reach, yaw, -11+tilt)
    elif kind == GUARD:
        hand = shoulder + [.137-.12*swing+.082*slump, -.158+.11*swing, .203+.24*swing+.185*slump]
        hand[1] = max(.364, hand[1])
        hand[2] += .125*np.clip(-swing*2.1, 0, 1)
        rotation = q(3+2*swing, 9-14*swing, -8+tilt*.48)
    elif kind == SMITH:
        push = np.clip((swing+34)/119, 0, 1)
        hand = shoulder + [.199-.129*push, .06-.088*push, .069+.241*push]
        hand[1] = max(.442, hand[1])
        rotation = q(swing, .52*yaw, -24+20*push)
    else:
        push = np.clip(-swing/90, -.3, 1)
        hand = shoulder + [.168-.103*push+.146*slump, -.034+.083*push, .063+.23*push]
        hand[1] = max(.586-.092*push, hand[1])
        rotation = q(swing, yaw*.47, 11+tilt*.63)
    return hand, rotation


def pose(kind, name, f, values, rest, ids):
    T, R = (a.copy() for a in rest)
    S = np.ones_like(T)
    bend, yaw, dy, advance, tilt, swing, reach = values
    slump = min(1, f/18) if name == "death" else 0
    body = q(bend, yaw, tilt*.46)
    base = V([0, .37+dy, advance])
    T[2] = base-[0,.01,0]
    T[3], R[3] = base, body
    T[4] = base + qrot(body, [0,.3,-.03]) + [0,.114*slump,0]
    R[4] = q(bend*.49 + 5, yaw*.8, tilt*.36)
    R[ids["crest"]] = q(tilt*.7,-yaw*.35,-tilt*.58)
    T[6] = base+qrot(body, [0,.375,.015])
    chin = {GUARD: -10, RUNNER: -17, SMITH: -15}[kind]
    R[6] = q(chin+.18*bend + slump*39, 9+yaw*.62, tilt)
    blink = min(1, f/4) if name == "death" else 0
    if name == "idle":
        blink = np.interp(f, [0,28,31,34,48], [0,0,1,0,0])
    if name == "hit":
        blink = np.interp(f, [0,1,5], [0,1,0])
    lid, brow, jaw = {GUARD: (-18,10,3), SMITH: (-25,15,5), RUNNER: (-33,-12,9)}[kind]
    R[7] = q(jaw+.16*abs(bend))
    R[9], R[12] = q(lid+blink*84), q(lid+6+blink*78)
    R[10], R[13] = q(z=brow+.24*tilt), q(z=-brow+.25*yaw)
    R[8], R[11] = q(-2,-9+.23*yaw), q(-4,-6+.23*yaw)

    def link(bone, start, end):
        idx = ids[bone]
        T[idx] = start
        R[idx] = qfromto([0,1,0], end-start)
        S[idx,1] = np.linalg.norm(end-start)/.22

    for side, s in [("L",1),("R",-1)]:
        stride = {GUARD:.113, SMITH:.09, RUNNER:.165}[kind]
        phase = f*pi/15
        if name == "move":
            shift = s*stride*cos(phase)
            lift = max(0,-s*sin(phase))**2*stride*(.67 if s>0 else .54)
        else:
            shift, lift = -s*(.042+.68*advance), 0
        foot = V([.108*s,lift,shift])
        T[ids["boot."+side]] = foot
        R[ids["boot."+side]] = q(y=10*s)
        link("leg."+side, base+[.084*s,.014,0], foot+[0,.115,0])
        shoulder = base + qrot(body, [.166*s,.282,0])
        hand, rot = grasp(kind, s, shoulder, swing, reach, tilt, yaw, slump)
        direction = hand-shoulder
        axis = unit(direction)
        pole = V([s*.59,-.84,-.47])
        elbow = shoulder+.49*direction + unit(pole-axis*(axis@pole))*np.sqrt(max(.005,.221**2-.25*(direction@direction)))
        link("arm."+side, shoulder, elbow)
        link("sleeve."+side, elbow, hand)
        T[ids["grip."+side]], R[ids["grip."+side]] = hand, rot
    return T, R, S


def build(kind, tmp):
    joints, parts, materials = puppet(glb.Model(OUT / "normal.glb"), tmp, False)
    dyes(kind, materials[2])
    dyeskin = {GUARD: (1.1,.92,.98), SMITH: (1.08,1.04,1.06), RUNNER: (1.19,.99,.94)}[kind]
    with Image.open(materials[0].base) as image:
        dyed = np.asarray(image, float)*dyeskin
    Image.fromarray(dyed.clip(0,255).astype("uint8")).save(materials[0].base)
    for part in parts:
        part.verts[:,0] *= {GUARD:1.04, SMITH:1.1, RUNNER:.98}[kind]
    m = Wardrobe(joints, kind)
    {GUARD: guard, SMITH: smith, RUNNER: runner}[kind](m)
    parts.extend(m.parts())
    rest = glb.rest_local(joints)
    clips = {}
    hits = {"attack":[12], "cast":[15], "ultimate":[30,40,50]}
    for name in ["idle","move","attack","hit","cast","ultimate","death","victory"]:
        samples = score(kind, name)
        clip = glb.Clip((len(samples)-1)/30, name in ("idle","move","victory"), hits.get(name, []))
        if name == "ultimate":
            clip.section = (24,54)
        T,R,S = map(np.stack, zip(*(pose(kind,name,f,v,rest,m.ids) for f,v in enumerate(samples))))
        for i,joint in enumerate(joints):
            clip.tracks[joint.name] = dict(T=T[:,i], R=R[:,i], S=S[:,i])
        clips[name] = clip
    hand = m.bind[m.ids["grip.L"]]
    tip = {GUARD: [0,0,.253], SMITH: [0,.59,.352], RUNNER: [0,-.491,0]}[kind]
    attach = {"muzzle": ("grip.L",hand+tip), "hand": ("grip.L",hand),
              "head": ("headPivot",(0,1.19,.03)), "center": ("coat",(0,.537,.02)),
              "ground": ("root",(0,0,0))}
    glb.write(str(OUT / (kind+".glb")), joints, parts, materials, clips, attach)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="night-trio-") as folder:
        for role in (GUARD, SMITH, RUNNER):
            build(role, Path(folder))
