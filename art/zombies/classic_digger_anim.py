"""The gravedigger leans on his spade, walks with it, thinks with it. Right-handed: the spade is on the far side from the battle camera.
Spade angle: 90 = upright with the blade on the ground, below 90 the blade trails behind, 180 = blade straight ahead."""
import numpy as np
from artkit.glb import qrot, qaxis, qfrommat, qmul
from zkit.anim import Take, clip as solved
from zkit.rig import gl
from zkit.sdf import sstep
from zkit.moves import Stick, planted, shiver
import classic_digger as C

BASE = {
    "hips.t": (0, -.022, -.018), "hips.r": (-6, 3, 3), "spine.r": (14, 2, -3), "chest.r": (17, 3, -3), "neck.r": (12, 9, 0), "head.r": (-36, 17, 6),
    "clav.L": (0, 0, -6), "clav.R": (0, 0, -9),
    "hand.L": (.040, -.330, .070), "elbow.L": (.8, -.2, -1), "elbow.R": (-.8, -1, -.1),
    "fing.L": (0, -.95, .30), "palm.L": (-.92, 0, -.35), "grip.L": .32, "grip.R": 1.0, "spread.L": 4, "spread.R": 0,
    "lid.L": 6, "lid.R": 16, "brow.L": (.6, -9, 0), "brow.R": (.3, 10, 0), "jaw": 5, "slide": .22,
    "foot.L": (.006, 0, .060), "foot.R": (-.010, 0, -.060), "foot.L.r": (0, 16, 0), "foot.R.r": (0, -24, 0),
}
LL, LR = BASE["lid.L"], BASE["lid.R"]
SP = Stick(C.HK, dict(G=(-.060, .205, .400), phi=80, side=-.06, psi=0))          # used like a staff
TIP = 1.03


# ---- star tools. The clips stay as they are; these joints only follow the hands.
TURNS = dict(idle=1, move=2, attack=5, hit=1, cast=8, ultimate=14, death=2, victory=6)          # of the drill, whole ones in loops


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def frame(left, ahead, main):
    """Rotations with `main` kept exactly: 'z' the ahead axis, 'y' the up axis (given as ahead); x is as close to `left` as possible."""
    m = unit(ahead)
    x = unit(left - m * (left * m).sum(1, keepdims=True))
    o = np.cross(m, x) if main == 'z' else np.cross(x, m)
    M = np.stack([x, o, m] if main == 'z' else [x, m, o], 2)
    return np.stack([qfrommat(a) for a in M])


def tools(t, name):
    R0, f, one = t.rig, t.f, np.ones(t.n + 1)
    ub, un = gl(C.BU), gl(C.BN)
    keys = lambda *k: np.interp(f, [a for a, _ in k], [b for _, b in k])[:, None]
    # the drill looks ahead while its post stands, and along the post when that is swung; diving and stamping it points down
    free = dict(cast=((4, 1), (8, 0), (30, 0), (35, 1)), ultimate=((57, 1), (61, 0), (77, 0), (82, 1))).get(name, ((0, 1), (1, 1)))

    def drill(P, R):
        w = R["weapon"]
        a, b = qrot(w, np.tile(ub, (t.n + 1, 1))), qrot(w, np.tile(un, (t.n + 1, 1)))
        level = qrot(R["root"], np.tile([0, -.10, .995], (t.n + 1, 1)))
        u = sstep(.35, .85, a[:, 1:2]) * keys(*free)
        # swung forward it slides up the post, close to his hands
        return P["weapon"] + qrot(w, R0.pos["drill"] - R0.pos["weapon"]) + a * .15 * (1 - u), frame(b, level * u - a * (1 - u), 'z')

    # the pick leans over the shoulder; gripping the spade with both hands he holds it along the blade
    rest = np.tile([.30, .80, -.52], (t.n + 1, 1))
    aside = dict(idle=((43, 0), (48, 1), (58, 1), (62, 0)), death=((3, 0), (10, 1))).get(name)
    if aside:
        k = keys(*aside)
        rest = rest * (1 - k) + np.array([.80, .50, .33]) * k

    def pick(P, R):
        w, k = R["weapon"], t.get("couple")
        a, b = qrot(w, np.tile(ub, (t.n + 1, 1))), qrot(w, np.tile(un, (t.n + 1, 1)))
        d = qrot(R["root"], rest) * (1 - k) - a * k
        d = d + qrot(R["root"], np.tile([1.0, 0, 0], (t.n + 1, 1))) * (1.2 * k * (1 - k))              # round the outside, never through him
        left = qrot(R["root"], np.tile([1.0, 0, 0], (t.n + 1, 1))) * (1 - k) + b * k
        return P["hand.L"] + qrot(R["hand.L"], R0.pos["pick"] - R0.pos["hand.L"]) + b * .055 * k + unit(d) * .13 * (1 - k), frame(left, d, 'y')

    t.hooks["drill"], t.hooks["pick"] = (drill, one), (pick, one)
    ang = 360. * TURNS[name] * f / t.n if name != "ultimate" else 60. * f                       # five whole turns in the loop of 30 frames
    t.c["bit.q"] = np.stack([qaxis((0, 0, 1), -x) for x in ang])
    slow = ang / 5 if name == "ultimate" else 360. * max(1, TURNS[name] // 3) * f / t.n
    t.c["crank.q"] = np.stack([qaxis((1, 0, 0), x) for x in slow])


def clip(t, name, *a, **k):
    tools(t, name)
    return solved(t, name, *a, **k)


def idle(R):
    """Chin on the handle, eyes closing; the spade slips, he catches himself and wipes his nose."""
    t = Take(R, 64, True, base=BASE)
    t.key("hips.t", (0, (0, 0, 0)), (34, (-.018, -.012, .012)), (40, (-.022, -.034, .020), "i"), (45, (.004, .004, -.006), "o"), (54, (0, 0, 0)), rel=True)
    t.key("hips.r", (0, (0, 0, 0)), (34, (2, 0, 3)), (40, (4, 0, 5), "i"), (46, (-2, 0, -1), "o"), (56, (0, 0, 0)), rel=True)
    t.key("chest.r", (0, (0, 0, 0)), (16, (-3, 0, 0)), (34, (5, 0, 2)), (40, (10, 0, 3), "i"), (45, (-6, 0, 0), "o"), (56, (0, 0, 0)), rel=True)
    t.key("neck.r", (0, (0, 0, 0)), (34, (6, 4, 0)), (40, (14, 4, 0), "i"), (45, (-8, 0, 0), "o"), (55, (0, 0, 0)), rel=True)
    t.key("head.r", (0, (0, 0, 0)), (34, (10, 4, 6)), (40, (18, 4, 9), "i"), (45, (-6, -6, -4), "o"), (56, (0, 0, 0)), rel=True)
    SP.hold(t, [(0, None), (34, (-.055, .215, .390)), (40, (-.045, .245, .370), "i"), (45, (-.065, .195, .410), "o"), (55, None)], [(0, 80), (34, 78), (40, 72, "i"), (45, 83, "o"), (55, 80)])
    t.key("hand.L", (0, None), (40, None), (47, (.10, -.12, .24), "o"), (51, (-.045, .150, .250)), (54, (-.080, .152, .245)), (57, (-.035, .150, .250)), (62, (.03, -.20, .16)))
    t.key("fing.L", (0, None), (44, None), (50, (-.8, .55, .2)), (57, (-.8, .55, .2)))
    t.key("palm.L", (0, None), (44, None), (50, (-.2, 0, -1)), (57, (-.2, 0, -1)))
    t.key("grip.L", (0, .32), (48, .7), (58, .7))
    t.key("lid.L", (0, LL), (30, 40), (40, 48), (42, -22, "l"), (48, 0), (56, LL))
    t.key("lid.R", (0, LR), (30, 44), (40, 48), (42, -14, "l"), (48, 10), (56, LR))
    t.key("jaw", (0, 5), (18, 9), (30, 4), (39, 16), (43, 2, "o"), (56, 5))
    return clip(t, "idle", True)


def move(R):
    """Third leg: spade and boot go together, the bandaged foot is spared."""
    t = Take(R, 32, True, base=BASE)
    v = .0140
    t.gait("L", 0, 12, .150, v, .055, yaw=12, toe=30, heel=-24)
    t.gait("R", 17, 10, .110, v, .070, yaw=-22, toe=26, heel=-6)
    t.key("hips.t", (0, (-.020, -.040, .004)), (6, (-.034, .010, .010)), (12, (.012, -.050, .022), "i"), (19, (.044, -.004, .006)), (24, (.040, .012, -.006)), (28, (-.008, -.034, -.012), "i"))
    t.key("hips.r", (0, (-4, 8, -3)), (6, (-6, 0, -7)), (12, (4, -12, 1), "i"), (19, (-2, -4, 7)), (24, (-5, 4, 8)), (28, (2, 9, 0), "i"))
    t.key("spine.r", (1, (0, -5, 0)), (7, (-4, 0, 4)), (13, (6, 6, -2), "i"), (20, (1, 3, -6)), (29, (4, -5, 0), "i"), rel=True)
    t.key("chest.r", (2, (0, -5, 0)), (8, (-4, 0, 3)), (14, (6, 7, -2), "i"), (21, (0, 3, -6)), (30, (4, -6, 0), "i"), rel=True)
    t.key("neck.r", (3, (0, 3, 0)), (9, (-4, 0, 0)), (15, (6, -5, 0)), (22, (0, -2, 3)), (31, (4, 4, 0)), rel=True)
    t.key("head.r", (4, (0, 2, 0)), (10, (-5, 0, -5)), (16, (7, -4, 0)), (23, (-2, -1, 7)), (31, (4, 3, 0)), rel=True)
    # the tip leaves the ground with the boot, swings ahead and is planted on frame 12; then the body passes it
    SP.hold(t, [(0, (-.060, .215, .250)), (5, (-.070, .310, .350)), (9, (-.065, .295, .430)), (12, (-.060, .225, .440), "i"), (22, (-.060, .205, .345)), (31, (-.060, .214, .258))],
            [(0, 104), (5, 88), (9, 74), (12, 70, "i"), (22, 86), (31, 102)])
    t.key("hand.L", (2, (.050, -.330, .150)), (13, (.060, -.335, -.080)), (28, (.045, -.320, .140)))
    t.key("fing.L", (3, (0, -.8, .6)), (14, (.05, -.98, -.15)), (28, (0, -.82, .55)))
    t.key("jaw", (0, 5), (12, 3), (14, 14), (19, 4), (28, 10))
    return clip(t, "move", True)


def attack(R):
    """Undercut: the blade scrapes back, then scoops up through the enemy like a shovel of earth - hit on frame 10."""
    t = Take(R, 28, base=BASE)
    t.key("square", (0, 0), (5, 1), (18, 1), (25, 0))
    t.key("hips.t", (0, None), (7, (0, -.110, -.090)), (8, (0, -.112, -.085)), (10, (0, -.020, .120), "i"), (13, (0, .006, .130)), (20, (0, -.03, .05)), (28, None))
    t.key("hips.r", (0, None), (7, (10, -22, 0)), (8, (10, -22, 0)), (10, (-6, 16, 0), "i"), (13, (-10, 20, 0)), (28, None))
    t.key("spine.r", (0, None), (7, (24, -12, 0)), (8, (24, -12, 0)), (10, (4, 10, 0), "i"), (13, (-8, 12, 0)), (28, None))
    t.key("chest.r", (0, None), (7, (24, -14, 0)), (8, (24, -14, 0)), (10, (2, 12, 0), "i"), (13, (-10, 14, 0)), (28, None))
    t.key("neck.r", (0, None), (7, (6, 12, 0)), (10, (4, -8, 0), "i"), (14, (0, -8, 0)), (28, None))
    t.key("head.r", (0, None), (7, (-28, 14, 0)), (10, (-20, -6, 0), "i"), (14, (-12, -6, 0)), (28, None))
    SP.hold(t, [(0, None), (4, (-.110, .000, .200)), (7, (-.165, -.150, .010)), (8, (-.165, -.150, .015)), (10, (.020, -.080, .420), "i"), (13, (.040, .260, .370), "o"), (19, (.0, .30, .33)), (28, None)],
            [(0, None), (4, 66), (7, 16), (8, 16), (10, 166, "i"), (13, 214, "o"), (18, 196), (28, None)],
            side=[(0, None), (4, -.30), (7, -.72), (8, -.72), (10, .05, "i"), (18, 0), (28, None)])          # blade swings out where everybody sees it
    t.key("couple", (0, 0), (4, 1), (19, 1), (24, 0))
    t.key("elbow.L", (0, None), (6, (1, -.5, 0)), (18, (1, -.5, 0)), (28, None))
    t.key("grip.L", (0, .32), (3, .1), (5, 1), (19, 1), (23, .2), (28, .32))
    t.key("foot.L", (0, None), (5, (.010, .035, .040)), (8, (.010, .040, .080)), (10, (.012, 0, .190), "i"), (18, (.012, 0, .190)), (22, (.008, .030, .110)), (26, None))
    t.key("foot.R.r", (0, None), (8, (0, -24, 0)), (10, (30, -20, 0), "i"), (16, (36, -20, 0)), (24, None))
    t.key("jaw", (0, 5), (7, 0), (10, 28, "i"), (16, 14), (28, 5))
    t.key("lid.L", (0, LL), (7, 30), (10, -28, "l"), (16, -10), (28, LL))
    t.key("lid.R", (0, LR), (7, 34), (10, -20, "l"), (16, 0), (28, LR))
    t.key("brow.L", (0, None), (7, (-1, 14, 0)), (10, (-.6, 12, 0)), (15, (1.6, -6, 0)), (28, None))
    t.key("brow.R", (0, None), (7, (-1, -14, 0)), (10, (-.6, -12, 0)), (15, (1.6, 6, 0)), (28, None))
    return clip(t, "attack", False, (10,))


def hit(R):
    t = Take(R, 9, base=BASE)
    for ch, a, b in (("spine.r", (-14, 8, -4), (6, -3, 0)), ("chest.r", (-18, 10, -6), (7, -4, 0)), ("neck.r", (-16, 6, -5), (8, -2, 0)), ("head.r", (-6, 12, -10), (10, -3, 0))):
        t.key(ch, (0, (0, 0, 0)), (1, a, "l"), (3, np.array(a) * .7), (6, b), (9, (0, 0, 0)), rel=True)
    SP.hold(t, [(0, None), (1, (-.090, .290, .250), "l"), (4, (-.075, .250, .300)), (9, None)], [(0, None), (1, 70, "l"), (4, 88), (9, None)])
    t.key("hand.L", (0, None), (1, (.20, -.16, .22), "l"), (4, (.19, -.20, .20)), (9, None))
    t.key("fing.L", (0, None), (1, (.6, .3, .7), "l"), (9, None))
    t.key("grip.L", (0, .32), (1, -.08, "l"), (9, .32))
    t.key("jaw", (0, 5), (1, 28, "l"), (5, 10), (9, 5))
    t.key("lid.L", (0, LL), (1, -30, "l"), (5, 30), (9, LL)); t.key("lid.R", (0, LR), (1, 50, "l"), (5, 40), (9, LR))
    return clip(t, "hit", False)


def cast(R):
    """3 and 4 star: rams the spade in, hangs on and corkscrews out of sight (18-23), then bursts out blade first - hit on 26."""
    t = Take(R, 36, base=BASE)
    f = t.f
    t.key("square", (0, 0), (5, 1), (31, 1), (36, 0))
    t.key("root.r", (0, (0, 0, 0)), (10, (0, 0, 0)), (18, (0, -900, 0), "i"), (22, (0, -1080, 0), "l"), (26, (0, -1440, 0), "o"), (36, (0, -1440, 0)))
    t.key("root.t", (0, (0, 0, 0)), (10, (0, 0, 0)), (18, (0, -1.75, 0), "i"), (22, (0, -1.75, 0)), (26, (0, .30, 0), "o"), (28, (0, .28, 0)), (31, (0, 0, 0), "i"))
    t.key("hips.t", (0, None), (7, (0, .018, -.02)), (10, (0, -.120, .030), "i"), (18, (0, 0, .05)), (26, (0, .02, 0)), (31, (0, -.110, 0), "i"), (36, None))
    t.key("hips.r", (0, None), (7, (-8, 0, 0)), (10, (16, 0, 0), "i"), (18, (0, 0, 0)), (26, (-8, 0, 0)), (31, (12, 0, 0), "i"), (36, None))
    t.key("spine.r", (0, None), (7, (-6, 0, 0)), (10, (22, 0, 0), "i"), (18, (6, 0, 0)), (26, (-10, 0, 0)), (31, (20, 0, 0), "i"), (36, None))
    t.key("chest.r", (0, None), (7, (-8, 0, 0)), (10, (22, 0, 0), "i"), (18, (6, 0, 0)), (26, (-14, 0, 0)), (31, (20, 0, 0), "i"), (36, None))
    t.key("head.r", (0, None), (7, (-20, 10, 0)), (10, (-20, 10, 0), "i"), (18, (0, 0, 0)), (26, (-14, 20, 0)), (36, None))
    SP.hold(t, [(0, None), (7, (.06, .30, .26)), (8, (.06, .30, .26)), (10, (.09, .05, .30), "i"), (18, (.10, .16, .26)), (22, (.10, .16, .20)), (26, (.08, .34, .16), "o"), (30, (.0, .30, .30)), (36, None)],
            [(0, None), (7, 96), (10, 88, "i"), (20, 90), (22, 268), (26, 262), (31, 100, "i"), (36, None)])
    t.key("couple", (0, 0), (5, 1), (32, 1), (36, 0))
    t.key("grip.L", (0, .32), (4, .1), (6, 1), (32, 1), (36, .32))
    t.key("elbow.L", (0, None), (6, (1, -.4, 0)), (31, (1, -.4, 0)), (36, None))
    # feet hop onto the treads of the blade
    t.key("foot.L", (0, None), (7, (.0, .05, .04)), (10, (-.02, .10, .14), "i"), (12, (-.05, .20, .24)), (24, (-.03, .10, .10)), (28, (.04, .10, .05)), (31, (.03, 0, .06), "i"), (36, None))
    t.key("foot.R", (0, None), (9, (-.01, .03, .0)), (12, (.04, .20, .24)), (24, (.03, .06, .0)), (28, (-.05, .12, -.05)), (31, (-.04, 0, -.05), "i"), (36, None))
    t.key("jaw", (0, 5), (7, 20), (10, 0, "i"), (26, 34), (31, 4), (36, 5))
    t.key("lid.L", (0, LL), (9, 46), (22, 46), (25, -30), (36, LL)); t.key("lid.R", (0, LR), (9, 46), (22, 46), (25, -24), (36, LR))
    return clip(t, "cast", False, (26,))


def ultimate(R):
    """5 star: he cuts the line you draw. Loop = ploughing like a madman: digs in on his left and rips to the right (34),
    digs in on the right and rips to the left (49), all his weight thrown across each time. Outro: a leap onto the spade, both feet, on 70."""
    a, b, n = 26, 56, 86
    t = Take(R, n, section=(a, b), base=BASE)
    H1, H2, ST = 34, 49, 70
    t.key("square", (0, 0), (10, 1), (76, 1), (n, 0))
    # (frame, hips, nod, turn, tilt, bend, twist of the back, ease): m=1 is over the left foot
    dig = lambda f, m: (f, (.105 * m, -.205, .060), 20, 14 * m, -5 * m, 56, 26 * m)
    rip = lambda f, m: (f, (-.110 * m, -.120, -.040), -2, -20 * m, 9 * m, 14, -34 * m, "i")
    fol = lambda f, m: (f, (-.120 * m, -.130, -.030), -4, -24 * m, 10 * m, 12, -44 * m, "o")
    mid = lambda f, m: (f, (-.050 * m, -.165, .010), 9, -10 * m, 3 * m, 36, -18 * m)
    ks = [mid(26, -1), dig(30, 1), rip(H1, 1), fol(37, 1), mid(41, 1), dig(45, -1), rip(H2, -1), fol(52, -1), mid(56, -1)]
    B0 = lambda k: (k[0], None)
    pre = [(0,), (9, (0, .015, -.03), -6, 0, 0, -8, 0), (14, (.03, -.170, .050), 18, 8, 0, 48, 12, "i")]
    # crouch, leap, hang, both boots on the treads, freeze, step down
    post = [(61, (0, -.190, .060), 16, 0, 0, 46, 0), (65, (0, .330, .230), 2, 0, 0, 4, 0, "o"), (67, (0, .360, .250), 6, 0, 0, 10, 0), (ST, (0, -.115, .240), 18, 0, 0, 44, 0, "i"), (75, (0, -.105, .240), 16, 0, 0, 40, 0), (80, (0, -.040, .080), 2, 0, 0, 20, 0), (n,)]
    allk = pre + ks + post
    P = lambda f: [(k[0], None) if len(k) == 1 else (k[0], f(k), *k[7:]) for k in allk]
    t.key("hips.t", *P(lambda k: k[1]))
    t.key("hips.r", *P(lambda k: (k[2], k[3], k[4])))
    t.key("spine.r", *P(lambda k: (k[5] * .48, k[6] * .45, -k[4] * .6)))
    t.key("chest.r", *P(lambda k: (k[5] * .52, k[6] * .55, -k[4] * .6)))
    # the face stays up and towards the camera whatever the back does
    t.key("neck.r", *[(k[0], None) if len(k) == 1 else (k[0], (4, 8 - k[6] * .35, 0), *k[7:]) for k in allk])
    t.key("head.r", *[(k[0], None) if len(k) == 1 else (k[0], (-14 - k[5] * .62, 14 - k[6] * .35, 6 if k[6] > 0 else -6), *k[7:]) for k in allk])
    # blade: bites ahead on one side, is torn across and up to the other
    SP.hold(t, [(0, None), (9, (.02, .33, .24)), (14, (.06, .02, .34), "i"), (26, (-.02, .02, .33)), (30, (.10, -.06, .37)), (H1, (-.07, .03, .30), "i"), (37, (-.11, .08, .27), "o"), (41, (.02, .02, .33)), (45, (-.06, -.06, .37)), (H2, (.11, .03, .30), "i"), (52, (.13, .08, .27), "o"), (56, (-.02, .02, .33)), (61, (.0, .10, .34)), (n, None)],
            [(0, None), (9, 96), (14, 124, "i"), (26, 136), (30, 126), (H1, 158, "i"), (37, 172, "o"), (41, 136), (45, 126), (H2, 158, "i"), (52, 172, "o"), (56, 136), (61, 92), (76, 90), (82, 88), (n, None)],
            side=[(0, None), (14, 0), (80, 0), (n, None)], psi=[(0, 0), (14, 22), (26, 34), (30, 38), (H1, -34, "i"), (37, -52, "o"), (41, -34), (45, -38), (H2, 34, "i"), (52, 52, "o"), (56, 34), (61, 0), (n, 0)],
            world=[(0, 0), (57, 0), (61, 1), (77, 1), (82, 0)], W=[(0, (-.01, 1.02, .37)), (61, (-.01, 1.02, .37)), (68, (-.01, 1.06, .37)), (ST, (-.01, .765, .37), "i"), (n, (-.01, .765, .37))])
    t.key("couple", (0, 0), (7, 1), (78, 1), (84, 0))
    t.key("grip.L", (0, .32), (5, .1), (7, 1), (79, 1), (n, .32))
    t.key("elbow.L", (0, None), (8, (1, -.4, 0)), (78, (1, -.4, 0)), (n, None))
    # wide stance; the unloaded foot hops outwards before every dig
    FL, FR = (.090, 0, .090), (-.085, 0, -.020)
    TL, TR = (-.022, .150, .372), (.026, .150, .372)                # on the treads
    t.key("foot.L", (0, None), (10, (.05, .05, .09)), (14, FL, "i"), (26, FL), (40, FL), (43, (.115, .080, .100)), (46, FL, "i"), (56, FL), (61, (.050, 0, .110)), (62, (.050, 0, .110)), (66, (.000, .430, .330), "o"), (67, (-.010, .430, .345)), (ST, TL, "i"), (75, TL), (78, (.03, .10, .20)), (81, (.012, 0, .070), "i"), (n, None))
    t.key("foot.R", (0, None), (11, (-.05, .05, -.03)), (14, FR, "i"), (26, FR), (28, (-.110, .080, -.010)), (31, FR, "i"), (56, FR), (61, (-.050, 0, .020)), (62, (-.050, 0, .020)), (66, (.005, .400, .300), "o"), (67, (.015, .410, .330)), (ST, TR, "i"), (76, TR), (81, (-.02, .08, .10)), (84, (-.012, 0, -.050), "i"), (n, None))
    t.key("foot.L.r", (0, None), (26, (0, 20, 0)), (31, (0, 20, 0)), (H1, (30, 20, 0), "i"), (39, (22, 20, 0)), (46, (0, 20, 0)), (56, (0, 20, 0)), (61, (0, 6, 0)), (66, (26, 2, 0)), (ST, (-6, 0, 0), "i"), (75, (-6, 0, 0)), (n, None))
    t.key("foot.R.r", (0, None), (26, (18, -24, 0)), (31, (0, -24, 0)), (45, (0, -24, 0)), (H2, (30, -24, 0), "i"), (56, (18, -24, 0)), (61, (0, -8, 0)), (66, (26, -2, 0)), (ST, (-6, 0, 0), "i"), (76, (-6, 0, 0)), (n, None))
    t.key("jaw", (0, 5), (9, 16), (14, 4), (26, 10), (30, 2), (H1, 34, "i"), (41, 10), (45, 2), (H2, 34, "i"), (56, 10), (61, 0), (66, 40), (ST, 0, "i"), (75, 0), (79, 22), (n, 5))
    for s, m in (("L", 1), ("R", -1)):
        t.key("lid." + s, (0, BASE["lid." + s]), (12, -14), (30, 6), (H1, -28, "i"), (41, -6), (45, 6), (H2, -28, "i"), (56, -6), (61, 10), (66, -36), (ST, 44, "i"), (75, 40), (80, -4), (n, BASE["lid." + s]))
        t.key("brow." + s, (0, None), (12, (-1, 14 * m, 0)), (56, (-1, 14 * m, 0)), (66, (1.8, -10 * m, 0)), (ST, (-1.2, 16 * m, 0), "i"), (75, (-1.2, 16 * m, 0)), (80, (1.2, -8 * m, 0)), (n, None))
    shiver(t, "chest.r", ST, (3.0, 0, 3.0), 10)
    shiver(t, "head.r", ST + 1, (4.0, 0, 6.0), 10)
    return clip(t, "ultimate", False, (H1, H2))            # the two-footed stamp of the outro lands on frame 70


def death(R):
    """Professional to the end: plants the spade, crosses his arms and sinks into his own grave. The spade stays as the stone."""
    t = Take(R, 40, base=BASE)
    f = t.f
    t.key("root.t", (0, (0, 0, 0)), (9, (0, 0, 0)), (12, (0, -.10, 0), "i"), (15, (0, -.12, 0)), (30, (0, -1.42, 0), "i"), (40, (0, -1.42, 0)))
    t.key("root.r", (0, (0, 0, 0)), (15, (0, 0, 0)), (20, (0, 0, 4)), (25, (0, 0, -4)), (30, (0, 0, 0)))
    t.key("hips.t", (0, None), (2, (0, .010, -.03), "o"), (6, (0, -.040, 0)), (12, (0, -.012, 0)), (40, (0, -.012, 0)))
    t.key("hips.r", (0, None), (2, (-8, 0, 0), "o"), (8, (0, 0, 0)), (40, (0, 0, 0)))
    t.key("spine.r", (0, None), (2, (-6, 0, 0), "o"), (6, (22, 0, 0)), (12, (-2, 0, 0)), (40, (-2, 0, 0)))
    t.key("chest.r", (0, None), (2, (-8, 0, 0), "o"), (6, (22, 0, 0)), (12, (-2, 0, 0)), (40, (-2, 0, 0)))
    t.key("neck.r", (0, None), (2, (-12, 0, 0), "o"), (7, (12, 0, 0)), (13, (0, 10, 0)), (40, (0, 10, 0)))
    t.key("head.r", (0, None), (2, (-26, 10, 8), "o"), (7, (-4, 8, 0)), (13, (-6, 22, 0)), (20, (-12, 26, 0)), (40, (-16, 26, 0)))
    # ram it in at frame 6, let go at 7
    SP.hold(t, [(0, None), (3, (-.02, .33, .30)), (6, (-.02, .06, .40), "i"), (9, (-.02, .10, .38)), (13, (.11, -.10, .13)), (40, (.11, -.10, .13))], [(0, None), (3, 92), (6, 88, "i"), (9, 88), (13, 176), (40, 176)], side=[(0, None), (6, 0), (9, 0), (13, .75), (40, .75)])
    t.hooks["weapon"] = (planted(R, C, (-.14, .785, .40), up=(-.04, 1, -.05), face=(0, 0, 1)), np.clip((f - 4) / 2, 0, 1))
    t.key("grip.R", (0, 1), (7, 1), (10, 0), (14, .1), (40, .1))
    t.key("hand.L", (0, None), (2, (.12, -.10, .22), "o"), (8, (.05, -.20, .20)), (13, (-.10, -.13, .165)), (40, (-.10, -.13, .165)))
    t.key("fing.L", (0, None), (8, (0, -.4, .9)), (13, (-.75, .62, .20)), (40, (-.75, .62, .20)))
    t.key("palm.L", (0, None), (13, (0, -.2, -1)), (40, (0, -.2, -1)))
    t.key("elbow.L", (0, None), (13, (1, -.7, .2)), (40, (1, -.7, .2))); t.key("elbow.R", (0, None), (13, (-1, -.7, .2)), (40, (-1, -.7, .2)))
    t.key("grip.L", (0, .32), (2, -.05, "o"), (13, .1), (40, .1))
    t.key("foot.L", (0, None), (12, (0, 0, 0)), (40, (0, 0, 0))); t.key("foot.R", (0, None), (12, (0, 0, 0)), (40, (0, 0, 0)))
    t.key("foot.L.r", (0, None), (12, (0, 10, 0)), (18, (34, 8, 0)), (40, (34, 8, 0))); t.key("foot.R.r", (0, None), (12, (0, -10, 0)), (18, (34, -8, 0)), (40, (34, -8, 0)))
    t.key("jaw", (0, 5), (2, 30, "o"), (8, 6), (18, 2), (24, 14), (30, 4))
    t.key("lid.L", (0, LL), (2, -32, "l"), (8, 10), (14, 20), (22, 50), (40, 52)); t.key("lid.R", (0, LR), (2, -28, "l"), (8, 14), (14, 26), (23, 50), (40, 52))
    return clip(t, "death", False)


def victory(R):
    """Twirls the spade twice like a drum major, slams it down, tips his chin and leans on it."""
    t = Take(R, 64, True, base=BASE)
    t.key("root.r", (0, (0, 26, 0)))
    t.key("square", (0, 1))
    t.key("hips.t", (0, (0, -.030, 0)), (6, (0, -.050, 0)), (14, (.030, .010, 0)), (22, (-.030, -.010, 0)), (30, (0, .020, -.01)), (34, (0, -.070, .02), "i"), (42, (-.030, -.030, .02)), (54, (-.030, -.026, .02)))
    t.key("hips.r", (0, (-2, 0, 0)), (14, (-6, 0, -6)), (22, (-6, 0, 6)), (30, (-8, 0, 0)), (34, (8, 0, 0), "i"), (42, (0, 0, 8)), (54, (0, 0, 8)))
    t.key("spine.r", (0, (8, 0, 0)), (14, (-4, 0, 5)), (22, (-4, 0, -5)), (30, (-8, 0, 0)), (34, (16, 0, 0), "i"), (42, (8, 0, -6)), (54, (8, 0, -6)))
    t.key("chest.r", (0, (8, 0, 0)), (14, (-6, 0, 4)), (22, (-6, 0, -4)), (30, (-10, 0, 0)), (34, (14, 0, 0), "i"), (42, (6, 0, -4)), (47, (2, 0, -4)), (50, (8, 0, -4)), (53, (2, 0, -4)), (56, (8, 0, -4)))
    t.key("head.r", (0, (-20, 6, 0)), (14, (-18, 8, 8)), (22, (-18, 8, -8)), (30, (-26, 8, 0)), (34, (-4, 6, 0), "i"), (42, (-30, 10, 10)), (50, (-26, 10, 10)), (56, (-32, 10, 10)))
    SP.hold(t, [(0, (-.10, .20, .33)), (8, (-.16, .28, .28)), (28, (-.16, .30, .28)), (31, (-.08, .36, .28)), (34, (-.06, .20, .33), "i"), (54, (-.06, .20, .33))],
            [(0, 88), (6, 70), (18, 448), (28, 808), (34, 808, "i"), (63, 808)], side=[(0, -.05), (8, -.35), (26, -.35), (33, 0)])
    t.key("hand.L", (0, (.10, -.28, .12)), (12, (.24, -.14, .10)), (28, (.24, -.10, .10)), (36, (.12, -.24, .10)), (42, (.115, -.235, -.02)), (56, (.115, -.235, -.02)))
    t.key("fing.L", (0, (0, -.9, .4)), (12, (.7, .3, .6)), (28, (.7, .4, .6)), (42, (-.6, -.6, -.4)), (56, (-.6, -.6, -.4)))
    t.key("palm.L", (0, (-.9, 0, -.3)), (12, (0, -.8, .5)), (28, (0, -.8, .5)), (42, (-.7, .3, .5)), (56, (-.7, .3, .5)))
    t.key("grip.L", (0, .3), (12, 0), (28, 0), (42, .7), (56, .7))
    t.key("jaw", (0, 6), (28, 18), (34, 0, "i"), (44, 22), (48, 10), (51, 24), (54, 10), (57, 22))
    t.key("lid.L", (0, 10), (14, -10), (28, -16), (36, 34), (56, 38)); t.key("lid.R", (0, 16), (14, -4), (28, -10), (36, 38), (56, 42))
    t.key("brow.L", (0, (.8, -8, 0)), (28, (1.6, -10, 0)), (44, (1.8, -10, 0))); t.key("brow.R", (0, (.8, 8, 0)), (28, (1.6, 10, 0)), (44, (1.8, 10, 0)))
    # the spade turns past full circles: same pose, so the loop closes
    return clip(t, "victory", True)


def clips(R):
    return {f.__name__: f(R) for f in (idle, move, attack, hit, cast, ultimate, death, victory)}
