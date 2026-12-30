"""The coffin thrower. Both fists are on the push bar unless a key takes them off it (`hold`); the bar moves with the cart.
arm.r: 0 at rest with the coffin behind the pivot, 90 straight up, more is forward. The coffin shrinks to nothing in the frame it leaves."""
import numpy as np
import classic_catapult as C
from artkit.glb import qrot
from zkit.anim import Take, clip, euler
from zkit.moves import stick_frame, shiver
from zkit.rig import gl

BASE = {
    "hips.t": (0, -.020, -.010), "hips.r": (8, 0, 0), "spine.r": (8, 0, 0), "chest.r": (8, 0, 0), "neck.r": (-2, 0, 0), "head.r": (-16, 0, -3),
    "clav.L": (0, 0, 0), "clav.R": (0, 0, 0), "elbow.L": (.9, -.8, -.45), "elbow.R": (-.9, -.8, -.45), "square": 1,
    "grip.L": .92, "grip.R": .92, "spread.L": 0, "spread.R": 0, "lid.L": 16, "lid.R": 22, "brow.L": (-.2, 10, 0), "brow.R": (-.4, -10, 0),
    "jaw": 3, "foot.L": (.008, 0, .050), "foot.R": (-.008, 0, -.060), "foot.L.r": (0, 12, 0), "foot.R.r": (0, -18, 0),
}
LID = {"L": 16, "R": 22}
CART = gl(np.array([0, C.AXLE[1], 0]) + C.OFF)
BAR = gl(C.BAR + C.OFF)


def hold(t, s, *keys):
    """keys: (frame, None) on the bar, or (frame, place in the world, phi, side, psi[, ease]). Written for the right hand. Call after the cart is keyed."""
    ks = [(k[0], 0.0, None, 90, 50, 0, *k[2:]) if k[1] is None else (k[0], 1.0, *k[1:]) for k in keys] or [(0, 0.0, None, 90, 50, 0)]
    m = np.array([1, 1, 1] if s == "R" else [-1, 1, 1])
    grip = np.array([-.120, BAR[1], BAR[2]])
    v = []
    for i, ch in ((1, "phi"), (3, "phi"), (4, "side"), (5, "psi")):
        t.key(ch, *[(k[0], k[i], *k[6:]) for k in ks])
        v.append(t.c.pop(ch)[:, 0])
    free = [k for k in ks if k[2] is not None] or [(0, 0, grip)]
    # the place in the air is held while the hand travels to and from the bar
    t.key("reach." + s, *[(k[0], k[2], *k[6:]) for k in free])
    a, d, n = stick_frame(*v[1:])
    n1 = t.n + 1
    bar = CART + t.get("cart.t") + qrot(euler(t.get("cart.r")), np.tile(grip * m - CART, (n1, 1)))
    u = v[0][:, None]
    t.c["reach." + s] = bar * (1 - u) + t.c["reach." + s] * m * u - (d * .072 + n * .026) * C.HK * m
    t.c["fing." + s], t.c["palm." + s] = d * m, n * m
    t.key("world." + s, (0, 1))


def face(t, *keys):
    """(frame, lids, brow lift, brow anger, jaw[, ease]); None: at rest."""
    for s, m in (("L", 1), ("R", -1)):
        t.key("lid." + s, *[(k[0], LID[s] if k[1] is None else k[1], *k[5:]) for k in keys])
        t.key("brow." + s, *[(k[0], None if k[1] is None else (k[2], k[3] * m, 0), *k[5:]) for k in keys])
    t.key("jaw", *[(k[0], 2 if k[1] is None else k[4], *k[5:]) for k in keys])


def trunk(t, *keys):
    """(frame, hips.t, hips, spine, chest, neck, head[, ease]); None: at rest."""
    for i, ch in enumerate(("hips.t", "hips.r", "spine.r", "chest.r", "neck.r", "head.r")):
        t.key(ch, *[(k[0], None if len(k) < 7 else k[1 + i], *k[7:]) for k in keys])


def swing(t, *keys):
    """The arm of the machine; the gravestone hangs straight and lags behind."""
    t.key("arm.r", *[(k[0], (k[1], 0, 0), *k[2:]) for k in keys])
    a = t.c["arm.r"][:, 0]
    lag = np.zeros_like(a)
    x, v = a[0], 0.0
    for i in range(len(a)):
        for _ in range(2):
            v = (v + (a[i] - x) * .16) * .90
            x += v
        lag[i] = x
    if not t.loop and not t.section:
        lag = a + (lag - a) * np.clip((t.n - t.f) / 6, 0, 1)
    else:
        lag = a
    t.c["weight.r"] = np.stack([-np.clip(lag, a - 45, a + 45), 0 * a, 0 * a], 1)


def load(t, *keys):
    """1 the coffin lies on the arm, 0 it is gone."""
    t.key("coffin.s", *[(k[0], np.full(3, (k[1] - 1) * .999), *k[2:]) for k in keys])


def cart(t, *keys):
    """(frame, back, up, nose up in degrees[, ease])"""
    t.key("cart.t", *[(k[0], (0, k[2], -k[1]), *k[4:]) for k in keys])
    t.key("cart.r", *[(k[0], (-k[3], 0, 0), *k[4:]) for k in keys])


def body(y=0, z=0, bend=0, head=0, tw=0):
    """Trunk relative to the resting pose: y up, z forward, bend forward in degrees over three joints."""
    return (0, -.020 + y, -.010 + z), (8 + bend * .30, tw * .4, 0), (8 + bend * .35, tw * .3, 0), (8 + bend * .35, tw * .3, 0), (-2 - bend * .2, -tw * .4, 0), (-16 - bend * .45 + head, -tw * .5, -3)


def idle(R):
    """Leans on his bar and breathes; pats the coffin twice, as one calms a horse."""
    t = Take(R, 64, True, base=BASE)
    cart(t, (0, 0, 0, 0), (30, .004, 0, .6), (42, 0, 0, 0), (45, 0, 0, -1.2, "i"), (49, 0, 0, 0), (52, 0, 0, -1.2, "i"), (56, 0, 0, 0))
    trunk(t, (0, *body()), (20, *body(.008, 0, -4, -2)), (38, *body(-.006, .004, 5, 6, 8)), (45, *body(-.010, .008, 7, 8, 10)), (52, *body(-.010, .008, 7, 8, 10)))
    t.key("belly.s", (0, (0, 0, 0)), (20, (.03, .04, .07)), (42, (-.01, -.01, -.02)))
    swing(t, (0, 0), (44, 0), (46, -1.5, "i"), (50, 0), (53, -1.5, "i"), (57, 0))
    t.key("look", (0, (4, 14, 0)), (18, (4, -12, 0)), (34, (14, 0, 0)), (54, (14, 0, 0)))
    face(t, (0, None), (14, None), (17, 46, 0, 8, 3), (20, None), (40, 26, .4, 0, 8), (54, 26, .4, 0, 5), (60, None))
    top = lambda dy: ((-.120, .860 + dy, .100), 60, .6, 10)
    hold(t, "R", (0, None), (30, None), (38, *top(.040)), (45, *top(-.015), "i"), (49, *top(.040)), (52, *top(-.015), "i"), (56, *top(.030)), (63, None))
    hold(t, "L")
    t.key("grip.R", (0, None), (30, None), (38, .2), (56, .2), (63, None))
    return clip(t, "idle", True)


def move(R):
    """Puts his whole weight against the bar, one heavy step after the other."""
    t = Take(R, 36, True, base=BASE)
    v = .0100
    t.gait("R", 1, 14, .090, v, .040, yaw=-16, toe=34, heel=-8)
    t.gait("L", 19, 14, .090, v, .040, yaw=12, toe=34, heel=-8)
    f = lambda k: (k, .012, .000, .4)
    cart(t, (0, .000, 0, 0), (9, -.012, .006, -.8), (18, .000, 0, 0), (27, -.012, .006, -.8))
    trunk(t, (0, *body(-.030, .010, 22, 4, 4)), (9, *body(-.006, .030, 26, 6, 9)), (18, *body(-.030, .010, 22, 4, -4)), (27, *body(-.006, .030, 26, 6, -9)))
    # six spokes: a third of a turn looks the same, the jump back at the end is not seen
    a = np.where(t.f < t.n, t.f * 120.0 / t.n, 0.0)
    t.c["wheel.r"] = np.stack([a, 0 * a, 0 * a], 1)
    swing(t, (0, 0), (5, -1.6), (18, .8), (23, -1.6))
    face(t, (0, 14, -.8, 16, 8), (9, 24, -.6, 16, 14), (18, 14, -.8, 16, 8), (27, 24, -.6, 16, 14))
    for s in "RL":
        hold(t, s)
    return clip(t, "move", True)


def attack(R):
    """Hauls the cart back and sits down on the bar, lets go - the coffin leaves on 19 - and the kick throws both of them back."""
    t = Take(R, 30, base=BASE)
    cart(t, (0, 0, 0, 0), (9, .040, .0, 9), (15, .045, 0, 11), (18, -.030, 0, -5, "i"), (20, .110, .050, 17, "o"), (24, .085, 0, -3, "i"), (27, .030, 0, 1), (30, 0, 0, 0))
    trunk(t, (0,), (9, *body(-.080, -.060, -14, 10)), (15, *body(-.095, -.070, -18, 12)), (18, *body(.010, .020, 24, -4), "i"), (20, *body(.030, -.090, -26, -8), "o"), (24, *body(-.050, -.080, 12, 0)), (30,))
    swing(t, (0, 0), (9, -9), (16, -12), (19, 78, "i"), (20, 118, "l"), (22, 104, "o"), (29, 0))
    load(t, (0, 1), (18, 1), (19, 0, "h"), (24, 0), (29, 1, "b"))
    face(t, (0, None), (9, 30, -.8, 20, 4), (15, 38, -1.0, 24, 2), (18, -20, .6, 8, 34, "i"), (22, -20, .8, 0, 30), (30, None))
    for s in "RL":
        hold(t, s)
    t.key("foot.R", (0, None), (18, None), (20, (-.008, .030, -.110), "o"), (23, (-.008, 0, -.130), "i"), (26, (-.008, .020, -.10)), (30, None))
    t.key("foot.L", (0, None), (18, None), (21, (.008, .035, -.010), "o"), (24, (.008, 0, -.030), "i"), (27, (.008, .018, .02)), (30, None))
    return clip(t, "attack", False, (19,))


def hit(R):
    t = Take(R, 9, base=BASE)
    cart(t, (0, 0, 0, 0), (1, .030, 0, 5, "l"), (5, 0, 0, -1), (9, 0, 0, 0))
    trunk(t, (0,), (1, *body(-.010, -.030, -30, -8, 14), "l"), (3, *body(-.010, -.030, -26, -4, 12)), (6, *body(0, .004, 8, 4, -4)), (9,))
    swing(t, (0, 0), (2, -6, "l"), (5, 3), (9, 0))
    face(t, (0, None), (1, -28, 1.6, -4, 24, "l"), (4, -10, .8, 6, 18), (9, None))
    for s in "RL":
        hold(t, s)
    return clip(t, "hit", False)


def cast(R):
    """Climbs up, both fists over his head, and comes down on the bar with everything he has: hit on 15."""
    t = Take(R, 36, base=BASE)
    cart(t, (0, 0, 0, 0), (6, .010, 0, 3), (11, .010, 0, 4), (13, -.020, 0, -7, "i"), (15, .020, 0, 14, "l"), (17, .150, .080, 25, "o"), (22, .130, 0, -5, "i"), (25, .120, .012, 2), (28, .080, 0, 0), (36, 0, 0, 0))
    trunk(t, (0,), (6, *body(.050, .000, -26, -14)), (11, *body(.075, -.005, -34, -18)), (13, *body(-.110, .030, 40, 10), "i"), (15, *body(-.120, .020, 44, 6)), (18, *body(.040, -.110, -26, -10), "o"), (23, *body(-.090, -.110, 16, 4), "i"), (28, *body(-.060, -.070, 10, 2)), (36,))
    swing(t, (0, 0), (9, -6), (12, -16, "i"), (15, 78, "i"), (16, 122, "l"), (19, 104, "o"), (22, 114), (32, 0))
    load(t, (0, 1), (14, 1), (15, 0, "h"), (27, 0), (33, 1, "b"))
    up = ((-.120, 1.200, -.200), 100, .3, 0)
    for s in "RL":
        hold(t, s, (0, None), (2, None), (7, *up, "o"), (11, *up), (13, None, "i"), (36, None))
    face(t, (0, None), (7, -34, 1.2, 20, 40), (11, -38, 1.2, 24, 44), (13, 30, -1.0, 28, 4, "i"), (17, -28, 1.4, 0, 38, "o"), (26, 10, .2, 6, 14), (36, None))
    for s, m in (("L", 1), ("R", -1)):
        z = BASE["foot." + s][2]
        t.key("foot." + s, (0, None), (15, None), (18, (.010 * m, .070, z - .100), "o"), (22, (.010 * m, 0, z - .120), "i"), (28, (.010 * m, 0, z - .110)), (32, (.010 * m, .022, z - .05)), (36, None))
        t.key("foot." + s + ".r", (0, None), (11, (26, 12 * m, 0)), (13, (0, 12 * m, 0), "i"), (36, None))
    return clip(t, "cast", False, (15,))


def ultimate(R):
    """0-24 lifts the front of the cart and lets it crash down, a grave robber in a fury | 24-54 throws on 31 and on 46, over and over | 54-80 the last and greatest: leaves on 57, then he sinks onto his bar."""
    t = Take(R, 80, section=(24, 54), base=BASE)
    ks = [(0, 0, 0, 0), (9, .040, .040, 24, "o"), (13, .040, .050, 26), (16, 0, 0, -4, "i"), (19, 0, .012, 2), (24, .020, 0, 6)]
    bs = [(0,), (9, *body(-.060, -.080, -30, -16)), (13, *body(-.060, -.085, -32, -18)), (16, *body(-.080, .030, 34, -6), "i"), (24, *body(-.070, -.030, -8, 4))]
    ar = [(0, 0), (9, -6), (16, 0), (18, -5), (24, -10)]
    ld = [(0, 1), (24, 1)]
    fc = [(0, None), (9, -30, .4, 26, 44, "o"), (16, 8, -1.0, 30, 6, "i"), (24, -10, -1.0, 28, 12)]
    for h in (31, 46):
        ks += [(h - 2, -.015, 0, -5, "i"), (h + 1, .070, .036, 15, "o"), (h + 4, .055, 0, -3, "i"), (h + 8, .020, 0, 6)]
        bs += [(h - 2, *body(-.010, .020, 26, -6), "i"), (h + 1, *body(.020, -.080, -22, -8), "o"), (h + 5, *body(-.060, -.060, 6, 0)), (h + 8, *body(-.070, -.030, -8, 4))]
        ar += [(h - 3, -13), (h, 76, "i"), (h + 1, 114, "l"), (h + 3, 98, "o"), (h + 8, -10)]
        ld += [(h - 1, 1), (h, 0, "h"), (h + 4, 0), (h + 8, 1)]
        fc += [(h - 1, 24, -1.0, 30, 4), (h + 1, -34, -.6, 24, 40, "o"), (h + 8, -10, -1.0, 28, 12)]
    ks += [(55, .020, 0, 9), (57, .030, 0, 16, "i"), (59, .170, .100, 28, "o"), (64, .150, 0, -5, "i"), (68, .140, .010, 2), (72, .100, 0, 0), (80, 0, 0, 0)]
    bs += [(55, *body(-.110, .010, 34, 0)), (57, *body(-.030, -.040, 0, -8), "l"), (60, *body(.050, -.130, -30, -12), "o"), (65, *body(-.120, -.120, 26, 10), "i"), (72, *body(-.110, -.060, 34, 14)), (80,)]
    ar += [(55, -18), (57, 76, "i"), (58, 124, "l"), (61, 104, "o"), (65, 114), (76, 0)]
    ld += [(56, 1), (57, 0, "h"), (70, 0), (77, 1, "b")]
    fc += [(55, 30, -1.0, 30, 2), (58, -40, 1.6, 0, 46, "o"), (66, 30, .8, -6, 30), (73, 36, .4, -4, 20), (80, None)]
    cart(t, *ks)
    trunk(t, *bs)
    swing(t, *ar)
    load(t, *ld)
    face(t, *fc)
    for s, m in (("L", 1), ("R", -1)):
        hold(t, s)
        z = BASE["foot." + s][2]
        t.key("foot." + s, (0, None), (24, (.014 * m, 0, z)), (54, (.014 * m, 0, z)), (57, (.014 * m, 0, z)), (60, (.014 * m, .080, z - .110), "o"), (64, (.014 * m, 0, z - .130), "i"), (71, (.014 * m, 0, z - .120)), (76, (.010 * m, .022, z - .05)), (80, None))
    return clip(t, "ultimate", False, (31, 46))


def death(R):
    """The arm comes loose, hits him over the head and lays him out behind his cart, which sinks to one side."""
    t = Take(R, 38, base=BASE)
    cart(t, (0, 0, 0, 0), (4, .020, 0, 8, "o"), (9, -.020, 0, -4, "i"), (38, -.020, 0, -4))
    t.key("cart.r", (0, (0, 0, 0)), (4, (-8, 0, 0), "o"), (9, (3, 0, 0), "i"), (13, (3, 0, 0)), (20, (6, 0, 9), "i"), (23, (5, 0, 6)), (26, (6, 0, 9), "i"), (38, (6, 0, 9)))
    swing(t, (0, 0), (4, 46, "o"), (8, -14, "i"), (11, -4, "o"), (14, -14, "i"), (38, -14))
    flat = ((0, -.315, -.190), (-84, 0, 0), (-4, 0, 0), (-4, 0, 0), (-6, 0, 0))
    trunk(t, (0,), (4, *body(.010, -.010, -20, -14)), (8, *body(-.060, .010, 40, 26), "i"), (12, *body(-.080, -.080, -20, -6)), (18, *flat, (-10, 0, 0), "i"), (21, (0, -.285, -.195), (-80, 0, 0), (4, 0, 0), (6, 0, 0), (8, 0, 0), (6, -8, 0), "o"), (25, *flat, (-6, -18, 0), "i"), (38, *flat, (-6, -26, 0)))
    face(t, (0, None), (4, -36, 1.8, -8, 34, "o"), (8, 40, -.6, 10, 2, "i"), (12, -10, 1.2, -6, 30), (19, 50, .2, 4, 12, "i"), (38, 54, .4, 0, 16))
    for s in "RL":
        k = 1 if s == "R" else -1
        hold(t, s)
        t.key("world." + s, (0, 1), (7, 1), (12, 0), (38, 0))
        t.key("hand." + s, (0, (-.10 * k, .02, .24)), (12, (-.18 * k, .10, .20)), (18, (-.26 * k, .16, -.02), "i"), (22, (-.26 * k, .20, .04), "o"), (26, (-.28 * k, .02, -.10), "i"), (38, (-.28 * k, .02, -.10)))
        t.key("grip." + s, (0, None), (7, None), (12, .1), (38, .35))
    t.key("foot.L", (0, None), (11, None), (16, (.020, .080, .160)), (20, (.020, .050, .190)), (25, (.020, 0, .170), "i"), (38, (.020, 0, .170)))
    t.key("foot.R", (0, None), (11, None), (17, (-.020, .130, .120)), (21, (-.020, .100, .160)), (27, (-.020, 0, .130), "i"), (38, (-.020, 0, .130)))
    t.key("foot.L.r", (0, None), (11, None), (18, (-40, 20, 0)), (25, (-52, 26, 0)), (38, (-52, 30, 0)))
    t.key("foot.R.r", (0, None), (11, None), (18, (-40, -20, 0)), (27, (-46, -30, 0)), (38, (-46, -36, 0)))
    return clip(t, "death", False, ground=(24, 38))


def victory(R):
    """Bounces the cart like a pram and throws a fist into the air."""
    t = Take(R, 60, True, base=BASE)
    t.key("root.r", (0, (0, 24, 0)))
    ks, bs = [], []
    for f in (0, 15, 30, 45):
        ks += [(f, 0, 0, 0), (f + 6, .015, .035, 13, "o"), (f + 11, 0, 0, -3, "i")]
        bs += [(f, *body(-.050, 0, 8, 0)), (f + 6, *body(.030, -.030, -16, -10, 8 if f % 30 else -8), "o"), (f + 11, *body(-.060, 0, 12, 0), "i")]
    cart(t, *ks)
    trunk(t, *bs)
    swing(t, *[k for f in (0, 15, 30, 45) for k in ((f, 0), (f + 6, -5, "o"), (f + 11, 3, "i"))])
    face(t, (0, 24, .6, -6, 14), (6, 40, 1.2, -10, 36, "o"), (15, 24, .6, -6, 14), (21, 40, 1.2, -10, 36, "o"), (30, 10, .8, 0, 14), (36, -10, 1.2, 6, 44, "o"), (45, 10, .8, 0, 14), (51, -10, 1.2, 6, 44, "o"))
    for s in "RL":
        hold(t, s)
    return clip(t, "victory", True)


def clips(R):
    return {f.__name__: f(R) for f in (idle, move, attack, hit, cast, ultimate, death, victory)}
