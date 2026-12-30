"""Build the garden moth catcher from the shipped sleepwalker. Run with Python + numpy + Pillow.
Coordinates in metres, +Y up, +Z forward. Animation keys use frames at 30 Hz.
"""
import io
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import array as V, sin, cos, pi
from PIL import Image

ART = Path(__file__).resolve().parents[1]
OUT = ART / "out" / "zombies"
sys.path.insert(0, str(ART / "pipeline"))
from artkit import geo, glb
from artkit.glb import Clip, Joint, Material, Part, qrot, qeuler as q, qfromto, qfrommat, qinv, qmul


def unit(v):
    return v / np.linalg.norm(v)


def tailor(model, tmp, pos):
    """Keep the base body and eyes, replacing the sleeping cap, tongue and left hand."""
    for index in range(4):
        (tmp / f"tex{index}.png").write_bytes(model.image(index))
    with Image.open(io.BytesIO(model.image(0))) as albedo:
        raw = np.asarray(albedo.convert("RGB"), float)
    p = model.prims[0]
    joint = p["j"][:, 0]
    x, y, z = p["v"].T
    # The original chart has three little ivory teeth. Locate by paint rather than vertex order.
    uv = (p["uv"] * raw.shape[0]).astype(int).clip(0, raw.shape[0] - 1)
    red, green, blue = raw[uv[:, 1], uv[:, 0]].T
    teeth = ((joint == 6) & (abs(x) < .06) & (y > .79) & (y < .85) & (z > .16)
             & (red > green) & (green > blue + 10))
    y[teeth] = .832 + (y[teeth] - .832) * 1.89
    z[teeth] += .017
    keep = ~np.isin(joint, [*range(17, 26), 49, 50])
    keep &= ~((x > .327) & (y < .336) & (y > .09))

    # Trace slipper ear islands and pin them to the foot, not the flexing shin.
    ears = (x > 0) & (y < .281) & (z > .101) & (joint == 27)
    while True:
        old_count = ears.sum()
        ears[p["t"][ears[p["t"]].any(1)].ravel()] = True
        if ears.sum() == old_count:
            break
    p["j"][ears] = [28, 0, 0, 0]
    p["w"][ears] = [1, 0, 0, 0]

    # The low edge of the left trouser cuff must not follow a deeply bent knee.
    cuff = (joint == 27) & (y < .102)
    p["j"][cuff] = [28, 0, 0, 0]
    p["w"][cuff] = [1, 0, 0, 0]

    parts = []
    for i, mesh in enumerate(model.prims[:2]):
        triangles, verts = mesh["t"], mesh["v"].copy()
        if i == 0:
            triangles = triangles[keep[triangles].all(1)]
        else:
            pivots = pos[mesh["j"][:, 0]]
            verts = pivots + 1.1 * (verts - pivots)
        k, indices = np.unique(triangles.ravel(), return_inverse=True)
        parts.append(Part(mesh["name"], verts[k], mesh["n"][k], mesh["uv"][k],
                          indices.reshape(-1, 3), mesh["j"][k], mesh["w"][k], i))

    # Cool indigo striped cloth, plum skin, rusty darns; keep painted gradients and AO.
    r, g, b = raw.transpose(2, 0, 1)
    out = raw.copy()
    cloth = (r > b + 8) & (r > g + 2) & (g > b + 3)
    stripe = (r > g + 18) & (g < b + 3) & (r > b + 12)
    skin = (b > r + 3) & (r > g - 5) & (b > 90)
    out[cloth] = raw[cloth, :1] * [.46, .64, .76]
    out[stripe] = raw[stripe, :1] * [.39, .41, .65]
    out[skin] = raw[skin] * [1.055, .99, 1.055]
    y, x = np.mgrid[:1024, :1024]
    for cx, cy, radius in [(384, 796, 25), (566, 432, 26), (271, 518, 18)]:
        patch = ((x - cx)**2 + (y - cy)**2 < radius**2) & (b > r + 10)
        out[patch] = raw[patch, 2:3] * [1.53, .86, .55]
    for tx, ty in uv[teeth]:
        out[max(0, ty-4):ty+5, max(0, tx-4):tx+5] = [254, 220, 164]
    Image.fromarray(out.clip(0, 255).astype("uint8")).save(tmp / "dyed.png")
    mats = [Material(name, str(tmp / tex), str(tmp / "tex2.png"), str(tmp / "tex1.png"),
                     emissive=str(tmp / "tex3.png"))
            for name, tex in [("mariner", "dyed.png"), ("honey", "tex0.png")]]
    return parts, mats


# Material bands: top and bottom dyes, roughness and metalness.
PALETTE = [
    ("8e402b", "ffd46b", .4, .47),
    ("442039", "c06d47", .65, .15),
    ("a96c37", "fff0a5", .4, .36),
    ("192533", "468d93", .92, 0),
    ("311e40", "b34764", .95, 0),
    ("413150", "b199bf", .65, 0),
    ("493e55", "e3d0ad", .91, 0),
    ("3a2138", "643450", .95, 0),
    ("795070", "fac384", .8, 0),
    ("646975", "a8e0d9", .68, 0),
    ("977461", "ffedc0", .5, 0),
    ("141633", "35344a", .8, 0),
]


# BC7 cooking needs power-of-two dimensions. Keep each dye on its own 64-row band.
BANDS = 1 << (len(PALETTE) - 1).bit_length()


def hardware_material(tmp):
    tex = np.zeros((64 * BANDS, 128, 3))
    orm = tex.copy()
    y, x = np.mgrid[:64, :128]
    ramp = np.clip(1 - y / 60, 0, 1)[..., None]
    highlight = np.exp(-((x - 90) / 14)**2)[..., None]
    for i, (a, b, rough, metal) in enumerate(PALETTE):
        lo, hi = [V(list(bytes.fromhex(color))) for color in (a, b)]
        band = slice(i * 64, (i + 1) * 64)
        tex[band] = lo + (hi - lo) * ramp + highlight * (31 if metal else 8)
        orm[band] = [248, rough * 255, metal * 255]
    for name, arr in [("brass", tex), ("orm", orm)]:
        Image.fromarray(arr.clip(0, 255).astype("uint8")).save(tmp / (name + ".png"))
    return Material("tarnished brass", str(tmp / "brass.png"), orm=str(tmp / "orm.png"))


RADIUS = .322
MOUTH = V([0, .907, 0])


def equipment(grip):
    """One primitive per rank. The hat rides the head, feelers lag, the fist moves with the net."""
    layers = [[] for _ in range(5)]
    rank = 1
    bone = 6
    hat = q(-8, -8, -9)

    def add(shape, c):
        v = shape.v.copy()
        if bone == 58:
            # Compress the enamel insert only, leaving the mouth and fist circular.
            v[:, 1] -= .108 * np.clip((v[:, 1] - .27) / .256, 0, 1)
        elif bone in (6, 47):
            v = qrot(hat, v) + [.005, 1.024, .035]
        if bone == 58:
            v += grip
        n = geo.normals(v, shape.t)
        h = (v[:, 1] - v[:, 1].min()) / max(np.ptp(v[:, 1]), .0001)
        shade = np.clip(.24 + .38*h + .37*shape.n[:, 1] + .18*shape.n[:, 2], 0, 1)
        uv = np.stack([.5 + .417*shape.n[:, 0], (c + .92 - .81*shade) / BANDS], 1)
        layers[rank-1].append((v, n, uv, shape.t, np.full((len(v), 1), bone)))

    def ball(c, p, r, ax=(0, 0, 1), seg=6):
        add(geo.ball("", p, r, seg, 4, ax), c)

    def rod(c, p, r, seg=4, rings=5):
        if np.isscalar(r):
            r = [(0, r), (1, r)]
        add(geo.tube("", p, r, seg, rings, (.11, .45, .86)), c)

    def lat(c, p, prof, axis=(0, 1, 0), seg=20):
        add(geo.lathe("", prof, p, axis, seg), c)

    def tor(c, p, radius, r, axis=(0, 1, 0), seg=20, sides=4):
        profile = [(radius + r*cos(a), r*sin(a)) for a in np.linspace(pi, -pi, sides + 1)]
        lat(c, p, profile, axis, seg)

    # Pith helmet with a moth brooch and two feathery antennae.
    lat(3, [0, 0, 0], [(0, .174), (.108, .157), (.164, .116), (.182, .031),
                        (.237, .002), (.231, -.012), (0, .015)])
    lat(4, [0, 0, 0], [(.178, .077), (.187, .027), (.177, .025)])

    tor(0, [0, .002, 0], .233, .008)
    ball(0, [0, .174, 0], [.032, .018, .032])
    ball(0, [.035, .064, .188], [.051, .051, .014])
    ball(7, [.035, .064, .20], [.041, .041, .009])
    for sg in [1, -1]:
        ball(2, [.035+.018*sg, .069, .21], [.011, .005, .021], [sg*.65, .8, .04], 4)
        ball(2, [.035+sg*.012, .052, .209], [.008, .006, .013], [sg*.65, -.65, .05], 4)
    bone = 47
    for sg in (1, -1):
        p = V([[sg*.08, .119, .062], [sg*.111, .198, .063], [sg*.16, .254, .055],
               [sg*.229, .276, .045], [sg*.27, .27, .034]])
        p[:, 1] += sg*np.arange(5)*.007
        rod(1, p, [(0, .014), (.5, .01), (1, .004)])
        ball(0, p[0], .024, seg=4)
        ball(2, p[-1], .016, seg=4)
        for j in range(6):
            f = (j+1)/8
            v = geo.curve(p, 13)[j+6]
            l = .051*sin(pi*f)**.8
            rod(8, [v, v+[sg*.015, -l*.65, .006], v+[sg*.036, -l, .01]], [(0, .011), (.35, .013), (1, .001)], 3, 2)

    # Padded gauntlet and telescopic copper shaft.
    bone = 58
    ball(5, [0, 0, -.03], [.085, .096, .068])
    for i in [-1, 0, 1]:
        y = i*.054
        rod(5, [[.05, y, -.042], [.067, y, .023], [.043, y, .064], [-.012, y, .069], [-.037, y, .05]],
            [(0, .031), (.74, .032), (1, .014)], 6, 5)
    rod(5, [[-.043, .005, -.037], [-.066, .069, 0], [-.052, .078, .04], [.002, .055, .078]],
        [(0, .041), (.74, .037), (1, .017)], 6, 5)
    def pole(c, y, h, r):
        lat(c, [0, y, 0], [(r*.72, h), (r, h-.003), (r, .002), (r*.72, 0)], seg=6)
    rod(1, [[0, -.189, 0], [0, .716, 0]], .024, 8, 1)
    pole(4, -.157, .313, .033)
    for y in [-.156, .135, .235, .545]:
        pole(0, y, .026, .038)
    ball(0, [0, -.207, 0], .043)
    pole(3, .27, .266, .026)
    pole(0, .621, .096, .046)
    pole(2, .677, .018, .052)

    # Keep the smooth hoop outline, use triangular cross-sections on the thin net cords.
    C = MOUTH+[0, .108, 0]
    R = RADIUS
    def circ(a, r=R, z=0):
        return C+[r*sin(a), -r*cos(a), z]
    tor(0, C, R, .027, (0, 0, 1), 32, 5)
    for a in np.arange(12)*pi/6:
        rod(1, [circ(a+d) for d in [-.057, 0, .057]], .031, 5, 1)
    for sg in [-1, 1]:
        rod(0, [[0, .58, 0], [sg*.056, .683, 0], circ(.46*sg)], [(0, .021), (.6, .012), (1, .021)])
    def net(a, u):
        return circ(a, R*(1-u**1.5)**.63, -.51*u)+[.025*u, -.29*u**2, 0]
    for sg in [-1, 1]:
        for a in np.arange(8)*pi/4:
            rod(6, [net(a+sg*t*pi*.5, t) for t in np.linspace(0, 1, 11)], .0075, 3, 7)
    ball(4, net(0, 1), .033)

    def plume(c, points, width, up=(1, 0, 0)):
        """Flattened, curved moth wing with a wide shoulder and tapered tip."""
        radii = [(0, .15*width), (.46, width), (.73, .86*width), (1, .002)]
        add(geo.tube("", points, radii, 6, 7, up, flat=.26), c)

    # II. The enamel cap sprouts a gold-edged, swept-back pair of moth plumes.
    rank, bone = 2, 6
    tor(2, [0, .029, 0], .185, .005)
    for s in (-1, 1):
        base = V([.045*s, .138, -.014])
        tip = V([.16*s, .49, -.165])
        plume(4, [base, [.10*s, .312, -.064], tip], .084)
        rod(0, [base, [.058*s, .295, -.033], tip], [(0, .02), (.5, .015), (1, .006)], 5, 7)
        ball(2, [.132*s, .36, -.07], [.033, .052, .016])
        plume(8, [base, [.189*s, .237, -.125], [.247*s, .334, -.175]], .05)

    # III. Polished double bow and split gilt fins extend the hoop, not its hit point.
    rank, bone = 3, 58
    tor(2, C+[0, 0, .021], R, .009, (0, 0, 1), 32, 4)
    for a in np.arange(12)*pi/6:
        ball(2, circ(a, R, .029), .013, seg=4)
    for s in (-1, 1):
        pivot = circ(s*2.4)
        tip = C + [.315*s, .542, -.063]
        plume(0, [pivot, C+[.305*s, .381, -.02], tip], .081)
        plume(3, [pivot, C+[.207*s, .352, .02], C+[.207*s, .457, .01]], .048)
        rod(2, [pivot, C+[.266*s, .369, .009], tip], .012, 4, 6)
        ball(4, C+[.284*s, .394, .007], [.035, .05, .015])

    # IV. A pair of long hindwings on the jacket, with copper veins and eyespots.
    rank, bone = 4, 4
    for s in (-1, 1):
        root = [.055*s, .568, -.082]
        shoulder = [.264*s, .821, -.345]
        tip = [.347*s, 1.115, -.675]
        plume(3, [root, shoulder, tip], .172, (.79*s, -.48, .38))
        rod(0, [root, [.195*s, .784, -.20], tip], [(0, .026), (.52, .021), (1, .008)], 6, 7)
        plume(4, [root, [.262*s, .595, -.408], [.303*s, .657, -.694]], .115, (0, 1, 0))
        plume(8, [root, [.204*s, .451, -.308], [.215*s, .35, -.49]], .061, (0, 1, 0))
        normal = unit(V([.82*s, .15, .61]))
        spot = V([.295*s, .88, -.407]) + .042*normal
        ball(0, spot, [.106, .085, .017], normal, 8)
        ball(7, spot + .012*normal, [.078, .062, .014], normal, 8)
        ball(2, spot + .026*normal, [.042, .038, .012], normal)

    # V. A tall lunar fork crowns the net; curling feelers frame the helmet.
    rank, bone = 5, 58
    for s in (-1, 1):
        base = C + [.03*s, .305, 0]
        horn = [base, C+[.107*s, .446, .048], C+[.119*s, .558, .027], C+[.069*s, .699, 0]]
        rod(0, horn, [(0, .044), (.47, .034), (.79, .021), (1, .001)], 7, 10)
        rod(2, [v + [0, 0, .023] for v in horn[:3]], .014, 4, 6)
        plume(1, [base, C+[.195*s, .431, -.035], C+[.239*s, .59, -.047]], .043)
    ball(0, C+[0, .337, .008], [.072, .091, .048], seg=9)
    ball(3, C+[0, .34, .048], [.042, .061, .025], seg=9)
    ball(2, C+[0, .535, .027], [.067, .118, .064], seg=9)
    rod(0, [C+[0, .363, 0], C+[0, .52, .01]], .014, 6, 2)
    bone = 47
    for s in (-1, 1):
        path = [[.11*s, .11, 0], [.246*s, .18, -.043], [.338*s, .337, -.062],
                [.311*s, .449, -.05], [.255*s, .416, -.046]]
        rod(0, path, [(0, .04), (.64, .029), (1, .009)], 6, 12)
        ball(2, path[-1], .04, seg=8)
        plume(3, [path[0], [.27*s, .205, -.11], [.38*s, .253, -.095]], .065, (0, 1, 0))

    for level, chunks in enumerate(layers, 1):
        verts, normals, uv, tris, bones = zip(*chunks)
        offsets = np.cumsum([0] + list(map(len, verts)))
        name = "moonlight" if level == 1 else f"star{level}"
        yield Part(name, np.vstack(verts), np.vstack(normals), np.vstack(uv),
                   np.vstack([t + k for t, k in zip(tris, offsets)]), np.vstack(bones),
                   np.ones((offsets[-1], 1)), 2)

# Key columns: torso pitch/yaw, gaze, roll, pelvis y/z offset; shaft arc and depth;
# wrist offset from shoulder; free arm swing, stride (cm), feeler pitch, jaw opening.
REST = [14, -4, 8, -3, 0, 0, 40, -.03, .29, -.054, .175, -28, 7, -8, 6]
RAISED = [-15, -23, 10, 4, -.009, -.024, 19, .08, .225, .236, -.116, -75, 15, 8, 16]
CATCH = [42, -18, 16, 2, -.082, .104, -82, .53, .145, .029, .306, 92, 24, 24, 13]
BRACE = [24, -16, 7, -6, -.06, .05, -68, .68, .12, .08, .356, -55, 15, 6, 5]
WIDE = [-8, -32, 14, 8, -.015, -.05, 36, -.07, .226, .22, -.16, -78, 12, -14, 18]
SWEEP = [37, 31, 28, -7, -.069, .092, -72, .96, .04, -.006, .38, 66, 23, 10, 21]
FALL = [82, 8, 5, 21, -.119, .09, 75, -.12, .262, -.05, .12, -52, 9, 33, 32]

# The 22nd frame matches the original catch pose. Rebound takes eight frames.
KEYS = {
    "attack": [
        (0, REST),
        (6, [22, 6, 11, -7, -.033, -.03, 65, -.04, .29, -.118, .077, -46, 4, -16, 10]),
        (10, [0, -16, 15, -4, -.028, -.035, 53, .08, .278, .025, -.152, -62, 6, -8, 10]),
        (15, RAISED),
        (18, [13, -16, 14, 4, -.025, .044, -18, .22, .273, .223, .073, -44, 14, 18, 22]),
        (22, CATCH),
        (24, [49, -21, 16, 3, -.10, .132, -91, .53, .131, -.08, .326, 114, 24, 17, 23]),
        (27, [19, 0, 11, -7, -.047, .018, -43, .19, .294, -.056, .196, -15, 18, -9, 3]),
        (30, REST),
    ],
    "hit": [
        (0, REST),
        (1, [-12, -15, 24, 17, 0, 0, 63, -.14, .30, -.04, -.06, -52, 7, 28, 30]),
        (4, [22, 2, 3, -9, 0, 0, 31, .06, .27, -.096, .18, -18, 7, -24, 12]),
        (9, REST),
    ],
    "cast": [
        (0, REST),
        (7, [33, 11, 12, 12, -.094, -.05, 69, -.20, .26, -.075, -.18, -21, 6, -28, 4]),
        (11, [-4, -9, 2, -6, .008, .01, -10, .32, .215, .25, .16, -62, 10, 18, 14]),
        (14, BRACE), (18, BRACE),
        (23, [16, -6, 14, 2, -.05, .04, -50, .52, .143, .024, .30, -42, 12, -18, 8]),
        (32, REST),
    ],
    "ultimate": [
        (0, REST), (9, BRACE),
        (17, [26, 21, 34, -16, -.077, -.028, 72, -.11, .32, -.10, -.09, -39, 9, -22, 4]),
        (22, WIDE), (24, WIDE),
        (27, [10, -34, 3, 5, -.043, .021, -12, .22, .18, .30, .13, -18, 17, 6, 11]),
        (30, CATCH),
        (32, [45, -29, 7, -6, -.10, .10, -90, .34, .126, -.02, .34, 100, 25, 6, 17]),
        (39, [-6, 21, 33, -8, 0, 0, 58, .12, .34, .124, .05, -68, 9, -19, 4]),
        (42, [8, 25, 34, 9, -.04, .02, -3, .53, .24, .26, .124, 1, 17, 5, 16]),
        (45, SWEEP),
        (47, [39, 19, 15, 5, -.08, .11, -85, 1.1, .066, -.02, .36, 91, 22, 22, 26]),
        (52, WIDE), (54, WIDE), (58, RAISED),
        (68, [32, 8, 14, -8, -.063, .046, 68, .06, .301, -.13, .09, -9, 18, 7, 15]),
        (78, REST),
    ],
    "death": [
        (0, REST),
        (4, [-19, 7, 26, -24, -.02, -.02, 28, .20, .24, .246, .04, -102, 8, 44, 34]),
        (10, [7, -7, 11, 11, -.108, .013, 60, .21, .32, .056, .11, -68, 13, -30, 22]),
        (18, FALL),
        (22, [55, 9, 5, 18, -.088, .078, 70, -.16, .276, -.03, .14, -56, 9, 15, 31]),
        (28, FALL), (36, FALL),
    ],
    "victory": [
        (0, REST), (8, BRACE),
        (16, [-9, 24, 32, -9, .006, 0, 28, .24, .23, .25, .10, -112, 8, 21, 25]),
        (23, [2, 29, 38, -6, -.035, 0, 48, .31, .32, .15, .10, -85, 12, -17, 12]),
        (30, [-14, 21, 30, 7, .011, 0, 16, .35, .18, .305, .05, -120, 8, 26, 24]),
        (40, [6, 27, 38, -2, -.026, .03, 44, .15, .305, .13, .10, -60, 11, -21, 8]),
        (48, [31, 13, 23, 12, -.076, .06, 56, -.03, .33, -.09, .046, -31, 14, 16, 16]),
        (60, REST),
    ],
}


def frames(name):
    if name == "idle":
        wave = sin(np.linspace(0, 2*pi, 49))[:, None]
        return REST + wave * V([4, 3, 2, 3, -.014, .014, 6, .02, .016, -.025, .012, 8, 1, 4, -2])
    if name == "move":
        phase = np.linspace(0, 2*pi, 31)
        stride = cos(phase)[:, None]
        bob = sin(phase)[:, None]**2
        swing = V([3, -11, 5, 7, 0, 0, -10, .12, .02, -.019, .11, 27, 0, 13, 4])
        rise = V([-5, 0, 1, 1, .036, .017, 5, .08, 0, .03, -.02, 0, 0, -9, 0])
        return REST + stride*swing + bob*rise - V([0]*4 + [.04] + [0]*10)
    keys = KEYS[name]
    times = np.arange(keys[-1][0]+1)
    return np.stack([geo.interp(times, [(f, v[i]) for f, v in keys])
                     for i in range(len(REST))], axis=1)


def solve_chain(pos, T, R, index, start, target, pole, parent):
    """Rotate upper/lower segments around a pole; keep the end effector pinned."""
    a, b, c = pos[index:index+3]
    upper, lower = np.linalg.norm(b-a), np.linalg.norm(c-b)
    axis = unit(target-start)
    length = np.clip(np.linalg.norm(target-start), .055, upper+lower-.001)
    along = (length**2 + upper**2 - lower**2) / (2*length)
    bend = unit(pole - axis*(pole @ axis))
    elbow = start + axis*along + bend*np.sqrt(max(upper**2 - along**2, 0))
    first = qfromto(b-a, elbow-start)
    second = qfromto(c-b, target-elbow)
    R[index] = qmul(qinv(parent), first)
    R[index+1] = qmul(qinv(first), second)
    R[index+2] = qinv(second)
    T[index+2] = qrot(qinv(second), target-elbow)


def pose(name, frame, values, rest, pos):
    bend, turn, gaze, roll, dy, dz, arc, depth, dx, hy, hz, arm, step, feel, mouth = values
    T, R = (a.copy() for a in rest)
    offset = V([0, dy, dz])
    T[2] += offset
    T[3] += offset
    body = q(bend, turn, roll * .5)
    R[3] = body
    nod = -10 + np.clip((bend-20) * .18, 0, 5)
    blink = 0
    if name == "death":
        nod = np.interp(frame, [0, 4, 11, 18, 22, 28], [-10, -38, 12, 79, 49, 79])
        blink = min(1, frame / 4)
    elif name == "idle":
        blink = np.interp(frame, [0, 29, 32, 35, 48], [0, 0, 1, 0, 0])
    elif name == "hit":
        blink = np.interp(frame, [0, 1, 5], [0, 1, 0])
    R[6] = qmul(qinv(body), q(nod, gaze, roll))
    R[7] = q(.42*mouth - 2)
    R[47] = q(feel)
    R[9], R[12] = q(-33 + 91*blink), q(-26 + 84*blink)
    R[10], R[13] = q(z=-9), q(z=7)
    T[10, 1] += .009
    T[13, 1] += .006
    R[8], R[11] = q(-2, -13), q(-4, -8)

    for thigh, side in [(26, -1), (42, 1)]:
        shift = step / 100 * (.97 if side > 0 else -.35)
        lift = .003 * max(0, 1 - abs(frame-9.5) / 3) if name == "cast" else 0
        if name == "move":
            phase = frame*pi / 15
            shift = side * .109 * cos(phase)
            # Bare foot lifts; slipper scuffs the ground for longer.
            lift = max(0, -side*sin(phase))**2 * (.058 if side > 0 else .023)
        target = pos[thigh+2] + [0, lift, shift]
        solve_chain(pos, T, R, thigh, pos[thigh] + offset, target, V([-.16*side, 0, 1]), q())

    # Flare out the trailing arm through the downswing, rather than sweeping fingers
    # through the ground when the torso is crouched.
    flare = 21 - 67 * np.exp(-((arm - 33) / 44)**2)
    R[31] = qmul(qinv(body), q(arm, 18, flare))
    R[32], R[33] = q(-22, 0, 4), q(-23, -18, 12)
    shoulder = pos[3] + offset + qrot(body, pos[15]-pos[3])
    hand = shoulder + [dx, hy, hz]
    solve_chain(pos, T, R, 15, shoulder, hand, V([.32, -.9, -.6]), body)

    # Aim-space swivel. The shield turns the opening towards the incoming light.
    angle = np.deg2rad(arc)
    right, front = unit(V([1., 0, -1])), unit(V([1., 0, 1]))
    up = V([0, 1, 0])
    y = unit(right*sin(angle) + up*cos(angle) + depth*front)
    x = right*cos(angle) - up*sin(angle)
    z = np.cross(x, y)
    swivel = np.interp(arc, [-90, -58, -15, 20, 45], [-23, -23, -41, -51, -59])
    if name == "cast":
        swivel += np.interp(frame, [0, 10, 14, 18, 27, 32], [0, 10, 50, 50, 0, 0])
    phi = np.deg2rad(swivel)
    x, z = cos(phi)*x - sin(phi)*z, cos(phi)*z + sin(phi)*x
    T[58], R[58] = hand, qfrommat(np.stack([x, y, z], 1))
    return T, R


def animate(joints, pos):
    rest = glb.rest_local(joints)
    clips = {}
    hits = {"attack": [22], "cast": [14], "ultimate": [30, 45]}
    for name in ["idle", "move", *KEYS]:
        samples = frames(name)
        loop = name in ("idle", "move", "victory")
        clip = Clip((len(samples) - 1) / 30, loop, hits.get(name, []))
        if name == "ultimate":
            clip.section = (24, 54)
        T, R = map(np.stack, zip(*(pose(name, t, v, rest, pos) for t, v in enumerate(samples))))
        for i, joint in enumerate(joints):
            clip.tracks[joint.name] = dict(T=T[:, i], R=R[:, i])
        clips[name] = clip
    return clips


def main():
    model = glb.Model(OUT / "normal.glb")
    bind = model.globals()
    pos = V([bind[i][:3, 3] for i in range(58)])
    names = [node["name"] for node in model.nodes[:58]]
    joints = [Joint(name, names[model.parent[i]] if i else None, pos[i])
              for i, name in enumerate(names)]
    grip = pos[17]  # wrist in the bind pose; the animated grip lives under aim.
    joints.append(Joint("trap", "aim", grip))
    attach = {
        "netMouth": ("trap", grip + MOUTH),
        "muzzle": ("trap", grip + MOUTH),
        "hand": ("trap", grip),
        "head": ("head", (0, 1.207, .036)),
        "center": ("chest", (0, .55, 0)),
        "ground": ("root", (0, 0, 0)),
    }
    with TemporaryDirectory(prefix="moth-catcher-") as folder:
        tmp = Path(folder)
        parts, materials = tailor(model, tmp, pos)
        parts.extend(equipment(grip))
        materials.append(hardware_material(tmp))
        glb.write(str(OUT / "moth-catcher.glb"), joints, parts, materials, animate(joints, pos), attach)


if __name__ == "__main__":
    main()
