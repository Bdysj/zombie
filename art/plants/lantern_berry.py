"""Build Lantern Berry and its 30 fps cues: python -B art/plants/lantern_berry.py.

No DCC is needed. Positions are in metres (+Y up, +Z forward); only roots
and the lower leaf rosette stay fixed when the engine rotates aim.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import clip, cos, exp, pi, sin
from PIL import Image

ART = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ART / "pipeline"))
from artkit import glb

TARGET = ART / "out" / "plants" / "lantern-berry.glb"
X, Y, Z = np.eye(3)
TAU = 2 * pi
FACE = np.array([0, .465, .083])
FRUIT = np.array([0, 1.045, -.067])
VINE = [f"vine{i}" for i in range(13)]


def xyz(*components):
    return np.stack(np.broadcast_arrays(*components), -1)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# 4 x 4 atlas. Each tile gets four sRGB stops, roughness and metallicity.
PALETTE = [
    ("701130", "c61935", "fa3c20", "ff9526", .66, .02),
    ("874025", "ed8429", "ffc54c", "fff4ac", .39, .26),
    ("0b3a3b", "156652", "49ae55", "cfe86b", .48, .00),
    ("13462d", "338641", "74c54d", "cee875", .48, .00),
    ("b36c42", "f4c282", "ffecb5", "fff7ce", .73, .00),
    ("793c39", "411e32", "241428", "402132", .27, .12),
    ("fcab47", "fff7ab", "fff8db", "fffde3", .37, .00),
    ("d64845", "fb735b", "ff9665", "ffcd84", .63, .00),
    ("0a343b", "0c6a54", "24955f", "65c455", .42, .00),
    ("422234", "7f482e", "a96633", "d59745", .76, .00),
    ("622037", "a43027", "ed6527", "ffb638", .52, .08),
    ("e75320", "ff9f21", "ffde51", "fff79d", .40, .06),
    ("075145", "158058", "53b759", "aed95a", .45, .00),
    ("0a473e", "1d8656", "8ad95a", "e6e965", .45, .00),
    ("214a30", "549137", "a2cb4a", "e7eb77", .45, .00),
    ("45172e", "b72b31", "e55520", "ff9424", .61, .00)
]


def paint(folder):
    size = 256
    base = np.zeros((size * 4, size * 4, 3))
    orm, emit = np.zeros_like(base), np.zeros_like(base)
    y, u = np.mgrid[0:size, 0:size] / (size - 1)
    x = u * TAU
    for i, (*colors, rough, metal) in enumerate(PALETTE):
        ramp = np.array([list(bytes.fromhex(k)) for k in colors])
        col = xyz(*[np.interp(y, [0, .27, .67, 1], q) for q in ramp.T])
        glow = np.zeros_like(col)
        if i in (2, 3, 12, 13, 14):  # midrib and secondary veins on upper surface
            w = np.abs(sin(x))
            vein = exp(-(w / .05)**2) * .76
            for h in (.2, .39, .57, .72):
                vein += .46 * exp(-((y - h - .21*w**1.32) / .009)**2) * (1 - w**3)
            vein *= clip(6*y, 0, 1) * clip(10*(1-y), 0, 1) * (cos(x) > 0)
            col *= (.90 + .12*w**4 + .08*cos(x))[..., None]
            col += vein[..., None] * [146, 92, 34]
            glow = vein[..., None] * [98, 98, 10]
        elif i == 8:  # spiral round the stem
            stripe = exp(-sin((x + 8*y)*1.5)**2 / .026) * .54
            col += stripe[..., None] * [72, 70, 12]
        elif i == 0:  # a single vermilion lantern panel with a diamond motif
            a = (1 - cos(x)) * .5
            col *= (.72 + .28*a**.53)[..., None]
            col += (exp(-((y-.46)/.23)**2)*a)[..., None] * [9, 39, 2]
            for h in (.18, .79):
                b = h + (.05 if h < .5 else -.05)*a
                col += exp(-((y-b)/.008)**2)[..., None] * [30, 68, 19]
            for q, s, t in ((.5,.59,.09), (.5,.49,.026), (.5,.70,.025), (.27,.51,.022), (.73,.51,.022)):
                ink = clip((t - np.abs(u-q)*.63 - np.abs(y-s))*150, 0, 1)[..., None]
                col = col*(1-ink) + ink*[255, 215, 84]
                glow += ink * [255, 142, 22]
        elif i in (1, 6, 11):
            glow = col * [.67, .50, .20]
        row, column = divmod(i, 4)
        tile = np.s_[row*size:(row+1)*size, column*size:(column+1)*size]
        base[tile], orm[tile], emit[tile] = col, [255, rough*255, metal*255], glow

    def png(name, pixels):
        path = Path(folder) / (name + ".png")
        Image.fromarray(clip(pixels, 0, 255).astype(np.uint8)).save(path)
        return str(path)

    return glb.Material("orchard", png("base", base), orm=png("orm", orm), emissive=png("emit", emit))


def mesh(w, h):
    return np.meshgrid(np.linspace(0, TAU, w+1), np.linspace(0, 1, h+1))


def bez(points, t):
    a, b, c, d = np.asarray(points)
    t = np.asarray(t)[..., None]
    return a*(1-t)**3 + 3*b*t*(1-t)**2 + 3*c*t*t*(1-t) + d*t**3


def vine(center, rotation):
    """Anchor the stalk inside the calyx. Bow it behind the face even on the follow-through."""
    tip = center + glb.qrot(rotation, [0, -.26, 0])
    elbow = tip - [.16, .185, .20 + .56*max(center[2], 0)]
    return bez([[0, .11, -.07], [-.23, .36, -.33], elbow, tip], np.linspace(0, 1, len(VINE)))


REST_STEM = vine(FRUIT, glb.qeuler())


def make_rig():
    joints = [glb.Joint("root", None, (0, 0, 0)), glb.Joint("aim", "root", (0, 0, 0)),
              glb.Joint("face", "aim", FACE), glb.Joint("fruit", "aim", FRUIT)]
    for s in (-1, 1):
        joints.extend([glb.Joint(f"arm{s}", "face", FACE + [s*.09, -.16, -.04]),
                       glb.Joint(f"eye{s}", "face", FACE + [s*.092, .002, .222]),
                       glb.Joint(f"ear{s}", "face", FACE + [s*.015, .163, .013])])
    joints.extend(glb.Joint(key, "aim", pos) for key, pos in zip(VINE, REST_STEM))
    return joints


def normals(surface):
    du = np.gradient(surface, axis=1)
    du[:, 0] = du[:, -1] = (surface[:, 1] - surface[:, -2]) * .5
    return unit(np.cross(du, np.gradient(surface, axis=0)))


def sculpture(joints):
    """Closed cross-sections give the leaves thickness, even seen from below."""
    bones = {j.name: i for i, j in enumerate(joints)}
    parts = []

    def grid(surface, tile, joint, shading=None):
        h, w = surface.shape[:2]
        p = surface.reshape(-1, 3)
        k = np.arange(len(p)).reshape(h, w)[:-1, :-1].flatten()
        tri = np.vstack([xyz(k, k+1, k+w), xyz(k+w, k+1, k+w+1)])
        n = normals(surface) if shading is None else shading
        uv = xyz(*np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, h)))
        uv = (uv.reshape(-1, 2)*.984 + .008 + [tile%4, tile//4]) / 4
        ids = np.zeros((len(p), 2), int)
        weights = np.zeros((len(p), 2))
        if isinstance(joint, str):
            ids[:, 0] = bones[joint]
            weights[:, 0] = 1
        else:
            # Each pair of stalk rings shares a midpoint for smooth skinning.
            q = np.linspace(0, len(joint)-1, h).repeat(w)
            left = np.minimum(q.astype(int), len(joint)-2)
            ids = np.array([bones[j] for j in joint])[xyz(left, left+1)]
            weights = xyz(1-q+left, q-left)
        parts.append(glb.Part("bud", p, n.reshape(-1, 3), uv, tri, ids, weights))

    def oval(c, radii, tile, joint, ang=(0,0,0), w=14, h=8):
        a, t = mesh(w, h)
        v = (t-.5) * (pi-.003)
        p = xyz(cos(v)*sin(a), sin(v), cos(v)*cos(a)) * radii
        grid(c + glb.qrot(glb.qeuler(*ang), p), tile, joint)

    def frame(points, axis):
        tangent = unit(np.gradient(points, axis=0))
        up = unit(np.cross(axis, tangent))
        return unit(np.cross(tangent, up))[:, None], up[:, None]

    def sweep(p, radius, tile, joint, sides, axis):
        a, _ = mesh(sides, len(p)-1)
        right, up = frame(p, axis)
        offset = xyz(sin(a))*right + xyz(cos(a))*up
        grid(p[:, None] + offset*np.asarray(radius).reshape(-1, 1, 1), tile, joint)

    def leaf(points, width, tile, joint, side, thick=.028, bend=.038, steps=(8,6)):
        a, t = mesh(*steps)
        p = bez(points, t[:, 0])
        right, up = frame(p, side)
        taper = (sin(pi*t)*.997 + .003)**.67 * (1.1-.32*t)
        ridge = thick*cos(a) - bend*np.abs(sin(a))**1.35
        offset = right*xyz(width*sin(a)) + up*xyz(ridge)
        grid(p[:, None] + offset*xyz(taper), tile, joint)

    def radial(c, angle, points, width, tile, joint, **kwargs):
        a = np.deg2rad(angle)
        forward, side = xyz(sin(a), 0, cos(a)), xyz(-cos(a), 0, sin(a))
        leaf([c+forward*d+Y*h for d, h in points], width, tile, joint, side, **kwargs)

    # Seven alternating blades above the taproots.
    for i in range(7):
        angle = i*360/7 + 12
        d = 1 + .10*sin(i*2.2)
        radial(np.zeros(3), angle, [(.02,.087), (.25,.32*d), (.38,.07), (.556*d,.038)],
               .163, 3 if i%2 else 12, "root", thick=.043, bend=.053, steps=(12,9))
        a = np.deg2rad(angle + 24)
        r = xyz(sin(a), 0, cos(a))
        t = np.linspace(0, 1, 7)
        root = bez([Y*.09, Y*.115+r*.16, Y*.031+r*.32, Y*.008+r*.404], t)
        sweep(root, np.interp(t, [0, 1/3, 2/3, 1], [.082,.056,.038,.005]), 9, "root", 6, Y)
    oval([0,.135,0], [.17,.135,.165], 8, "root")
    oval(FACE-[0,.158,.07], [.149,.18,.124], 8, "face")
    for a in range(0, 360, 60):
        radial(FACE-[0,.115,.04], a, [(.023,.01), (.143,-.013), (.20,-.063), (.233,-.174)],
               .099, 14, "face", thick=.019, bend=.033)

    # Hood, cream face and the scalloped gold edge.
    oval(FACE-[0,0,.017], [.262,.249,.21], 2, "face", w=24, h=14)
    oval(FACE+[0,-.006,.078], [.216,.195,.162], 4, "face", w=24, h=14)
    a, t = mesh(6, 36)
    v = -t*TAU
    by = .186*cos(v) - .007 - .048*exp(-(sin(v)/.34)**2)*clip(cos(v), 0, 1)
    grid(FACE + xyz((.205+.018*sin(a))*sin(v), by+.018*cos(v)*sin(a), .135+.018*cos(a)), 1, "face")
    for s in (-1, 1):
        arm, eye, ear = f"arm{s}", f"eye{s}", f"ear{s}"
        p = FACE + [s*.085,-.165,-.038]
        leaf([p, p+[s*.143,-.03,.035], p+[s*.26,.02,.08], p+[s*.328,.145,.154]],
             .091, 13, arm, [.1,-s*.88,.44], thick=.039, bend=.044, steps=(12,8))
        ec = joints[bones[eye]].pos
        oval(ec, [.045,.061,.033], 5, eye, (0,s*19,-s*6), 16, 10)
        oval(ec+[-.008,.022,.030+s*.003], [.014,.015,.009], 6, eye, w=8, h=5)
        oval(ec+[.012,-.019,.030-s*.003], [.006,.006,.0045], 1, eye, w=6, h=4)
        oval(FACE+[s*.126,-.059,.198], [.034,.018,.010], 7, "face", (13,s*32,0), 10, 5)
        leaf([joints[bones[ear]].pos, FACE+[s*.05,.27,.022], FACE+[s*.19,.26,-.05], FACE+[s*.27,.205,-.119]],
             .067, 13, ear, Z*s, thick=.022, bend=.027, steps=(12,8))
    oval(FACE+[0,.14,.161], [.026,.037,.023], 1, "face", w=10, h=5)

    def lamp(a, t):
        r = .321*(sin(pi*t)+.025)**.56 * (.73+.50*t) * (1-.091*cos(9*a))
        return FRUIT + xyz(r*sin(a), (t-.5)*.628, r*cos(a))

    # Share normals across the nine UV seams so each painted panel can repeat.
    surface = lamp(*mesh(9*8, 18))
    shading = normals(surface)
    for i in range(9):
        panel = slice(8*i, 8*i+9)
        grid(surface[:, panel], 0, "fruit", shading[:, panel])
        t = np.linspace(.035, .961, 15)
        a = i*TAU/9
        rib = lamp(a, t) + xyz(sin(a), 0, cos(a))*.009
        sweep(rib, .005+.007*sin(pi*t)**.64, 1, "fruit", 5, xyz(cos(a), 0, -sin(a)))
        radial(FRUIT, i*40, [(.016,-.288), (.105,-.372), (.19,-.29), (.254,-.198)],
               .064, 14, "fruit", thick=.023, bend=.024)
        radial(FRUIT, i*40+16, [(.036,.25), (.142,.27), (.117,.348), (.173,.38+.024*cos(a*3))],
               .064, 1, "fruit", thick=.021, bend=.015)
    oval(FRUIT+[0,.283,0], [.129,.034,.129], 10, "fruit", w=20, h=7)
    oval(FRUIT+[0,.303,0], [.098,.012,.098], 11, "fruit", w=20, h=7)
    a, t = mesh(24, 2)
    r = .111-.038*t
    grid(FRUIT + xyz(r*sin(a), .328-.031*t, r*cos(a)), 10, "fruit")
    a, t = mesh(6, 24)
    r = .118 + .019*cos(a)
    grid(FRUIT + xyz(r*sin(-t*TAU), .327+.019*sin(a), r*cos(-t*TAU)), 1, "fruit")
    stem = np.linspace(0, 1, 2*len(VINE)-1)
    points = np.stack([np.interp(stem, stem[::2], p) for p in REST_STEM.T], axis=1)
    sweep(points, .091-.031*stem, 8, VINE, 10, X)

    def finish(name):
        # Keep each tier in its own primitive on the same skin and atlas.
        def join(field):
            return np.concatenate([getattr(p, field) for p in parts])

        offsets = np.cumsum([0] + [len(p.verts) for p in parts])
        tris = np.concatenate([p.tris+offset for p, offset in zip(parts, offsets)])
        tier = glb.Part(name, join("verts"), join("normals"), join("uvs"), tris, join("joints"), join("weights"))
        parts.clear()
        return tier

    tiers = [finish("lantern")]

    # Two pairs of jade sepals turn out from under the lantern.
    for s in (-1, 1):
        radial(FRUIT, s*97, [(.10,-.27), (.31,-.33), (.48,-.22), (.545,.054)],
               .142, 13, "fruit", thick=.041, bend=.056, steps=(12,9))
        radial(FRUIT, s*137, [(.09,-.28), (.30,-.34), (.431,-.24), (.484,-.12)],
               .116, 3, "fruit", thick=.033, bend=.048, steps=(12,9))
    tiers.append(finish("star2"))

    # A second fan grows from the root. The two wider blades cradle gold seeds.
    for s in (-1, 1):
        radial(np.zeros(3), s*111, [(.078,.10), (.34,.16), (.36,.51), (.606,.663)],
               .168, 12, "root", thick=.047, bend=.054, steps=(12,9))
        radial(np.zeros(3), s*157, [(.05,.127), (.37,.14), (.49,.41), (.64,.55)],
               .142, 14, "root", thick=.037, bend=.051, steps=(12,9))
        oval([s*.393,.443,-.123], [.053,.083,.049], 1, "root", (0,0,-s*31), 8, 5)
    tiers.append(finish("star3"))

    # A flare of curved petals surrounds, but never extends over, the firing axis.
    for angle, reach, height in ((-101,.468,.45), (101,.468,.45), (-41,.42,.36), (41,.42,.36), (180,.21,.37)):
        radial(FRUIT, angle, [(.105,.264), (.19,.37), (reach*.9,.218), (reach,height)],
               .126, 11, "fruit", thick=.043, bend=.052, steps=(10,8))
    for s in (-1, 1):
        radial(FRUIT, s*81, [(.134,.228), (.223,.307), (.366,.219), (.405,.373)],
               .084, 15, "fruit", thick=.031, bend=.039)
    tiers.append(finish("star4"))

    # A tilted solar halo with five flame-shaped rays follows the fruit on the lash.
    # Its lower arc passes behind the sepals; the nozzle remains open.
    center = FRUIT + [0, -.09, -.012]
    across = glb.qrot(glb.qeuler(y=-34), X)
    normal = np.cross(across, Y)
    a, t = mesh(8, 48)
    ray = xyz(cos(TAU*t))*across + xyz(sin(TAU*t))*Y
    grid(center + ray*xyz(.526 + .032*cos(a)) + xyz(-.031*sin(a))*normal, 1, "fruit")
    for angle in (-84, -51, 0, 51, 84):
        theta = np.deg2rad(angle)
        direction = sin(theta)*across + cos(theta)*Y
        tangent = cos(theta)*across - sin(theta)*Y
        length = .57 if angle == 0 else .684
        leaf([center + .484*direction, center + (length-.085)*direction + .034*tangent,
              center + (length-.046)*direction - .034*tangent, center + length*direction],
             .069, 11, "fruit", tangent, thick=.032, bend=.03)
    tiers.append(finish("star5"))
    return tiers


# Keys: frame, fruit y/z, pitch, stretch, face lift/nod, arm drop, sideways arc (m).
READY = (1.01, -.117, 9, 1, 0, 0, 0, 0)
CHARGED = (1.045, -.22, -14, .93, -.052, -11, -27, -.18)
KEYS = {
    "deploy": [
        (0, .72, -.43, -45, .88, -.08, 16, 19, 0),
        (5, .69, -.47, -54, .86, -.09, 20, 22, 0),
        (10, 1.18, -.12, -8, 1.11, .044, -10, -32, 0),
        (14, .94, .04, 23, .91, -.065, 10, 16, 0),
        (19, 1.06, -.16, 2, 1.04, .015, -4, -9, 0),
        (24, *READY),
    ],
    "attack": [
        (0, *READY),
        (3, 1.09, .006, 15, 1.02, .01, -3, 5, 0),
        (9, .80, -.56, -39, .87, -.075, -10, -25, 0),
        (11, .825, -.585, -43, .88, -.07, -9, -28, 0),
        (13, 1.176, -.286, -18, 1.11, -.019, -3, -12, 0),
        (15, 1.055, .316, 44, 1.025, -.085, 8, 26, 0),
        (18, .883, .68, 75, .89, -.099, 10, 40, 0),
        (21, .94, .60, 56, .965, -.048, 5, 18, 0),
        (26, 1.103, -.13, -2, 1.033, .021, -5, -8, 0),
        (30, *READY),
    ],
    "hit": [
        (0, *READY),
        (1, .915, -.30, -20, .87, -.079, -21, -24, -.084),
        (3, .971, -.25, -8, .94, -.033, -13, -12, -.042),
        (5, 1.058, -.059, 21, 1.05, .018, 6, 11, .025),
        (9, *READY),
    ],
    "cast": [  # swing wide, then spring straight up with a heavy ember
        (0, *READY),
        (5, 1.08, -.09, 23, 1.06, .015, 7, 12, .14),
        (11, .81, -.39, -31, .91, -.078, -11, -29, -.31),
        (13, .79, -.43, -38, .86, -.088, -17, -39, -.34),
        (16, 1.235, .094, 23, 1.14, .045, -15, -47, 0),
        (20, 1.20, .165, 29, 1.07, .024, -11, -40, .036),
        (25, .951, .10, 44, .92, -.069, 12, 21, .12),
        (30, 1.065, -.18, 0, 1.04, .013, -5, -9, -.035),
        (34, *READY),
    ],
    "ultimate": [  # wind up, sweep a three-shot fan, then bow under its weight
        (0, *READY),
        (6, .89, -.16, 33, .88, -.077, 15, 21, .13),
        (15, 1.27, -.08, -4, 1.10, .05, -15, -41, .07),
        (21, 1.13, -.19, -7, 1.01, .01, -10, -34, -.16),
        (24, *CHARGED),
        (27, 1.21, .12, 28, 1.11, .035, -9, -44, -.27),
        (30, 1.06, .14, 41, .94, -.053, 6, 2, -.215),
        (34, 1.01, -.205, -16, .88, -.072, -7, -21, -.052),
        (37, 1.285, .175, 14, 1.13, .041, -15, -42, 0),
        (40, 1.066, .13, 36, .92, -.052, 5, 6, .06),
        (44, 1.03, -.22, -17, .89, -.052, -8, -19, .21),
        (47, 1.21, .12, 28, 1.11, .035, -9, -44, .27),
        (50, 1.08, .09, 34, .94, -.051, 8, 3, .19),
        (54, *CHARGED),
        (60, .807, -.45, -43, .86, -.087, -7, 16, -.12),
        (66, 1.17, -.014, 17, 1.10, .04, -14, -21, .048),
        (71, .979, .04, 26, .95, -.046, 11, 9, .02),
        (78, *READY),
    ],
    "death": [  # eyes extinguish; the lantern wilts and rolls onto the soil
        (0, *READY),
        (3, .94, -.27, -21, .86, -.08, -19, 12, -.08),
        (6, .77, -.47, -50, .90, -.089, 15, 20, -.17),
        (13, .405, -.55, -109, .91, -.10, 29, 26, -.30),
        (17, .52, -.52, -90, 1.02, -.078, 21, 22, -.32),
        (22, .40, -.51, -118, .94, -.105, 30, 27, -.385),
        (28, .393, -.49, -110, .95, -.11, 31, 27, -.40),
        (36, .393, -.49, -110, .95, -.11, 31, 27, -.40),
    ],
}
HITS = {"attack": [15], "cast": [16], "ultimate": [27, 37, 47]}
BLINKS = {"idle": [44], "attack": [10], "hit": [1], "cast": [12], "ultimate": [7, 59], "victory": [6, 36]}


def interpolate(keys, frame):
    right = np.clip(np.searchsorted(keys[:, 0], frame), 1, len(keys)-1)
    a, b = keys[right-1], keys[right]
    t = clip((frame-a[0])/(b[0]-a[0]), 0, 1)
    return a[1:] + (b[1:] - a[1:]) * t*t*(3-2*t)


def pose(name, frame):
    if name == "idle":
        breath = sin(TAU*frame/66)
        return np.array(READY) + breath*np.array([.032, .038, 4, .017, .016, -2, 7, .018])
    if name == "victory":
        # A double cheer: raise a different leaf on each beat.
        sway = sin(TAU*frame/60)
        jump = sway**2
        return np.array(READY) + np.array([.185*jump, .083*jump, -12*jump, .064*jump,
                                           .052*jump, -15*jump, -38*jump, .265*sway])
    return interpolate(np.asarray(KEYS[name]), frame)


def make_clip(name, length):
    tracks = {}

    def key(joint, **channels):
        track = tracks.setdefault(joint, {})
        for channel, value in channels.items():
            track.setdefault(channel, []).append(value)

    rest_dirs = np.gradient(REST_STEM, axis=0)
    for frame in range(length+1):
        y, z, pitch, stretch, lift, nod, arm, sway = pose(name, frame)
        blink = 1 - sum(.91*exp(-((frame-f)/.8)**2) for f in BLINKS.get(name, ()))
        if name == "deploy":
            scale, blink = interpolate(np.array([(0,.035,.08), (5,.27,.08), (10,1.03,.12),
                                                 (14,.96,.97), (19,1,1)]), frame)
            key("root", S=[scale]*3)
        elif name == "death":
            scale, blink = interpolate(np.array([(0,1,1), (3,1,.075), (28,1,.075), (36,.035,.075)]), frame)
            key("root", S=[scale]*3)

        c = np.array([sway, y, z])
        rotation = glb.qeuler(pitch, 0, -sway*55)
        key("fruit", T=c, R=rotation, S=[stretch**-.42, stretch, stretch**-.42])
        key("face", T=FACE+[0,lift,-lift*.3], R=glb.qeuler(nod-6, -19+sway*31, 2-sway*30))
        # The hood tips drag behind the face by two frames, including at loop boundaries.
        lag = frame-2
        if name == "ultimate" and frame in (24, 25):
            lag += 30
        elif name in ("idle", "victory"):
            lag %= length
        delayed = pose(name, max(lag, 0))[5]
        flutter = (nod-delayed) * min(1, (length-frame)/2) if name not in ("idle", "victory") else nod-delayed
        for s in (-1, 1):
            key(f"eye{s}", S=[1, blink, 1])
            key(f"arm{s}", R=glb.qeuler(0, arm*.44*s, -s*arm + 53*sway))
            key(f"ear{s}", R=glb.qeuler(-flutter*.6, 0, s*flutter*.65))
        points = vine(c, rotation)
        for joint, pos, old, new in zip(VINE, points, rest_dirs, np.gradient(points, axis=0)):
            key(joint, T=pos, R=glb.qfromto(old, new))

    return glb.Clip(length/glb.FPS, loop=name in ("idle", "victory"), hits=HITS.get(name, []),
                    section=(24,54) if name == "ultimate" else None, tracks=tracks)


def main():
    joints = make_rig()
    tiers = sculpture(joints)
    lengths = {"idle": 66, **{name: keys[-1][0] for name, keys in KEYS.items()}, "victory": 60}
    clips = {name: make_clip(name, n) for name, n in lengths.items()}
    attach = {
        "muzzle": ("fruit", FRUIT + [0,.37,0]),
        "hand": ("arm-1", FACE + [-.382,-.065,.09]),
        "head": ("face", FACE + [0,.25,0]),
        "center": ("face", FACE),
        "ground": ("root", [0,0,0]),
    }
    with TemporaryDirectory(prefix="lantern-") as folder:
        glb.write(str(TARGET), joints, tiers, [paint(folder)], clips, attach)


if __name__ == "__main__":
    main()
