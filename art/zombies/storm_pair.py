"""Two skinned night performers: a kettledrum guard and a crescent reaper.
Run with Python, numpy and Pillow. The shipped sleepwalker contributes only its face.
Rig offsets are metres, +Z forward. Keys and cues use 30 fps.
"""
import io
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from numpy import array as V, sin, cos, pi, radians
from PIL import Image

ART = Path(__file__).resolve().parents[1]
OUT = ART / "out" / "zombies"
sys.path.insert(0, str(ART / "pipeline"))
from artkit import glb, geo
from artkit.glb import Joint, Part, Material, Clip, qrot, qeuler as q, qfromto, qfrommat


def unit(v):
    return v / np.linalg.norm(v)


GOLD, BRASS, LIGHT, RED, CRIMSON, INK, CREAM, LEATHER = range(8)
JADE, TEAL, NIGHT, SILVER, MINT, PLUM, SKIN, WINE = range(8, 16)
DYES = [
    ("8c4228", "ffd371", .4, .48), ("482637", "c57339", .54, .28),
    ("be793c", "fff2a6", .34, .50), ("881a34", "ff593b", .67, .08),
    ("471836", "cb3445", .90, 0), ("181730", "484469", .91, 0),
    ("97674f", "fff0bf", .77, 0), ("241b34", "764043", .59, .09),
    ("205561", "73c9b0", .54, .12), ("0e3347", "308b89", .94, 0),
    ("101729", "2a5060", .89, 0), ("738f97", "fff7d9", .3, .52),
    ("46777a", "c4ffd6", .44, .17), ("302037", "794162", .79, 0),
    ("524064", "c8afc6", .63, 0), ("531d3d", "dc5551", .48, .1),
]


def palette(tmp):
    base = np.empty((1024, 128, 3))
    orm = np.empty_like(base)
    y, x = np.mgrid[:64, :128]
    grad = np.clip((63-y)/60, 0, 1)[..., None]
    edge = np.exp(-((x-91)/12)**2)[..., None]
    for i, (dark, bright, rough, metal) in enumerate(DYES):
        lo, hi = [V(list(bytes.fromhex(c))) for c in (dark, bright)]
        band = slice(i*64, (i+1)*64)
        base[band] = lo + (hi-lo)*grad + (8+64*metal)*edge
        orm[band] = [249, 255*rough, 255*metal]
    for name, arr in [("dye", base), ("orm", orm)]:
        Image.fromarray(arr.clip(0, 255).astype("uint8")).save(tmp / (name+".png"))
    return Material("brocade", str(tmp/"dye.png"), orm=str(tmp/"orm.png"), double_sided=True)


def puppet(model, tmp, drum):
    """Retain socket, lid, jaw and eye weights; redirect dropped neck/tongue influences."""
    bind = model.globals()
    joints = [Joint("root", None, (0, 0, 0)), Joint("aim", "root", (0, 0, 0)),
              Joint("hips", "root", (0, .36, 0)), Joint("coat", "aim", (0, .37, 0)),
              Joint("cape", "aim", (0, .67, -.03)), Joint("collar", "coat", (0, .67, 0))]
    for i in range(6, 14):
        name = "headPivot" if i == 6 else model.nodes[i]["name"]
        joints.append(Joint(name, "aim" if i == 6 else "headPivot", bind[i][:3, 3]))
    joints.append(Joint("crest", "headPivot", (0, 1.08, 0)))
    for sign, side in [(1, "L"), (-1, "R")]:
        for bone, x, y, z in [("arm", .152, .648, 0), ("sleeve", .22, .49, .04), ("grip", .29, .57, .23),
                              ("leg", .08, .36, 0), ("boot", .104, 0, .01)]:
            parent = "root" if bone in ("leg", "boot") else "aim"
            joints.append(Joint(f"{bone}.{side}", parent, (sign*x, y, z)))
    if drum:
        joints.append(Joint("drum", "aim", (0, .44, .382)))

    raw = np.asarray(Image.open(io.BytesIO(model.image(0))).convert("RGB"), float)
    for i in range(4):
        (tmp/f"face{i}.png").write_bytes(model.image(i))
    colored = raw * ([1.07, .98, 1.0] if drum else [.87, 1.02, 1.07])
    parts = []
    for i, p in enumerate(model.prims[:2]):
        keep = np.isin(p["j"][:, 0], np.arange(6, 14))
        tris = p["t"][keep[p["t"]].all(1)]
        idx, tri = np.unique(tris.ravel(), return_inverse=True)
        j, v, uv = p["j"][idx], p["v"][idx], p["uv"][idx]
        j[j == 50] = 7
        j[(j < 6) | (j > 13)] = 6
        if i == 0:
            tex = np.clip((uv*1024).astype(int), 0, 1023)
            r, g, b = raw[tex[:, 1], tex[:, 0]].T
            x, y, z = v.T
            teeth = (abs(x)<.06) & (y>.79) & (y<.85) & (z>.16) & (r>g) & (g>b+10)
            y[teeth] = .832 + (y[teeth]-.832)*1.75
            z[teeth] += .014
            for tx, ty in tex[teeth]:
                colored[max(0,ty-4):ty+5, max(0,tx-4):tx+5] = [245, 219, 173]
            v[:, 0] *= 1.07 if drum else .96
            v[:, 2] -= (.03 if drum else .005) * np.clip((v[:, 2]-.244)/.055, 0, 1)
        else:
            pivots = np.stack([bind[b][:3, 3] for b in j[:, 0]])
            v = pivots + 1.09*(v-pivots)
            v[:, 0] *= 1.07 if drum else .96
        # Merge weights when the old neck and head had influenced the same vertex.
        combined = np.zeros((len(idx), 8))
        np.add.at(combined, (np.arange(len(idx))[:, None], j-6), p["w"][idx])
        channels = np.broadcast_to(np.arange(6, 14), combined.shape)
        parts.append(Part("mask", v, p["n"][idx], uv, tri.reshape(-1, 3), channels, combined, i))
    Image.fromarray(colored.clip(0, 255).astype("uint8")).save(tmp/"clay.png")
    mats = [Material(name, str(tmp/tex), str(tmp/"face2.png"), str(tmp/"face1.png"),
                     emissive=str(tmp/"face3.png"))
            for name, tex in [("clay", "clay.png"), ("amber", "face0.png")]]
    return joints, parts, mats + [palette(tmp)]


class Costume:
    """All the equipment uses a single atlas. Group by star level, not by decoration."""
    def __init__(self, joints):
        self.ids = {j.name: i for i, j in enumerate(joints)}
        self.bind = V([j.pos for j in joints])
        self.layers = [[] for _ in range(5)]
        self.on("coat")

    def on(self, name, rank=1):
        self.bone, self.rank = self.ids[name], rank

    def mesh(self, c, v, t, n=None):
        if n is None:
            n = geo.normals(v, t)
        h = (v[:, 1] - v[:, 1].min()) / max(np.ptp(v[:, 1]), .0001)
        light = np.clip(.23 + .43*h + .31*n[:, 1] + .17*n[:, 2], 0, 1)
        uv = np.stack([.5 + .42*n[:, 0], (c + .93 - .85*light)/16], 1)
        bones = np.full((len(v), 1), self.bone)
        self.layers[self.rank-1].append((v+self.bind[self.bone], n, uv, t, bones))

    def shape(self, c, s):
        self.mesh(c, s.v, s.t, s.n)

    def ball(self, c, p, r, seg=9, axis=(0, 0, 1)):
        self.shape(c, geo.ball("", p, r, seg, 4 if seg < 9 else 6, axis))

    def rod(self, c, pts, r, seg=5, rings=4):
        if np.isscalar(r):
            r = [(0, r), (1, r)]
        self.shape(c, geo.tube("", pts, r, seg, rings, (.11, .45, .86)))

    def lathe(self, c, p, profile, seg=20, axis=(0, 1, 0)):
        self.shape(c, geo.lathe("", profile, p, axis, seg))

    def band(self, c, y, r, w, seg=16, p=(0, 0, 0)):
        self.lathe(c, V(p)+[0, y, 0], [(r*.86, w), (r, w*.76), (r, -w*.76), (r*.86, -w)], seg)

    def plume(self, c, pts, width, up=(1, 0, 0), flat=.31):
        curve = [(0, width*.18), (.42, width), (.72, width*.81), (1, .002)]
        self.shape(c, geo.tube("", pts, curve, 6, 8, up, flat=flat))

    def grid(self, c, rows):
        v = V(rows)
        w = v.shape[1]
        k = (w*np.arange(len(rows)-1)[:, None] + np.arange(w-1)).ravel()
        t = np.vstack([np.stack([k, k+1, k+w], 1), np.stack([k+w, k+1, k+w+1], 1)])
        self.mesh(c, v.reshape(-1, 3), t)

    def parts(self):
        for rank, layer in enumerate(self.layers, 1):
            v, n, uv, tris, j = zip(*layer)
            offsets = np.cumsum([0] + list(map(len, v)))
            name = "uniform" if rank == 1 else f"star{rank}"
            yield Part(name, np.vstack(v), np.vstack(n), np.vstack(uv),
                       np.vstack([t+k for t,k in zip(tris, offsets)]), np.vstack(j),
                       np.ones((offsets[-1], 1)), 2)


def uniform(m, drum):
    coat, edge, pants = (CRIMSON, GOLD, INK) if drum else (NIGHT, JADE, NIGHT)
    radius = .19 if drum else .154
    m.on("coat")
    m.lathe(coat, [0, 0, 0], [(0, .37), (.119, .342), (radius, .282),
                              (radius*.97, .183), (radius*1.08, .08), (radius, -.035), (0, -.027)])
    m.band(LEATHER, .065, radius*1.09, .035)
    m.band(edge, .035, radius*1.07, .009)
    m.lathe(INK if drum else TEAL, [0, .32, 0], [(0, .081), (.119, .063), (.157, .018), (.16, -.026), (0, -.065)])
    for side, s in [("L", 1), ("R", -1)]:
        m.on("coat")
        m.rod(edge, [[.113*s, .307, .114], [.055*s, .221, radius], [.01*s, .128, radius*1.07]], .012)
        m.ball(INK if drum else TEAL, [.154*s, .286, -.006], [.097, .068, .107], 12)
        m.band(edge, .288, .103, .012, 12, [.154*s, 0, -.006])
        if drum:
            # Gold bullion fringe on the epaulettes.
            for a in np.linspace(-1.28, 1.28, 7):
                root = V([s*(.154+.099*cos(a)), .283, .099*sin(a)])
                m.rod(GOLD, [root, root+[s*.018, -.073, .011*sin(a)]], .009, 4, 1)
                m.ball(LIGHT, root, .013, 4)
        m.on("leg."+side)
        m.lathe(pants, [0, 0, 0], [(0, .239), (.069, .219), (.077, .107), (.09, .03), (.072, -.021), (0, -.036)], 12)
        m.on("boot."+side)
        m.lathe(LEATHER, [0, 0, 0], [(0, .196), (.079, .183), (.068, .12), (.075, .034), (.069, .007), (0, .006)], 12)
        m.band(edge, .167, .084, .019, 12)
        m.ball(LEATHER, [0, .058, .077], [.081, .055, .131], 12)
        m.ball(INK, [0, .026, .057], [.087, .024, .154], 12)
        m.ball(edge, [s*.071, .116, .02], [.015, .034, .029], 6)
        m.on("arm."+side)
        m.lathe(coat, [0, 0, 0], [(0, .258), (.063, .22), (.076, .113), (.079, .018), (0, -.041)], 12)
        m.band(edge, .076, .079, .012, 10)
        m.on("sleeve."+side)
        m.lathe(INK if drum else TEAL, [0, 0, 0], [(0, .236), (.072, .21), (.076, .12), (.063, .023), (0, -.041)], 12)
        m.band(edge, .19, .079, .02, 12)
        m.band(BRASS, .126, .078, .008, 10)
        m.on("grip."+side)
        m.ball(PLUM if drum else INK, [0, 0, -.019], [.079, .079, .079])
        for j in range(3):
            y = (j-1)*.047
            m.rod(SKIN, [[s*.049, y, -.047], [s*.069, y, .022], [s*.026, y, .061], [-s*.035, y, .049]],
                  [(0, .026), (.7, .029), (1, .015)], 5, 5)
        m.ball(SKIN, [-s*.048, .036, .035], [.029, .056, .029], 7, (s*.12, .24, 1))


def drummer(m):
    # A ruby parade shako, curled moustache and swaying scarlet ostrich feather.
    m.on("headPivot")
    m.lathe(INK, [0, .283, .036], [(0, .147), (.149, .141), (.183, .123), (.171, .016), (.189, -.009), (0, -.034)], 22)
    m.band(GOLD, .399, .187, .017, 22, [0, 0, .036])
    m.band(RED, .313, .18, .028, 22, [0, 0, .036])
    m.ball(LEATHER, [0, .282, .154], [.177, .022, .111], 16)
    m.ball(GOLD, [0, .343, .212], [.055, .063, .014], 10)
    m.ball(RED, [0, .343, .226], [.031, .041, .008], 8)
    for s in (-1, 1):
        m.rod(INK, [[s*.003, .084, .241], [s*.062, .078, .232], [s*.117, .091, .199], [s*.133, .123, .187]],
              [(0, .016), (.29, .023), (.75, .013), (1, .002)], 6, 7)
    m.on("crest")
    plume = [[.025, .052, .124], [.074, .178, .057], [.086, .245, -.077], [.034, .207, -.225]]
    m.plume(RED, plume, .092, (1, 0, 0), .58)
    m.rod(LIGHT, [V(p)+[0, .031, .028] for p in plume], .009, 4, 7)
    for s in (-1, 1):
        m.plume(CRIMSON, [plume[0], [.097*s, .144, .021], [.128*s, .17, -.146]], .054)

    # Zig-zag tension cords, ivory batter head and a red lacquered barrel.
    m.on("drum")
    m.lathe(RED, [0, 0, 0], [(0, .159), (.276, .155), (.29, .112), (.295, 0), (.283, -.158), (0, -.16)], 26)
    m.lathe(CREAM, [0, .157, 0], [(0, .007), (.251, .006), (.274, .003), (.277, -.012)], 26)
    for y in (-.15, .15):
        m.band(GOLD, y, .302, .024, 26)
        m.band(CRIMSON, y*.73, .297, .016, 24)
    m.band(BRASS, .163, .222, .004, 22)
    m.ball(CRIMSON, [0, .165, 0], [.076, .004, .076], 14)
    for i in range(10):
        a = 2*pi*i/10
        def rim(t, y):
            return [.301*sin(t), y, .301*cos(t)]
        m.rod(CREAM, [rim(a, .119), rim(a+pi/10, -.122)], .009, 4, 1)
        m.rod(CREAM, [rim(a+pi/10, -.122), rim(a+pi/5, .119)], .009, 4, 1)
        m.ball(LIGHT, rim(a, .112), .022, 5)
    m.ball(GOLD, [0, -.003, .303], [.092, .092, .022], 12)
    m.ball(INK, [0, -.003, .322], [.072, .072, .015], 10)
    for s in (-1, 1):
        m.rod(LIGHT, [[0, .05*s, .338], [.039*s, -.003, .338], [0, -.056*s, .338]], .012, 5, 4)
    for side in ("L", "R"):
        m.on("grip."+side)
        m.rod(BRASS, [[0, -.128, 0], [0, .305, 0]], .022, 8, 1)
        m.band(GOLD, .221, .03, .023, 8)
        m.ball(GOLD, [0, -.132, 0], .033, 7)
        m.ball(CREAM, [0, .30, 0], [.063, .07, .063], 11)
        m.band(RED, .3, .066, .013, 10)

    # Banners, flared bugles, an officer’s plume fan and a sunburst gong.
    for s in (-1, 1):
        m.on("cape", 2)
        post = V([.29*s, .476, -.322])
        m.rod(BRASS, [[.08*s, -.18, -.06], post], .022, 7, 1)
        m.ball(LIGHT, post, .044, 8)
        for j in range(2):
            p = post - [.035*s*j, .041+j*.106, -.019*j]
            m.plume(RED if not j else GOLD, [p, p+[.056*s, -.028, -.19], p+[.14*s, .063, -.404]], .079, (0, 1, 0))
        m.on("drum", 3)
        p = [.318*s, -.027, .074]
        axis = [.73*s, .18, .75]
        m.lathe(GOLD, p, [(.103, .188), (.136, .202), (.142, .176), (.082, .123), (.052, .043), (.061, -.11)], 14, axis)
        m.lathe(BRASS, p, [(0, .077), (.052, .124), (.106, .187)], 14, axis)
        m.ball(INK, V(p)+unit(V(axis))*.11, .039, 7)
        m.on("crest", 4)
        for j in range(3):
            tip = [.17*s*(1+j*.56), .523-j*.127, -.232-j*.039]
            ridge = [[.04*s, .041, .048], [.12*s*(1+j*.59), .287-j*.068, .005], tip]
            m.plume([GOLD, RED, CRIMSON][j], ridge, .083, (1, .1, 0), .5)
            m.rod(LIGHT, [V(p)+[0, 0, .029] for p in ridge], .009, 4, 4)
    m.on("cape", 5)
    m.lathe(GOLD, [0, .175, -.366], [(0, .07), (.226, .037), (.443, .017), (.497, .032), (.501, -.016), (.44, -.042), (0, -.051)], 26, (0, 0, 1))
    for i in range(11):
        a = (i-5)*.34
        d = V([sin(a), cos(a), 0])
        c = V([0, .175, -.37])
        m.rod(RED if i%2 else LIGHT, [c+.46*d, c+.535*d, c+(.67 if i%2 else .60)*d],
              [(0, .041), (.4, .068), (1, .002)], 5, 4)


def moon_blade(m, origin, scale=1, side=1):
    """Scalloped bronze spine, patinated bevel and a separate silver cutting edge."""
    t = np.linspace(0, 1, 27)
    a = t*2.42 - .66
    width = .145*np.sin(pi*t)**.81 + .003
    def rim(inset, depth):
        radius = .48 - inset*width
        x = (.134 + radius*sin(a))*side
        y = -.40 + radius*cos(a)
        z = depth*(.26 + width*5.6)
        return V(origin) + scale*np.stack([x, y, z], 1)
    for face in (1, -1):
        # The back bevel and mirrored hook need the opposite winding.
        def bevel(color, outer, inner):
            m.grid(color, [inner, outer] if side*face > 0 else [outer, inner])
        bevel(BRASS, rim(0, 0), rim(.12, face*.036))
        bevel(GOLD, rim(.12, face*.036), rim(.34, face*.042))
        bevel(JADE, rim(.34, face*.042), rim(.69, face*.026))
        bevel(SILVER, rim(.69, face*.026), rim(1, 0))
    for pt in rim(.51, .038)[5:22:4]:
        m.ball(LIGHT, pt, .016*scale, 5)


def reaper(m):
    # A cut-away hood from the pointed face opening to the long folded tail.
    m.on("headPivot")
    angles = np.linspace(0, 2*pi, 29)
    rows = []
    for w, h, y, z, dx in [(.17, .149, .162, .186, 0), (.211, .197, .162, .19, 0),
                            (.233, .235, .178, .105, 0), (.242, .244, .19, -.015, -.006),
                            (.204, .214, .209, -.131, -.017), (.147, .146, .247, -.219, -.032),
                            (.083, .078, .269, -.308, -.059), (.004, .004, .189, -.444, -.088)]:
        brow = np.maximum(cos(angles), 0)**8
        peak = np.maximum(0, 1-abs(z-.18)*6)
        rows.append(np.stack([dx+w*sin(angles), y+h*cos(angles)+.027*peak*brow,
                              z+.116*peak*brow-.06*np.minimum(cos(angles), 0)**2], 1))
    m.grid(TEAL, rows)
    m.rod(JADE, rows[1], .018, 5, 28)
    m.rod(GOLD, rows[0], .009, 4, 28)
    m.ball(GOLD, rows[0][0], [.036, .052, .018])
    m.ball(TEAL, rows[0][0]+[0, 0, .014], [.022, .031, .013], 7)
    m.ball(BRASS, rows[-1][0], .036, 7)
    # The wrapped veil falls just below the hooked nose.
    m.ball(NIGHT, [0, .045, .178], [.181, .089, .074], 14)
    for s in (-1, 1):
        m.rod(JADE, [[s*.151, .103, .179], [s*.076, .093, .237], [0, .06, .259]], .012, 5, 6)
    m.on("cape")
    # Folds run down the back and two side panels, with uneven, pointed hems.
    angles = np.linspace(-1.93, 1.93, 41)
    folds = .024*cos(angles*13)
    length = .425 + .084*cos(angles) + .067*sin(angles*9)**2
    folds_mesh = []
    for t in [0, .09, .28, .58, .93, 1]:
        r = .131 + .202*t + .049*sin(t*pi) + folds*t
        folds_mesh.append(np.stack([r*sin(angles), .051-length*t, -.024-r*cos(angles)-.176*t*t], 1))
    m.grid(NIGHT, folds_mesh)
    m.grid(TEAL, folds_mesh[-2:])
    m.rod(GOLD, folds_mesh[-1], .009, 4, 39)
    for i in [0, 40]:
        m.rod(JADE, [row[i] for row in folds_mesh], .019, 5, 7)
    m.on("coat")
    for s in (-1, 1):
        m.rod(TEAL, [[s*.08, .364, -.088], [s*.2, .312, .04], [s*.143, .253, .157], [0, .217, .184]],
              [(0, .054), (.48, .066), (1, .026)], 8, 10)
        # Lapped scales trace the shoulder mantle.
        for i in range(3):
            m.plume([JADE, TEAL, NIGHT][i], [[s*.132, .321, .025-i*.04],
                    [s*.235, .30, .097-i*.083], [s*.299, .208, .103-i*.124]], .062, (.38*s, .3, 1))
    m.ball(GOLD, [0, .219, .187], [.061, .074, .027], 11)
    m.ball(WINE, [0, .223, .207], [.043, .056, .021], 9)
    # Hooked blade and knurled ferrules. Local Y is always along the haft.
    m.on("grip.L")
    m.rod(LEATHER, [[0, -.244, 0], [0, .703, 0]], .032, 10, 1)
    m.ball(GOLD, [0, -.234, 0], .054, 8)
    for y in [-.17, -.114, .107, .165, .49, .59, .653]:
        m.band(GOLD, y, .044, .019, 10)
    m.rod(TEAL, [[0, .177, 0], [0, .488, 0]], .036, 8, 1)
    moon_blade(m, [0, .68, 0])
    m.ball(BRASS, [0, .646, 0], .085, 12)
    for s in (-1, 1):
        m.ball(MINT, [0, .646, s*.071], [.051, .055, .021], 9)
        m.rod(LIGHT, [[0, .686, s*.085], [.016, .646, s*.094], [0, .61, s*.085]], .009, 4, 4)
    m.on("grip.R")
    m.ball(JADE, [0, .054, .064], .067, 9)
    m.band(GOLD, .061, .077, .012, 10, [0, 0, .064])

    # II: twin moon horns. III: an opposing hook and a forked haft.
    m.on("crest", 2)
    for s in (-1, 1):
        horn = [[s*.13, -.034, .008], [s*.229, .088, -.022], [s*.242, .227, -.084], [s*.166, .367, -.116]]
        m.rod(GOLD, horn, [(0, .058), (.36, .049), (.76, .032), (1, .002)], 8, 11)
        m.rod(MINT, [V(p)+[0, 0, .036] for p in horn[:3]], .012, 5, 7)
        m.ball(BRASS, horn[0], .069, 8)
    m.on("grip.L", 3)
    moon_blade(m, [0, .696, -.01], .72, -1)
    m.rod(GOLD, [[0, .69, 0], [0, .841, 0], [0, .963, 0]], [(0, .044), (.52, .071), (1, .002)], 7, 7)
    # IV: a spray of torn cloak streamers. V: a suspended eclipse and pointed rays.
    m.on("cape", 4)
    for s in (-1, 1):
        for i in range(3):
            end = [s*(.472-i*.048), .337-i*.201, -.467-i*.09]
            path = [[.098*s, -.022, -.052], [.287*s, .134-i*.126, -.236], end]
            m.plume([JADE, TEAL, NIGHT][i], path, .112, (0, 1, .14))
            m.rod(GOLD, path, [(0, .014), (.6, .018), (1, .005)], 4, 6)
    m.on("cape", 5)
    a = np.linspace(0, 2*pi, 39)
    for c, r, w in [(GOLD, .417, .036), (MINT, .372, .013)]:
        m.rod(c, [[r*sin(t), r*cos(t)+.27, -.434] for t in a], w, 5, 38)
    for i in range(-4, 5):
        d = V([sin(i*.43), cos(i*.43), 0])
        mid = V([0, .27, -.434])
        pts = [mid+d*.405, mid+d*.484, mid+d*(.699 if i%2 == 0 else .57)]
        m.rod(JADE if i%2 == 0 else GOLD, pts, [(0, .04), (.34, .072), (1, .002)], 6, 4)


# Values are bend, yaw, height, advance, tilt, left and right beats (degrees).
# On the reaper the last two channels instead control azimuth and haft inclination.
PARADE = [5, -3, 0, 0, -4, 17, 40]
HUNT = [17, -9, -.016, .02, 6, -30, -24]
ROLL = [-8, 6, -.008, -.025, -6, 94, 56]
DRAW = [3, -29, -.031, -.046, 8, 106, 58]
CUT = [34, -22, -.078, .093, -9, 15, 76]
BACK = [29, 29, -.066, .085, 8, -24, 77]
DRUM_KEYS = {
    "attack": [(0, PARADE), (5, [15, 7, -.061, -.025, 6, 21, 65]),
               (9, [-13, -11, -.005, -.04, -9, 112, 53]),
               (12, [23, -4, -.066, .062, 5, -10, 77]), (14, [19, 2, -.058, .055, 4, -10, 67]),
               (20, [0, 5, -.019, .02, 2, 62, 7]), (30, PARADE)],
    "cast": [(0, PARADE), (8, [22, 1, -.083, -.02, -7, 6, 3]),
             (12, [-14, 3, -.012, -.037, 7, 121, 121]),
             (15, [14, 0, -.072, .034, 0, -10, -10]), (19, [14, 0, -.072, .034, 0, -10, -10]),
             (24, [-9, -4, -.005, 0, -6, 74, 79]), (32, PARADE)],
    "ultimate": [(0, PARADE), (10, [17, -8, -.064, .03, 5, 3, 21]), (18, ROLL), (24, ROLL),
                 (27, [-15, -8, 0, -.03, 4, 122, 31]), (30, [18, 11, -.066, .038, -7, -10, 80]),
                 (36, [-9, 17, -.01, -.01, 8, 65, 112]), (40, [16, -13, -.071, .042, 6, 57, -10]),
                 (46, [-14, 1, 0, -.03, 6, 120, 120]), (50, [19, 0, -.077, .04, -5, -10, -10]),
                 (54, ROLL), (61, [-16, 13, 0, -.026, -8, 129, 119]),
                 (69, [17, 9, -.064, .018, 8, 35, 12]), (78, PARADE)],
    "victory": [(0, PARADE), (7, [12, 19, -.063, .01, 5, 4, 3]),
                (15, [-7, 28, .01, 0, -8, 123, 34]), (23, [2, 19, -.047, 0, -5, 51, 118]),
                (32, [-10, 29, -.006, -.042, 9, 134, 126]), (44, [8, 21, -.061, .04, -6, 21, 22]),
                (54, [-2, 11, 0, 0, 7, 61, 61]), (60, PARADE)],
    "death": [(0, PARADE), (4, [-24, 3, -.01, -.03, 23, 135, 118]),
              (12, [8, -18, -.143, 0, -19, 38, 14]), (21, [36, -7, -.141, .04, -27, 0, 21]),
              (26, [24, 13, -.13, .01, -14, 14, 36]), (30, [35, 8, -.143, .04, -23, 5, 11]),
              (36, [35, 8, -.143, .04, -23, 5, 11])],
}
REAPER_KEYS = {
    "attack": [(0, HUNT), (5, [4, -12, -.057, -.015, 4, 63, 21]), (9, DRAW),
               (12, CUT), (15, [36, -29, -.085, .105, 6, -48, 70]),
               (21, [16, -12, -.043, .07, -4, -66, 34]), (30, HUNT)],
    "cast": [(0, HUNT), (8, [34, -23, -.08, .02, 14, -53, 64]),
             (12, [-9, 18, -.01, -.03, -15, 55, 9]),
             (15, [16, 22, -.048, .047, -9, -35, 53]), (19, [16, 22, -.048, .047, -9, -35, 53]),
             (25, [24, -7, -.059, .05, 12, -52, 25]), (32, HUNT)],
    "ultimate": [(0, HUNT), (9, [28, -12, -.098, .024, 4, 4, 29]), (18, DRAW), (24, DRAW),
                 (27, [1, -33, -.012, -.03, 16, 115, 62]), (30, CUT),
                 (35, [26, -38, -.085, .101, -8, -68, 65]), (40, BACK),
                 (46, [-4, 37, -.031, -.012, 9, 97, 29]), (50, CUT), (54, DRAW),
                 (62, [-13, -4, 0, -.04, 11, 51, -28]), (70, [25, 4, -.078, .06, -6, -33, 31]), (78, HUNT)],
    "victory": [(0, HUNT), (9, [29, 22, -.083, .01, 14, 31, 42]),
                (18, [-11, 30, 0, 0, -11, -41, -16]), (27, [3, 19, -.037, .024, 7, -39, 8]),
                (35, [-10, 29, .007, -.04, -9, 54, -8]), (48, [29, 21, -.082, .064, 14, 45, 63]), (60, HUNT)],
    "death": [(0, HUNT), (5, [-15, 3, 0, -.027, -22, 83, 12]),
              (12, [22, 19, -.106, .021, 14, 104, 39]), (20, [67, 11, -.133, .075, 27, 78, 73]),
              (25, [49, 24, -.116, .068, 13, 90, 58]), (30, [66, 12, -.138, .063, 21, 75, 75]),
              (36, [66, 12, -.138, .063, 21, 75, 75])],
}


def keys(drum, name):
    rest = V(PARADE if drum else HUNT)
    if name == "idle":
        phase = np.linspace(0, 2*pi, 49)[:, None]
        return rest + sin(phase)*V([3, 3, -.014, .007, 4, 9, -6])
    if name == "move":
        phase = np.linspace(0, 2*pi, 31)[:, None]
        swing = [3, -9, 0, .014, 5, 26, -18] if drum else [5, 14, 0, .019, -6, 14, 12]
        return rest + cos(phase)*V(swing) - cos(phase)**2*V([0, 0, .042, 0, 0, 0, 0])
    if name == "hit":
        recoil = V([-27, -13, 0, 0, 18, 35, 21])
        poses = [(0, rest), (1, rest+recoil), (4, rest-.31*recoil), (9, rest)]
    else:
        poses = (DRUM_KEYS if drum else REAPER_KEYS)[name]
    times = np.arange(poses[-1][0]+1)
    return np.stack([geo.interp(times, [(t, v[i]) for t, v in poses]) for i in range(7)], 1)


def pose(drum, name, f, values, rest, ids):
    T, R = (a.copy() for a in rest)
    S = np.ones_like(T)
    bend, yaw, dy, advance, tilt, a, b = values
    slump = min(1, f/18) if name == "death" else 0
    swing = f*pi/15 if name == "move" else 0
    body = q(bend, yaw, tilt*.48)
    base = V([0, .37+dy, advance])
    T[2] = base - [0, .01, 0]
    T[3], R[3] = base, body
    T[4] = base + qrot(body, [0, .30, -.03])
    # Let the loose cloak gather rather than sink into the ground during the collapse.
    if not drum:
        T[4, 1] += .079*slump
    R[4] = q(bend*.24+6, yaw*.8, tilt*.46)
    R[ids["crest"]] = q(tilt*.8, -yaw*.37, -tilt*.63)
    T[6] = base + qrot(body, [0, .375, .015])
    R[6] = q(-9 + .19*bend + slump*(26 if drum else 47), 7 + yaw*.63, tilt)
    blink = min(1, f/4) if name == "death" else 0
    if name == "idle":
        blink = np.interp(f, [0, 28, 31, 34, 48], [0, 0, 1, 0, 0])
    if name == "hit":
        blink = np.interp(f, [0, 1, 5], [0, 1, 0])
    R[7] = q(3+abs(bend)*.19 if drum else 2)
    R[9], R[12] = q((-29 if drum else -16)+blink*87), q(-22+blink*80)
    R[10], R[13] = q(z=14 if not drum else -9), q(z=-13 if not drum else 6)
    R[8], R[11] = q(-2, -8), q(-4, -5)

    def link(bone, start, end):
        idx = ids[bone]
        T[idx] = start
        R[idx] = qfromto([0, 1, 0], end-start)
        S[idx, 1] = np.linalg.norm(end-start)/.22

    if drum:
        drum_pos = V([.001*yaw, .44+dy*.67-.061*slump, .382+advance])
        drum_rot = q(10+dy*25-6*slump, .44*yaw, tilt*.27)
        T[ids["drum"]], R[ids["drum"]] = drum_pos, drum_rot
    for s, side in [(1, "L"), (-1, "R")]:
        shift = s*.113*cos(swing) if name == "move" else (.043+advance*.63)*-s
        lift = max(0, -s*sin(swing))**2 * (.044 if s > 0 else .071)
        foot = V([.108*s, lift, shift])
        T[ids["boot."+side]] = foot
        R[ids["boot."+side]] = q(y=11*s)
        link("leg."+side, base+[.084*s, .014, 0], foot+[0, .115, 0])
        shoulder = base + qrot(body, [.155*s, .282, 0])
        if drum:
            # Work backwards from the struck head: the mallet is 0.30 m from the grip.
            angle = radians(a if s > 0 else b)
            contact = V([.099*s, .23, .012])
            axis = unit(V([-.69*s, -.177, .81]))
            wrist = contact - .30*axis
            rise = np.clip((angle+radians(10))/1.87, 0, 1)
            wrist += [s*.052*rise, .097*rise, -.095*rise]
            wrist += slump*V([.087*s, -.072, -.021])
            hand = drum_pos + qrot(drum_rot, wrist)
            direction = unit(V([-.69*s*cos(angle), sin(angle)*1.07, .81*cos(angle)]))
            direction = unit((1-slump)*direction + slump*V([.63*s, -.48, .59]))
            rotation = qfromto([0, 1, 0], qrot(drum_rot, direction))
        elif s > 0:
            # Y runs along the haft; X rolls the crescent from vertical to a flat sweep.
            yaw_rad, pitch = radians(a), radians(b)
            roll = radians(np.interp(b, [-24, 10, 46, 65, 76], [0, 8, 42, 78, 91]))
            forward = V([sin(yaw_rad), 0, cos(yaw_rad)])
            cross = V([cos(yaw_rad), 0, -sin(yaw_rad)])
            up = V([0, 1, 0])
            Y = forward*sin(pitch) + up*cos(pitch)
            X = (forward*cos(pitch) - up*sin(pitch))*cos(roll) - cross*sin(roll)
            rotation = qfrommat(np.stack([X, Y, np.cross(X, Y)], 1))
            hand = shoulder + [.172, -.024 + .059*cos(pitch), .145] + .155*Y
            hand[1] = max(hand[1], .415)
        else:
            stretch = np.interp(b, [-30, 15, 70], [.8, .55, .07])
            if name == "cast":
                stretch += np.interp(f, [0, 10, 15, 19, 32], [0, 0, .76, .76, 0])
            hand = shoulder + [-.131, -.189+.192*stretch, -.146+.434*stretch]
            rotation = q(-36+stretch*45, -18, -25+8*tilt/10)
        # Two-segment cloth sleeves. Keep the elbow outside the drum and cloak.
        d = hand-shoulder
        axis = unit(d)
        pole = V([s*.62, -.89, -.43])
        elbow = shoulder + .49*d + unit(pole-axis*(axis@pole))*np.sqrt(max(.006, .221**2 - .25*(d@d)))
        link("arm."+side, shoulder, elbow)
        link("sleeve."+side, elbow, hand)
        T[ids["grip."+side]], R[ids["grip."+side]] = hand, rotation
    return T, R, S


def build(drum, tmp):
    model = glb.Model(OUT / "normal.glb")
    joints, parts, materials = puppet(model, tmp, drum)
    costume = Costume(joints)
    uniform(costume, drum)
    (drummer if drum else reaper)(costume)
    parts.extend(costume.parts())
    rest = glb.rest_local(joints)
    clips = {}
    hits = {"attack": [12], "cast": [15], "ultimate": [30, 40, 50]}
    for name in ["idle", "move", "attack", "hit", "cast", "ultimate", "death", "victory"]:
        samples = keys(drum, name)
        clip = Clip((len(samples)-1)/30, name in ("idle", "move", "victory"), hits.get(name, []))
        if name == "ultimate":
            clip.section = (24, 54)
        T, R, S = map(np.stack, zip(*(pose(drum, name, f, v, rest, costume.ids)
                                      for f, v in enumerate(samples))))
        for i, joint in enumerate(joints):
            clip.tracks[joint.name] = dict(T=T[:, i], R=R[:, i], S=S[:, i])
        clips[name] = clip
    hand = costume.bind[costume.ids["grip.L"]]
    muzzle = ("drum", (0, .465, .69)) if drum else ("grip.L", hand + [.605, .19, 0])
    attach = {"muzzle": muzzle, "hand": ("grip.L", hand), "head": ("headPivot", (0, 1.19, .03)),
              "center": ("coat", (0, .537, .02)), "ground": ("root", (0, 0, 0))}
    name = "drum-zombie" if drum else "sickle-zombie"
    glb.write(str(OUT/(name+".glb")), joints, parts, materials, clips, attach)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="storm-pair-") as temp:
        for guard in (True, False):
            build(guard, Path(temp))
