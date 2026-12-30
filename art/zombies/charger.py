"""charger: the gate crasher. A bull of a man with a door knocker through his flat nose and no neck at all;
he carries an iron-shod gatepost by its two door handles. Bandaged shoulders, torn plum singlet, belt with a lock plate, one iron-toed boot, one bare foot."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, torus, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "charger"
AO_ALONE = ("post", "irons", "egg", "stub", "bull", "door.L", "door.R", "horns", "tail", "bundle", "flags", "roof", "ram")
B = Body(
    hips=(0, .030, .430), spine=(0, .032, .520), chest=(0, .040, .660), neck=(0, -.030, .815), head=(0, -.100, .880),
    head_o=(0, -.190, .955), clav=(.055, .030, .775), shoulder=(.215, .040, .755), elbow=(.345, .070, .590), wrist=(.440, .010, .430),
    hip=(.092, .032, .395), knee=(.122, -.018, .240), ankle=(.128, .036, .084), toe=(.142, -.082, .028),
    arm_r=(.078, .064, .074, .052), leg_r=(.080, .062, .060, .046), hand_s=1.98, foot_s=1.46, finger_fan=.20)
J, O = B.J, B.head_o
HK = B.p["hand_s"]
HS = 1.24
# bull: wide flat muzzle, small eyes far apart under one heavy brow, ears like dropped horns
H = Head(cranium=(.128, .118, .098), cranium_c=(0, .026, .058), face=(.128, .108, .092), face_c=(0, -.018, -.022),
         jowl=(.074, .086, .066), jowl_c=(.072, -.030, -.082), chin=(.098, .070, .044), chin_c=(0, -.070, -.112),
         eye_c=(.064, -.098, .034), eye_r=.0315, socket=.041, brow_z=.066, brow_out=.027,
         nose=[(0, -.112, .018), (0, -.132, -.004), (0, -.142, -.022)], nose_r=[.026, .034, .036], nostril=.0125,
         mouth_z=-.092, mouth_w=.084, mouth_h=.012, mouth_sag=.012, mouth_y=-.104, mouth_deep=.095, mouth_skew=.004, lip=.0095,
         ear=(.018, .034, .058), ear_c=(.150, .036, .016), ear_yaw=48, ear_tilt=-58, ear_notch=True,
         neck_r=.090, neck_to=(0, .120, -.120))
SKIN_C = (.235, .200, .335)
SINGLET, BELT_C, IRON, WOOD = (.095, .030, .068), (.150, .068, .044), (.135, .118, .155), (.215, .112, .068)
RAG = (.300, .235, .175)
BRASS = (.800, .430, .110)


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


def head_skin(P):
    return H.skin(hs(P)) * S.F(HS)


def head_colour(P):
    Q = hs(P)
    A = S.absx(Q)
    c = skin_colour(P, SKIN_C)
    e = H.p["eye_c"]
    c = blend(c, (.150, .050, .110), .85 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .004), (.044, .05, .036))))
    c = blend(c, (.500, .185, .215), .70 * sstep(.030, -.012, ell(Q, (0, -.142, -.022), (.052, .040, .034))))
    c = blend(c, (.470, .190, .240), .50 * sstep(.045, .0, ell(A, (.094, -.070, -.040), (.034, .04, .032))))
    c = blend(c, (.340, .125, .185), .75 * sstep(.013, .003, np.abs(H.mouth_d(Q))) * (Q[:, 1] < -.05))
    c = blend(c, (.230, .165, .250), .45 * sstep(-.050, -.100, Q[:, 2]) * (Q[:, 1] < .02))
    return blend(c, (.055, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))


def knocker(P):
    """Brass door knocker through the septum."""
    Q = hs(P)
    d = torus(Q, (0, -.182, -.080), .054, .0135, S.rot(80, 0, 0))
    d = smin(d, ell(Q, (0, -.194, -.134), (.026, .017, .017)), .006)
    return d * S.F(HS)


def headband(P):
    """Bandage round the skull with a loose end, over a bump the size of an egg."""
    Q = hs(P)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    h = Q[:, 2] - .108 + .28 * (Q[:, 1] - .02) + .10 * Q[:, 0]
    d = smax(sk - .012 - .004 * np.abs(np.sin(h * 130 + .8)), np.abs(h) - .027, .010)
    d = smin(d, tube(Q, [(-.100, .092, .086), (-.128, .130, .060), (-.126, .152, .010)], [.018, .015, .017]), .010)
    return smax(d, -(sk - .003), .003) * S.F(HS)


def bump_egg(P):
    """Two swellings from years of opening doors with the forehead. They have grown exactly where a bull has horns."""
    A = S.absx(hs(P))
    return tube(A, [(.080, .002, .100), (.126, -.004, .118), (.156, -.012, .152), (.158, -.020, .200)], [.038, .034, .026, .014], sub=6) * S.F(HS)


def bump_colour(P):
    return blend(col(np.array(SKIN_C) * 1.05, len(P)), (.520, .130, .170), .90 * sstep(.125, .185, hs(P)[:, 2]))


# ------------------------------------------------------------------ arms: bare and enormous, forearm of the right one wrapped
def arm_skin(s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]

    def f(P):
        Q = B.side(P, s)
        d = B.arm(Q)
        d = smin(d, ell(Q, a + (.018, -.010, .012), (.105, .105, .100)), .05)                                   # deltoid
        d = smin(d, ell(Q, a + (b - a) * .55 + (.012, -.034, .010), (.060, .058, .086), S.rot(0, -38, 0)), .035)  # biceps
        d = smin(d, ell(Q, b + (w - b) * .30 + (.012, .006, .010), (.068, .070, .092), S.rot(10, -32, 0)), .035)
        d = smin(d, B.hand(Q), .026)
        ax = (w - b) / np.linalg.norm(w - b)
        t = (Q - b.astype(S.F)) @ ax.astype(S.F)
        L = float(np.linalg.norm(w - b))
        if s > 0:
            v = (t - L * .72) / .026 + .35 * np.sin(np.arctan2(Q[:, 1] - b[1], Q[:, 0] - b[0] - .6 * t))
            in_ = sstep(-1.75, -1.6, v) * sstep(1.75, 1.6, v)
            d = d - in_ * (.006 + .005 * np.abs(np.sin(np.pi * v * .86)) ** .6)
        return smax(d, .070 - Q[:, 0], .010)
    return f


def arm_colour(s):
    b, w = J["elbow.L"], J["wrist.L"]
    base = hand_colour(B, s, SKIN_C)

    def f(P):
        Q = B.side(P, s)
        c = base(P)
        ax = (w - b) / np.linalg.norm(w - b)
        t = (Q - b.astype(S.F)) @ ax.astype(S.F)
        c = blend(c, (.300, .200, .330), .40 * sstep(.02, -.16, t))
        if s > 0:
            L = float(np.linalg.norm(w - b))
            v = (t - L * .72) / .026 + .35 * np.sin(np.arctan2(Q[:, 1] - b[1], Q[:, 0] - b[0] - .6 * t))
            c = blend(c, RAG, sstep(-1.8, -1.65, v) * sstep(1.8, 1.65, v))
        return c
    return f


# ------------------------------------------------------------------ torso: a wedge
def torso_vol(P):
    d = ell(P, (0, .044, .700), (.218, .160, .140))
    d = smin(d, ell(S.absx(P), (.105, .030, .800), (.120, .105, .075), S.rot(0, 24, 0)), .06)         # trapezius, higher than the ears
    d = smin(d, ell(P, (0, .010, .545), (.172, .148, .105)), .07)
    return smin(d, ell(P, (0, .026, .420), (.158, .134, .085)), .06)


def torso(P):
    """Skin and singlet in one piece; the cloth edge is raised."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = torso_vol(P)
    A = S.absx(P)
    d = smin(d, ell(A, (.085, -.098, .705), (.088, .040, .062), S.rot(0, 0, 14)), .035)                # chest plates
    m = cloth_mask(P)
    low = sstep(.60, .52, z)
    d = d - .0105 * m + m * .0085 * crease((z - .5) * 84 + np.abs(x) * 30 + 1.6 * S.noise(P, 6, 7), 2.2) * sstep(.66, .60, z)
    d = d + m * .0080 * crease(z * 70 + 24 * np.abs(x) + 1.5 * S.noise(P, 6, 4), 2.2) * sstep(.04, .10, y)
    d = d + .0045 * (1 - m) * np.exp(-(x / .012) ** 2) * (y < 0) * sstep(.62, .68, z)
    return smax(d, .355 - z, .01)


def cloth_mask(P):
    """Singlet: round scoop in front, smaller one behind, wide torn armholes."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    f = sstep(.05, .0, y)
    cz, rx, rz = mix(.850, .840, f), mix(.070, .088, f), mix(.092, .155, f)
    scoop = (np.hypot(x / rx, (z - cz) / rz) - 1) * .075
    scoop = np.where(z > cz, (x / rx - 1) * .075, scoop)
    hole = .178 + .034 * np.cos(np.clip((z - .72) / .16, -1, 1) * np.pi) * -1 + .014
    e = np.minimum(scoop, hole - x) + .005 * S.noise(P, 24, 3)
    return sstep(-.004, .006, e)


def torso_colour(P):
    m = cloth_mask(P)
    c = skin_colour(P, SKIN_C)
    c = blend(c, (.300, .200, .330), .45 * sstep(.74, .88, P[:, 2] + .3 * (P[:, 1] - .05)))
    s = col(SINGLET, len(P)) * (1.25 + .25 * S.fbm(P, 5, 2, 4))[:, None]
    s = blend(s, (.230, .070, .095), .85 * stripes(np.arctan2(P[:, 0], -P[:, 1]) * 5 / (2 * np.pi) + .5, .16) * (P[:, 1] > 0))
    x, z = P[:, 0], P[:, 2]
    p = np.maximum(np.abs((x - .060) + .2 * (z - .56)) - .042, np.abs(z - .560) - .036) + .003 * S.noise(P, 30, 5)
    s = blend(s, np.array(COPPER) * 1.05, .95 * sstep(.003, -.003, p) * (P[:, 1] < 0))
    return blend(c, s, m)


def pads(P):
    """Bandage wound round both shoulders and across the back: this is where the post usually lies."""
    d = np.full(len(P), 1., dtype=S.F)
    a, b = J["shoulder.L"], J["elbow.L"]
    for s in (1, -1):
        Q = B.side(P, s)
        ax = np.array([.70, .05, -.55])
        ax /= np.linalg.norm(ax)
        D = Q - (a + np.array([.020, -.004, .010])).astype(S.F)
        t = D @ ax.astype(S.F)
        body = ell(Q, a + (.018, -.010, .012), (.105, .105, .100))
        th = np.arctan2(D[:, 1], D @ np.cross(ax, (0, 1, 0)).astype(S.F))
        v = t / .034 + .5 * np.sin(th + s)
        g = smax(body - .016 - .007 * np.abs(np.sin(np.pi * v * .75)) ** .6, np.abs(v) - 1.75, .02)
        d = np.minimum(d, g)
    A = B.side(P, -1)
    d = smin(d, tube(A, [(.300, .080, .680), (.330, .110, .620), (.318, .116, .560)], [.019, .016, .018]), .012)
    return d


def pads_colour(P):
    c = col(RAG, len(P)) * (1 + .14 * S.fbm(P, 9, 2, 3))[:, None]
    return blend(c, (.330, .130, .120), .55 * sstep(.25, .6, S.fbm(P, 8, 2, 14)))


BZ = .452


def belt(P):
    d0 = torso_vol(P)
    z = P[:, 2] - BZ - .012 * np.sin(np.arctan2(P[:, 0], -P[:, 1]) + .5)
    d = smax(np.abs(d0 - .016) - .0105, np.abs(z) - .037, .008)
    pl = rbox(P, (.012, -.142, BZ + .002), (.056, .020, .060), .012, S.rot(6, 5, 0))            # a whole door lock as buckle
    kh = np.minimum(np.hypot(P[:, 0] - .012, P[:, 2] - BZ - .014) - .0125, np.maximum(np.abs(P[:, 0] - .012) - .0058, np.abs(P[:, 2] - BZ + .010) - .020))
    pl = smax(pl, -np.maximum(kh, P[:, 1] + .150), .003)
    knob = ball(P, (.052, -.176, BZ + .034), .016)
    return smin(smin(d, pl, .004), knob, .006)


def on_plate(P):
    return rbox(P, (.012, -.142, BZ + .002), (.056, .030, .060), .012, S.rot(6, 5, 0)) < .004


def belt_colour(P):
    c = col(BELT_C, len(P)) * (1.1 + .2 * S.fbm(P, 9, 2, 3))[:, None]
    pl = on_plate(P) | (P[:, 1] < -.160)
    kh = np.minimum(np.hypot(P[:, 0] - .012, P[:, 2] - BZ - .014) - .0135, np.maximum(np.abs(P[:, 0] - .012) - .0068, np.abs(P[:, 2] - BZ + .010) - .021))
    br = blend(col(BRASS, len(P)), (.300, .120, .060), .6 * sstep(0, .5, S.fbm(P, 13, 2, 8)))
    c = np.where(pl[:, None], br, c)
    return blend(c, (.030, .018, .025), sstep(.001, -.002, kh) * pl)


# ------------------------------------------------------------------ legs and feet
def trousers(P):
    z = P[:, 2]
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        Q = B.side(P, s)
        h, k, a = J["hip.L"], J["knee.L"], J["ankle.L"]
        en = k + (a - k) * (.60 if s > 0 else .34)
        g = tube(Q, [h, (h + k) / 2, k + (0, -.008, 0), en], [.104, .098, .088, .088], sub=5)
        th = np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1]))
        amp = .0130 * np.exp(-((z - .245) / .05) ** 2) + .0060
        g = g + amp * crease(z * 96 + 1.5 * np.sin(th + s) + 2.3 * S.noise(Q, 7, 12 + s), 2.0) - amp * .3
        g = smax(g, en[2] + .014 * np.sin(th * 3 + s) + .012 * S.noise(Q, 24, 6 + s) - z, .006)
        d = np.minimum(d, g)
    d = smin(d, ell(P, (0, .026, .405), (.150, .126, .060)), .03)
    return smax(d, z - .425, .01)


def trousers_colour(P):
    c = col((.085, .078, .150), len(P)) * (1.15 + .22 * S.fbm(P, 5, 2, 4))[:, None]
    p = np.maximum(np.abs(P[:, 0] - J["knee.R"][0]) - .046, np.abs(P[:, 2] - .262) - .036) + .003 * S.noise(P, 30, 5)
    c = blend(c, np.array(ROSE) * .95, .95 * sstep(.003, -.003, p) * (P[:, 1] < 0))
    return blend(c, (.215, .130, .085), .5 * sstep(.19, .12, z_(P)))


def z_(P):
    return P[:, 2] + .02 * S.fbm(P, 16, 2, 3)


AX, AY = J["ankle.L"][0], J["ankle.L"][1]


def boot(P):
    d = tube(P, [(AX, AY, .185), (AX, AY, .120), (AX, AY + .002, .064)], [.070, .066, .062])
    d = smin(d, ell(P, (AX + .004, AY - .045, .050), (.070, .112, .054)), .032)
    d = smin(d, ell(P, (AX + .010, AY - .126, .056), (.076, .070, .058)), .026)
    d = d + .0065 * crease(P[:, 2] * 120 + 1.6 * S.noise(P, 10, 3)) * sstep(.090, .112, P[:, 2]) * sstep(.172, .150, P[:, 2])
    toe = ell(P, (AX + .010, AY - .134, .056), (.084, .070, .064))                       # riveted iron cap
    d = smin(d, smax(toe, P[:, 1] - AY + .100, .006), .003)
    d = smin(d, smax(np.abs(P[:, 2] - .015) - .015, d - .010, .006), .004)
    d = smin(d, torus(P, (AX, AY, .182), .064, .0145), .006)
    d = smax(d, P[:, 2] - .194, .010)
    return smax(d, .001 - P[:, 2], .006)


def boot_colour(P):
    c = col(BELT_C, len(P)) * (1.25 + .16 * S.fbm(P, 9, 2, 3))[:, None]
    c = blend(c, np.array(IRON) * 1.35, .95 * (P[:, 1] < AY - .098))
    c = blend(c, (.330, .250, .200), sstep(.030, .026, P[:, 2]))
    return blend(c, (.215, .130, .085), .45 * sstep(.07, .03, P[:, 2]))


def foot_r(P):
    Q = S.mirror(P)
    return smin(smax(B.leg(Q), Q[:, 2] - .245, .006), B.foot(Q), .018)


def foot_r_colour(P):
    Q = S.mirror(P)
    c = skin_colour(P, SKIN_C)
    c = blend(c, (.150, .095, .120), .85 * B.toenails(Q))
    return blend(c, (.215, .130, .085), .55 * sstep(.045, .0, z_(P)))


# ------------------------------------------------------------------ the gatepost. a along the post (thumbs point to the ram end),
# b palm normal, c finger direction: the post hangs below the fists on two door handles.
_M = B.hand_R * np.array([-1, 1, 1])[:, None]
BU, BN, BD = _M[:, 0], _M[:, 1], _M[:, 2]
GRIP = J["wrist.R"] + BD * .072 * HK + BN * .026 * HK
PC = .118                 # post axis below the fist
A0, A1 = -.420, .900      # tail and ram face along a
SLIDE = .335              # second handle


def loc(P):
    Q = P - GRIP.astype(S.F)
    return np.stack([Q @ BU.astype(S.F), Q @ BN.astype(S.F), Q @ BD.astype(S.F)], 1)


def wor(p):
    p = np.asarray(p, float)
    return GRIP + p[..., :1] * BU + p[..., 1:2] * BN + p[..., 2:3] * BD


def lbox(lo, hi):
    c = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[k][2]] for i in (0, 1) for j in (0, 1) for k in (0, 1)], float)
    w = wor(c)
    return w.min(0) - .01, w.max(0) + .01


def square(b, c, r, k):
    q = np.maximum(np.stack([np.abs(b), np.abs(c)], 1) - np.reshape(np.asarray(r, dtype=S.F) - k, (-1, 1)), 0)
    return np.hypot(q[:, 0], q[:, 1]) - k


def post(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    r = .078 + .004 * np.sin(a * 9 + 1)
    d = square(b, c, r, .030) + .0040 * crease(np.arctan2(b, c) * 5 + a * 4 + 2.4 * S.noise(L, (3, 14, 14), 2), 1.4)
    # torn out of the ground: ragged tail
    tail = A0 + .050 * S.noise(np.stack([b, c, 0 * a], 1), 24, 3) + .25 * b
    d = smax(d, tail - a, .008)
    d = smax(d, a - .800, .008)
    # a chewed corner and a piece of the door still nailed on
    d = smax(d, -(S.ln(np.stack([a - .20, b - .085, c - .080], 1)) - .040), .008)
    plank = rbox(np.stack([a, b, c], 1), (.470, -.020, .150), (.115, .026, .100), .010, S.rot(0, 0, 0))
    plank = smax(plank, c - .205 - .030 * S.noise(np.stack([a, b, 0 * a], 1), 18, 5) + .22 * (a - .47), .006)
    return smin(d, plank, .004)


def post_colour(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    g = .5 + .5 * np.sin(np.arctan2(b, c) * 5 + a * 4 + 2.4 * S.noise(L, (3, 14, 14), 2) + np.pi)
    o = col(WOOD, len(P)) * (.88 + .34 * g + .2 * S.fbm(L, (3, 12, 12), 2, 5))[:, None]
    paint = sstep(-.05, .22, S.fbm(L, (5, 9, 9), 3, 9)) * (np.maximum(np.abs(b), np.abs(c)) > .060)
    o = blend(o, (.265, .078, .050), .85 * paint * (c > -.2))                                     # old door paint, flaking
    o = blend(o, (.520, .330, .200), .85 * sstep(A0 + .07, A0 + .01, a))
    return blend(o, (.520, .330, .200), .8 * sstep(.175, .200, c))


def irons(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    sq = square(b, c, .078, .030)
    d = np.full(len(P), 1., dtype=S.F)
    # the ram: a blunt iron head with a rolled lip, dented
    head = smax(square(b, c, .108 - .10 * np.maximum(a - .84, 0), .046) + .010 * np.exp(-(S.ln(np.stack([a - .84, b + .09, c - .05], 1)) / .05) ** 2), np.maximum(.700 - a, a - A1), .016)
    head = smin(head, np.hypot(square(b, c, .104, .046), a - .715) - .016, .006)
    d = np.minimum(d, head)
    for x, w in ((.560, .024), (.140, .026), (-.250, .026)):
        d = np.minimum(d, smax(np.abs(sq - .006) - .0085, np.abs(a - x) - w, .005))
    # two forged door handles on back plates
    for x in (0, SLIDE):
        Q = np.stack([a - x, b, L[:, 2]], 1)
        bar = tube(Q, [(-.098, 0, .040), (-.092, 0, .010), (-.055, 0, -.002), (0, 0, 0), (.055, 0, -.002), (.092, 0, .010), (.098, 0, .040)], [.0165, .0170, .0185, .0195, .0185, .0170, .0165], sub=4)
        foot = np.minimum(rbox(Q, (-.098, 0, .042), (.030, .034, .012), .009), rbox(Q, (.098, 0, .042), (.030, .034, .012), .009))
        d = np.minimum(d, smin(bar, foot, .008))
    # hinge that used to hold the door
    d = np.minimum(d, rbox(np.stack([a, b, c], 1), (.470, -.054, .120), (.036, .012, .090), .008))
    return d


def irons_colour(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    o = col(IRON, len(P)) * (1.15 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    o = blend(o, np.array(COPPER) * .85, .75 * sstep(-.05, .35, S.fbm(P, 7, 3, 12)) * (a < .84))
    o = blend(o, (.560, .540, .610), .80 * sstep(.855, .892, a) * (.6 + .4 * S.fbm(P, 14, 2, 7)))
    grip = np.minimum(np.abs(a), np.abs(a - SLIDE)) < .06
    return blend(o, (.480, .240, .120), .8 * grip * (L[:, 2] < .025))


def irons_bump(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    m = np.zeros(len(P), dtype=S.F)
    u = np.where(np.abs(b) > np.abs(c), c, b)
    for x in (.560, .140, -.250, .755):
        m = np.maximum(m, sstep(.0165, .0110, np.hypot(np.abs(u) - .042, a - x)))
    return .0075 * np.sqrt(np.clip(m, 0, 1))


def irons_metal(P):
    g = irons_colour(P)
    return np.clip(.75 - 3.0 * np.maximum(g[:, 0] - g[:, 2], 0), .10, .8)


# ================================================================== star parts (ART.md section 5): from one gatepost to a siege engine.
# 2 iron bull head on the ram | 3 doors on the shoulders, chain dragging behind | 4 three posts in a bundle, torn flags, iron horns | 5 siege roof and giant ram
def bull_loc(P, p):
    L = loc(P)
    return np.stack([L[:, 1], L[:, 0] - p["a0"], PC + p["drop"] - L[:, 2]], 1) / S.F(p["k"])          # side, forward, up


# drop: how far the head hangs below the post axis; the giant one is carried by its scruff, so it stays short
BULLS = {"bull": dict(k=1.0, a0=.365, w=1.0, drop=0), "ram": dict(k=1.32, a0=.085, w=.86, drop=.120)}
BULL_RING = (0, .398, -.088)


def bull_eye(Q):
    return ell(S.absx(Q), (.094, .235, .060), (.030, .036, .024), S.rot(0, 0, -24))


def bull(name):
    p = BULLS[name]

    def f(P):
        Q = bull_loc(P, p)
        A = S.absx(Q)
        d = ell(Q, (0, .110, .015), (.152, .185, .150))
        d = smin(d, ell(Q, (0, .290, -.045), (.106, .115, .088)), .05)                        # muzzle
        d = smin(d, ell(A, (.080, .180, -.070), (.070, .110, .070)), .04)                     # jaw plates
        d = smin(d, tube(A, [(0, .268, .092), (.070, .250, .108), (.140, .180, .088)], [.026, .034, .020]), .014)      # angry brow
        d = smax(d, -ell(A, (.098, .262, .056), (.036, .044, .026), S.rot(0, 0, -24)), .010)
        d = smax(d, -ell(A, (.044, .402, -.030), (.020, .022, .018)), .008)
        d = smax(d, -np.maximum(np.abs(Q[:, 2] + .098) - .010, .235 - Q[:, 1]), .006)          # mouth slit
        d = smin(d, smax(np.abs(square(Q[:, 0], Q[:, 2], .128, .050)) - .020, np.abs(Q[:, 1] + .035) - .034, .008), .010)    # collar
        d = smin(d, ell(A, (.176, .070, .062), (.062, .026, .034), S.rot(0, 24, 0)), .012)     # ears
        w = p["w"]
        h = tube(A, [(.092 * w, .100, .105), (.185 * w, .095, .150), (.245 * w, .150, .245), (.232 * w, .235, .345), (.200 * w, .300, .395)], [.052, .050, .042, .026, .007], sub=6)
        d = smin(d, h, .014)
        for x, y, z in ((.0, .205, .152), (.062, .060, .160), (.118, .290, -.052), (.126, .100, -.095)):          # rivets
            d = smin(d, ball(A, (x, y, z), .0165), .004)
        d = np.minimum(d, bull_eye(Q))
        r = torus(Q, BULL_RING, .050, .0135, S.rot(78, 0, 0))
        return np.minimum(d, r) * S.F(p["k"])
    return f


def bull_colour(name):
    p = BULLS[name]

    def f(P):
        Q = bull_loc(P, p)
        A = S.absx(Q)
        o = iron_colour(P, .45) * 1.12
        o = blend(o, (.560, .540, .620), .55 * sstep(.05, .13, Q[:, 2]) * (.5 + .5 * S.fbm(P, 8, 2, 3)))
        o = blend(o, (.560, .540, .620), .75 * sstep(.330, .400, Q[:, 1]) * (Q[:, 2] < .05))
        horn = sstep(.150, .190, Q[:, 2]) * (np.abs(Q[:, 0]) > .05)
        o = blend(o, (.560, .430, .310), .95 * horn)
        o = blend(o, (.720, .150, .110), .90 * sstep(.300, .390, Q[:, 2]))
        o = blend(o, (.050, .035, .050), .85 * sstep(.012, .0, np.abs(Q[:, 2] + .098)) * (Q[:, 1] > .235))
        o = blend(o, BRASS, sstep(.020, .016, torus(Q, BULL_RING, .050, .0, S.rot(78, 0, 0))))
        return blend(o, (.980, .500, .070), sstep(.004, -.001, bull_eye(Q)))
    return f


def bull_glow(name):
    p = BULLS[name]
    return lambda P: np.array((.980, .500, .070), dtype=S.F)[None] * sstep(.004, -.001, bull_eye(bull_loc(P, p)))[:, None]


def stub(P):
    """From two stars on: the post sawn short and twice bound, all the weight sits in the head."""
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    d = square(b, c, .088, .032) + .0045 * crease(np.arctan2(b, c) * 5 + a * 4 + 2.4 * S.noise(L, (3, 14, 14), 2), 1.4)
    d = smax(d, np.maximum(-.290 + .050 * S.noise(np.stack([b, c, 0 * a], 1), 24, 3) + .25 * b - a, a - .420), .008)
    sq = square(b, c, .088, .032)
    for x, w in ((-.165, .028), (.168, .030), (.365, .034)):
        d = smin(d, smax(np.abs(sq - .008) - .0100, np.abs(a - x) - w, .005), .003)
    for x in (0, SLIDE):
        Q = np.stack([a - x, b, L[:, 2]], 1)
        bar = tube(Q, [(-.098, 0, .034), (-.092, 0, .010), (-.055, 0, -.002), (0, 0, 0), (.055, 0, -.002), (.092, 0, .010), (.098, 0, .034)], [.0165, .0170, .0185, .0195, .0185, .0170, .0165], sub=4)
        d = smin(d, bar, .010)
    return d


def stub_iron(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    m = np.zeros(len(P), dtype=S.F)
    for x, w in ((-.165, .028), (.168, .030), (.365, .034)):
        m = np.maximum(m, sstep(w + .005, w, np.abs(a - x)) * sstep(.004, .009, square(b, c, .088, .032)))
    return np.maximum(m, sstep(.034, .026, L[:, 2]))


def stub_colour(P):
    a = loc(P)[:, 0]
    o = blend(post_colour(P), (.520, .330, .200), .85 * sstep(-.225, -.275, a))
    return blend(o, iron_colour(P, .55), stub_iron(P))


# two more posts slung under the first one, sharpened, each a different length
EXTRA = ((.094, .138, -.230, .690), (-.090, .132, -.280, .580))
LASH = (-.120, .110, .315)


def bundle(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    d = np.full(len(P), 1., dtype=S.F)
    al = square(b, c, .080, .030)
    for i, (bo, co, a0, a1) in enumerate(EXTRA):
        u, w = b - bo, c - co
        tip = sstep(a1 - .190, a1, a)
        q = square(u, w, .064 * (1 - .92 * tip) + .003, .026 * (1 - .9 * tip) + .002)
        q = q + .0035 * crease(np.arctan2(u, w) * 5 + a * 5 + 2.4 * S.noise(L, (3, 14, 14), 3 + i), 1.4) * (1 - tip)
        q = smax(q, np.maximum(a - a1, a0 + .04 * S.noise(np.stack([u, w, 0 * a], 1), 26, 3 + i) - a), .008)
        d = np.minimum(d, q)
        al = smin(al, square(u, w, .064, .026), .070)
    for x in LASH:                                              # rope lashings round all three
        rp = np.hypot(np.maximum(np.abs(a - x) - .028, 0), al - .004) - .0215 + .0030 * np.sin((a - x) * 230 + np.arctan2(b, c - .08) * 6)
        d = np.minimum(d, rp)
    return d


def bundle_colour(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2] - PC
    g = .5 + .5 * np.sin(np.arctan2(b, c - .15) * 9 + a * 5 + 2.4 * S.noise(L, (3, 14, 14), 2))
    o = col(WOOD, len(P)) * (.95 + .40 * g + .2 * S.fbm(L, (3, 12, 12), 2, 8))[:, None]
    fresh = np.where(b > 0, sstep(.490, .530, a), sstep(.380, .420, a))
    o = blend(o, (.640, .430, .260), .90 * fresh)
    al = square(b, c, .080, .030)
    for bo, co, a0, a1 in EXTRA:
        al = smin(al, square(b - bo, c - co, .064, .026), .070)
    r = np.zeros(len(P), dtype=S.F)
    for x in LASH:
        r = np.maximum(r, sstep(.046, .040, np.abs(a - x)) * sstep(-.004, .002, al))
    rope = np.array((.430, .310, .180)) * (1 + .25 * np.sin(a * 230 + np.arctan2(b, c - .08) * 6))[:, None]
    return o + (rope - o) * r[:, None]


# ---- the load on his back: everything here hangs on the stabilised joint "howdah"
MOUNT = np.array([0, .150, .790])
POLES = (((.030, .150, .620), (.045, .030, 1.455), ROSE, .215), ((-.030, .165, .620), (-.040, .175, 1.500), CLOTH, .225), ((.0, .180, .620), (.010, .320, 1.375), INK, .205))


def flag_loc(P, i):
    a, b, c, ln_ = POLES[i]
    b = np.array(b)
    D = P - b.astype(S.F)
    s = D[:, 1] / ln_                                                         # 0 at the pole, 1 at the tail end
    x = D[:, 0] - .030 * np.sin(np.clip(s, -.2, 1.3) * 5.2 + i * 2.1) * np.clip(s, 0, 1)
    h = D[:, 2] + .115 + .055 * np.clip(s, 0, 1.2) ** 1.5
    return s, x, h, ln_


def flags(P):
    d = np.full(len(P), 1., dtype=S.F)
    for i, (a, b, c, ln_) in enumerate(POLES):
        a, b = np.array(a), np.array(b)
        d = np.minimum(d, cap(P, a, b, .0215, .0190))
        d = np.minimum(d, ball(P, b + (0, 0, .012), .034))
        s, x, h, _ = flag_loc(P, i)
        half_ = .098 - .012 * s
        out = np.maximum(np.abs(h) - half_ + .010 * S.noise(P, 26, 4 + i), -s * ln_)
        tail_ = (s - 1) * ln_ + .080 * np.clip(1 - np.abs(h) / .085, 0, 1) + .020 * S.noise(P, 34, 7 + i)      # swallowtail, frayed
        out = np.maximum(out, tail_)
        out = np.maximum(out, -(np.hypot((s - .58) * ln_, h - .030 * (1 - 2 * (i % 2))) - .022))             # moth hole
        d = smin(d, smax(out, np.abs(x) - .0110, .008), .006)
    return d


def flags_colour(P):
    o = col(WOOD, len(P)) * (1.2 + .2 * S.fbm(P, 12, 2, 3))[:, None]
    for i, (a, b, c, ln_) in enumerate(POLES):
        s, x, h, _ = flag_loc(P, i)
        on = (s * ln_ > .016) & (np.abs(h) < .13) & (np.abs(x) < .035) & (s < 1.2)
        k = np.array(c) * (1.9 if i == 2 else 1.1)
        q = col(k, len(P)) * (1 + .16 * S.fbm(P, 9, 2, 5 + i))[:, None]
        horn = np.minimum(np.abs(np.hypot((s - .42) * ln_, h - .045) - .044) - .013, 1) + 1 * (h > .040)
        q = blend(q, np.array(CLOTH) * .9 if i != 1 else np.array(ROSE), .9 * sstep(.004, -.002, horn))          # a pair of painted horns
        q = blend(q, q * .55, sstep(.055, .100, np.abs(h)))
        o = np.where(on[:, None], q, o)
        o = blend(o, BRASS, sstep(.040, .036, S.ln(P - (np.array(b) + (0, 0, .012)).astype(S.F))))
    return o


RZ, RX, RY0, RY1 = 1.345, .275, .120, .480          # ridge height, half width, front and back edge
SL = np.array([.275, -.225])                        # one slope from ridge to eave (x, z)


def roof_loc(P):
    A = S.absx(P)
    n = np.array([-SL[1], SL[0]]) / np.hypot(*SL)
    t = SL / np.hypot(*SL)
    x, z = A[:, 0], P[:, 2] - RZ - .045 * np.cos((P[:, 1] - .30) * 7.0) + .040
    return x * t[0] + z * t[1], x * n[0] + z * n[1], P[:, 1]          # down the slope, above it, along the ridge


def roof(P):
    """Two halves of a town gate leaned together: planks, iron straps, a ridge beam ending in a beak, posts down to the belt."""
    s, h, y = roof_loc(P)
    A = S.absx(P)
    ln_ = float(np.hypot(*SL))
    k = np.floor((y - RY0) / .0975)
    end = ln_ - .030 + .050 * S._hash(k.astype(np.int64), (P[:, 0] > 0).astype(np.int64), k.astype(np.int64) * 0, 7)
    e = np.maximum(np.maximum(s - end, -.02 - s), np.maximum(RY0 - y, y - RY1))
    e = np.maximum(e, -(np.hypot(s - .235, y - .355) - .036))                                   # a cannon ball has been here
    d = smax(e, np.abs(h) - .0230 + .007 * np.exp(-((((y - RY0) / .0975) % 1 - .5) ** 2 - .25) ** 2 / .0008), .008)
    for y0 in (.180, .420):
        d = smin(d, smax(np.maximum(np.abs(y - y0) - .032, np.maximum(s - end + .010, -s)), np.abs(h) - .034, .006), .004)
        for s0 in (.10, .24):
            q = np.stack([s - s0, h, y - y0], 1)
            d = smin(d, cap(q, (0, .030, 0), (0, .070, 0), .0260, .009), .005)
    d = np.minimum(d, tube(P, [(0, RY0 - .130, RZ + .120), (0, RY0 - .045, RZ + .036), (0, .30, RZ + .032), (0, RY1 + .035, RZ + .020)], [.012, .036, .038, .032]))
    for y0 in (.165, .435):                                                    # rafters and the posts that carry it
        d = np.minimum(d, cap(A, (.0, y0, RZ - .040), (.225, y0, RZ - .215), .024))
        d = np.minimum(d, cap(A, (.190, y0, RZ - .180), (.100, .180, .560), .025, .023))
    return d


def roof_colour(P):
    s, h, y = roof_loc(P)
    k = np.floor((y - RY0) / .0975)
    tone = S._hash(k.astype(np.int64), (P[:, 0] > 0).astype(np.int64), k.astype(np.int64) * 0, 11)
    g = .5 + .5 * np.sin(y * 150 + 2.4 * S.noise(P, (10, 10, 3), 2))
    o = col((.215, .100, .080), len(P)) * (1.25 + .34 * g + .30 * tone)[:, None]
    o = blend(o, (.320, .085, .110), .75 * sstep(.0, .35, S.fbm(P, 5, 3, 9)) * (h > .0))
    ir = np.zeros(len(P), dtype=S.F)
    for y0 in (.180, .420):
        ir = np.maximum(ir, sstep(.036, .031, np.abs(y - y0)) * sstep(.018, .026, np.abs(h)) * (s > .0) * (np.abs(h) < .1))
    o = blend(o, iron_colour(P, .5) * 1.1, ir)
    o = blend(o, (.620, .600, .680), .8 * sstep(.052, .068, h) * ir)
    return blend(o, (.560, .380, .240), .7 * sstep(.25, .31, s) * (np.abs(h) < .035))


def w_flags(P):
    s = np.min(np.stack([np.where(np.abs(flag_loc(P, i)[1]) < .05, np.where((flag_loc(P, i)[0] > 0) & (np.abs(flag_loc(P, i)[2]) < .14), flag_loc(P, i)[0], 9), 9) for i in range(3)]), axis=0)
    m = np.where(s < 5, .85 * sstep(.10, .85, s), 0)
    return {"howdah": 1 - m, "flags": m}


def iron_colour(P, rust=.6):
    o = col(IRON, len(P)) * (1.25 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    return blend(o, np.array(COPPER) * .85, rust * sstep(.0, .40, S.fbm(P, 7, 3, 12)))


def door_frame(s):
    n = np.array([.965, .08, .25]); n /= np.linalg.norm(n)
    v = np.array([0, 1.0, 0]); v -= n * (v @ n); v /= np.linalg.norm(v)
    u = np.cross(n, v); u = u if u[2] > 0 else -u
    return np.array([.262, .120, .925]) if s > 0 else np.array([.256, .108, .895]), v, u, n


def door_loc(P, s):
    Q = B.side(P, s)
    c, v, u, n = door_frame(s)
    D = Q - c.astype(S.F)
    return Q, D @ v.astype(S.F), D @ u.astype(S.F), D @ n.astype(S.F)


def door(s):
    """Left: a whole cupboard door with its round top. Right: what is left of another one."""
    hw, hu = (.178, .262) if s > 0 else (.160, .225)

    def f(P):
        Q, v, u, n = door_loc(P, s)
        n = n + .9 * v * v + .28 * u * u                                        # warped, hugs the shoulder
        top = np.hypot(v, np.maximum(u - (hu - hw), 0)) - hw
        out = np.maximum(np.maximum(np.abs(v) - hw, -hu - u), np.where(u > hu - hw, top, -1))
        if s < 0:                                                              # broken off slantwise
            out = np.maximum(out, u - .085 - .75 * v + .040 * S.noise(np.stack([v, 0 * v, 0 * v], 1), 34, 3))
        d = smax(out, np.abs(n) - .027, .010)
        for u0, h in ((-.120, .085), (.085, .085)):                             # sunk panels
            pan = np.maximum(np.maximum(np.abs(v) - hw + .050, np.abs(u - u0) - h), .012 - n)
            d = smax(d, -pan, .007)
        d = smin(d, smax(np.abs(out + .012) - .014, np.abs(n) - .036, .006), .004)          # frame
        if s > 0:
            c, vv, uu, nn = door_frame(s)
            d = np.minimum(d, ball(Q, c + vv * -.125 + uu * -.015 + nn * .062, .034))        # its brass knob
        a = J["shoulder.L"] + (.018, -.010, .012)
        d = smin(d, cap(Q, a, door_frame(s)[0] - door_frame(s)[2] * .06, .060, .050), .012)    # strapped to the shoulder
        return d
    return f


def door_colour(s):
    hw, hu = (.178, .262) if s > 0 else (.160, .225)

    def f(P):
        Q, v, u, n = door_loc(P, s)
        g = .5 + .5 * np.sin(v * 95 + 2.2 * S.noise(P, (6, 6, 2), 2))
        o = col(WOOD, len(P)) * (1.25 + .35 * g)[:, None]
        paint = sstep(-.22, .02, S.fbm(P, 7, 3, 9 + s))
        o = blend(o, np.array((.330, .085, .120)) if s > 0 else np.array(INK) * 2.0, .92 * paint)
        o = blend(o, (.620, .430, .270), .8 * sstep(.020, .0, hw - np.abs(v)))
        if s > 0:
            c, vv, uu, nn = door_frame(s)
            o = blend(o, BRASS, sstep(.040, .036, S.ln(Q - (c + vv * -.125 + uu * -.015 + nn * .062).astype(S.F))))
        return blend(o, RAG, sstep(-.045, -.060, n))
    return f


HORN = [(.078, .004, .098), (.160, .002, .116), (.240, -.020, .180), (.274, -.074, .280), (.256, -.136, .385)]
HORN_R = [.066, .062, .054, .038, .010]


def horns(P):
    A = S.absx(hs(P))
    d, t = tube(A, HORN, HORN_R, sub=6, want_t=True)
    d = d + .0035 * np.sin(t * 60) * sstep(.30, .05, t)
    for t0, w in ((.20, .030), (.46, .026), (.68, .022)):                      # forged rings
        d = smin(d, smax(d - .013, np.abs(t - t0) - w, .005), .003)
    return d * S.F(HS)


def horns_colour(P):
    _, t = tube(S.absx(hs(P)), HORN, HORN_R, sub=6, want_t=True)
    o = blend(col((.520, .400, .300), len(P)), (.135, .070, .095), sstep(.62, .10, t))
    o = blend(o, (.720, .150, .110), .90 * sstep(.74, .97, t))
    r = np.zeros(len(P), dtype=S.F)
    for t0, w in ((.20, .030), (.46, .026), (.68, .022)):
        r = np.maximum(r, sstep(w + .006, w, np.abs(t - t0)))
    return blend(o * (1 + .2 * S.fbm(P, 12, 2, 4))[:, None], np.array(IRON) * 1.7, r)


TAIL = [(.0, .150, .455), (.0, .212, .438), (.0, .250, .375), (.0, .268, .290), (.0, .274, .205)]
MACE = np.array([.0, .276, .125])


def tail(P):
    c = S.spline(TAIL, 10)
    seg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    n = 6
    d = np.full(len(P), 1., dtype=S.F)
    for i in range(n):
        s0 = seg[-1] * (i + .5) / n
        p = np.array([np.interp(s0, seg, c[:, k]) for k in range(3)])
        q = np.array([np.interp(s0 + .01, seg, c[:, k]) for k in range(3)]) - p
        q /= np.linalg.norm(q)
        side = np.array([1.0, 0, 0]) if i % 2 else np.cross(q, (1.0, 0, 0))
        nrm = np.cross(q, side)
        D = P - p.astype(S.F)
        a, b, e = D @ q.astype(S.F), D @ side.astype(S.F), D @ nrm.astype(S.F)
        ring = np.hypot(np.hypot(np.maximum(np.abs(a) - .020, 0), b) - .028, e) - .0145
        d = np.minimum(d, ring)
    m = ball(P, MACE, .068)
    for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, -1), (.6, .6, .5), (-.6, .6, .5), (.6, -.6, .5), (-.6, -.6, .5)):
        v = np.array(v, float) / np.linalg.norm(v)
        m = smin(m, cap(P, MACE + v * .05, MACE + v * .128, .026, .005), .006)
    return np.minimum(d, m)


def tail_colour(P):
    return blend(iron_colour(P, .5), (.700, .690, .760), .8 * sstep(.085, .120, S.ln(P - MACE.astype(S.F))))


def star_metal(f, k=.75):
    def m(P):
        g = f(P)
        return np.clip(k - 3.0 * np.abs(g[:, 0] - g[:, 2]), .0, .8)
    return m


def w_door(s):
    n = "L" if s > 0 else "R"
    return lambda P: {"clav." + n: np.full(len(P), .75, dtype=S.F), "chest": np.full(len(P), .25, dtype=S.F)}


def w_tail(P):
    y = P[:, 1] + .6 * np.maximum(.44 - P[:, 2], 0)
    return chain(y, [("hips", -9), ("tail1", .215), ("tail2", .275)], [.03, .03, .04])


def ch_bull(P, N):
    M = N @ np.stack([BU, BN], 1)
    return np.where(M[:, 0] > .75, 0, 1 + (M[:, 1] > 0))


def ch_door(s):
    n = door_frame(s)[3] * (s, 1, 1)
    return lambda P, N: (N @ n > 0).astype(int)


# ------------------------------------------------------------------ stitches
HEAD_SEAM = seams("chead", head_skin, [[O + np.array(q) * HS for q in ((.036, -.116, .088), (.070, -.104, .060), (.098, -.078, .024), (.112, -.056, -.014))]], pitch=.026, thread=.0075, length=.032)
ARM_SEAM = seams("carm", arm_skin(1), [[J["shoulder.L"] + np.array(o) for o in ((.120, -.040, -.080), (.140, -.020, -.110), (.150, .010, -.145))]], pitch=.028, thread=.008, length=.034)
TORSO_SEAM = seams("ctorso", torso, [[(.020, -.20, .592), (.100, -.18, .598), (.104, -.18, .526), (.022, -.20, .522), (.020, -.20, .586)], [(-.040, .24, .780), (-.052, .24, .690), (-.030, .24, .600), (-.044, .24, .520)]], pitch=.026, thread=.0075, length=.032)


def GRADIENT(P):
    return mix(.88, 1.10, sstep(.02, .95, P[:, 2]))


# ------------------------------------------------------------------ weights
def w_head(P):
    Q = hs(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    wd = .004 + .046 * sstep(.72, 1.45, np.abs(x) / H.p["mouth_w"])
    jaw = sstep(-1, 1, (H.lipline(x) - z) / wd) * sstep(.045, -.045, y)
    nk = sstep(.050, .115, y + .45 * np.maximum(-z - .08, 0) - .6 * np.maximum(z - .02, 0))
    jaw = jaw * (1 - nk)
    return {"jaw": jaw, "neck": nk * .6, "chest": nk * .4, "head": (1 - jaw) * (1 - nk)}


def w_arm(s):
    n = "L" if s > 0 else "R"
    hw = hand_weights(B, s)
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]

    def f(P):
        out = hw(P)
        Q = B.side(P, s)
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.050, .050, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        sh = sstep(-.075, .045, (Q - a.astype(S.F)) @ d1.astype(S.F) + .30 * (Q[:, 0] - a[0]))
        fo = out["foarm." + n]
        out["foarm." + n] = fo * el
        out["uparm." + n] = fo * (1 - el) * sh
        out["clav." + n] = fo * (1 - el) * (1 - sh) * .75
        out["chest"] = fo * (1 - el) * (1 - sh) * .25
        return out
    return f


def w_pads(P):
    out = {}
    for s, n in ((1, "L"), (-1, "R")):
        side = (P[:, 0] > 0) if s > 0 else (P[:, 0] <= 0)
        for k, v in w_arm(s)(P).items():
            if k.split(".")[0] in ("clav", "uparm", "chest", "foarm"):
                k = "uparm." + n if k.startswith("foarm") else k
                out[k] = out.get(k, 0) + v * side
    t = sum(out.values())
    return {k: v / np.maximum(t, 1e-6) for k, v in out.items()}


def w_torso(P):
    z = P[:, 2]
    out = chain(z, [("hips", -9), ("spine", .485), ("chest", .600)], [.06, .06, .06])
    be = .6 * sstep(.03, -.05, ell(P, (0, -.075, .550), (.150, .110, .100)))
    out = {k: v * (1 - be) for k, v in out.items()}
    out["belly"] = be
    nk = .5 * sstep(.800, .860, z) * sstep(.16, .08, np.abs(P[:, 0]))
    out = {k: v * (1 - nk) for k, v in out.items()}
    out["neck"] = nk
    for s, n in ((1, "L"), (-1, "R")):
        c = .6 * sstep(.130, .210, P[:, 0] * s) * sstep(.62, .72, z)
        out = {k: v * (1 - c) for k, v in out.items()}
        out["clav." + n] = c
    return out


def w_belt(P):
    return {"hips": np.full(len(P), .7, dtype=S.F), "spine": np.full(len(P), .3, dtype=S.F)}


def w_trousers(P):
    out = {}
    lr = sstep(-.03, .03, P[:, 0])
    for s, n in ((1, "L"), (-1, "R")):
        side = lr if s > 0 else 1 - lr
        for k, v in chain(-P[:, 2], [("hips", -9), ("thigh." + n, -.375), ("shin." + n, -.240)], [.045, .045, .046]).items():
            out[k] = out.get(k, 0) + v * side
    return out


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        sh = sstep(.085, .155, Q[:, 2])
        t = (sstep(-.064, -.108, Q[:, 1]) if s < 0 else 0 * Q[:, 1]) * (1 - sh)
        return {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - t), "toe." + n: t}
    return f


def w_band(P):
    m = sstep(.095, .145, hs(P)[:, 1]) * sstep(-.09, -.12, hs(P)[:, 0])
    return {"head": 1 - m, "band": m}


def rig():
    from zkit.anim import Rig
    from artkit.glb import qfrommat
    g = RG.gl
    L = RG.humanoid(B, H, HS)
    h = lambda q: O + np.asarray(q, float) * HS
    L += [("belly", "spine", (0, -.03, .54)), ("ring", "head", h((0, -.158, -.030))), ("band", "head", h((-.110, .100, .082))), ("weapon", "hand.R", tuple(GRIP)),
          ("tail1", "hips", TAIL[0]), ("tail2", "tail1", TAIL[2]),
          ("howdah", "chest", tuple(MOUNT)), ("flags", "howdah", (0, .180, 1.370))]
    sp = [dict(bones=["ring"], tips=[g(h((0, -.194, -.140)))], k=.16, damp=.86, g=(0, -.010, 0), limit=60),
          dict(bones=["band"], tips=[g(h((-.126, .152, .000)))], k=.22, damp=.80, limit=50),
          dict(bones=["tail1", "tail2"], tips=[g(TAIL[2]), g(MACE)], k=.13, damp=.86, g=(0, -.010, 0), limit=55, floor=.075),
          dict(bones=["flags"], tips=[g((0, .430, 1.340))], k=.16, damp=.82, limit=34)]
    to = lambda M: np.stack([g(M[:, i]) for i in range(3)], 1)
    left, right = to(B.hand_R), to(_M)
    goal = np.stack([right[:, 0], -right[:, 1], right[:, 2]], 1)
    rot = qfrommat(goal @ np.linalg.inv(left))
    lp = g(GRIP) - goal @ np.array([0, .026, .072]) * HK
    return Rig(L, B, sp, second=dict(pos=lp, rot=rot, axis=g(BU)))


def attach():
    g = RG.gl
    w = lambda a, b, c: tuple(g(wor(np.array([[a, b, c]]))[0]))
    return {"muzzle": ("weapon", w(A1, 0, PC)), "hand": ("weapon", tuple(g(GRIP))), "head": ("head", tuple(g(O + np.array((0, .02, .20)) * HS))),
            "center": ("chest", tuple(g((0, 0, .62)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import charger_anim as A
    return A.clips(R)


def ch_post(P, N):
    L = N @ np.stack([BN, BD], 1)
    return np.where(np.abs(L[:, 0]) > np.abs(L[:, 1]), 0, 1) + 2 * (L.sum(1) > 0)


def ch_torso(P, N):
    return (N[:, 1] > 0).astype(int)


def parts():
    out = []
    add = lambda *a, **k: out.append(Part(*a, **k))
    lo, hi = hbox((0, .02, -.01), (.22, .23, .20))
    add("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2100, w_head, .58, chart=ch_head(O, HS, H), uvs={1: .5, 3: .6, 4: .45, 5: .45}, density=1.6, **sewn_kw(HEAD_SEAM))
    lo, hi = hbox((0, -.184, -.085), (.082, .050, .080))
    add("knocker", knocker, flat(BRASS, .14, 30), lo, hi, 300, rigid("ring"), .32, .55, step=.0030)
    lo, hi = hbox((0, .03, .09), (.17, .18, .13))
    add("headband", headband, flat(RAG, .16, 14), lo, hi, 460, w_band, .93, step=.0035)
    lo, hi = hbox((0, -.004, .145), (.200, .055, .090))
    add("egg", bump_egg, bump_colour, lo, hi, 280, rigid("head"), .5, step=.0035, node="star1to3")
    for s, n in ((1, "L"), (-1, "R")):
        w = J["wrist." + n]
        lo, hi = np.array([.05, -.22, .10]), np.array([.62, .20, .90])
        lo, hi = (lo, hi) if s > 0 else (np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]]))
        c = arm_colour(s)
        kw = sewn_kw(ARM_SEAM) if s > 0 else {}
        add("arm." + n, arm_skin(s), sewn(c, ARM_SEAM) if s > 0 else c, lo, hi, 1250, w_arm(s), .60, chart=ch_hand(B, s), step=.0050, **kw)
        lo, hi = hbox(H.eye[s], .042)
        ec = amber(O + H.eye[s] * HS, s, look=(-.10, -1, -.06), pupil=.22)
        add("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), ec, lo, hi, 160, rigid("eye." + n), .22, mat="eyes", glow=lambda P, ec=ec: ec(P) ** 1.15, density=2.4, uvs={1: .15}, cavity=0)
        lo, hi = hbox(H.eye[s], .052)
        add("lid." + n, in_head(lambda Q, s=s: H.lid(Q, s, True)), flat((.240, .110, .190)), lo, hi, 190, rigid("lid." + n), .58, step=.0030, density=.9, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3})
        lo, hi = hbox((s * .064, -.10, .08), (.085, .08, .05))
        add("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.0200, length=.056)), flat((.070, .035, .060)), lo, hi, 150, rigid("brow." + n), .9, step=.003, density=1.0)
    lo, hi = hbox((0, -.09, -.092), (.10, .09, .05))
    add("tooth", in_head(lambda Q: H.teeth(Q, [(-.044, 1, .023, .016, 4)])), flat(BONE, .25), lo, hi, 60, rigid("head"), .4, step=.0024)
    add("torso", torso, sewn(torso_colour, TORSO_SEAM), (-.30, -.20, .33), (.30, .26, .92), 1750, w_torso, .85, chart=ch_torso, step=.0050, **sewn_kw(TORSO_SEAM))
    add("pads", pads, pads_colour, (-.42, -.15, .50), (.42, .20, .92), 860, w_pads, .93, step=.0050, density=.9)
    add("belt", belt, belt_colour, (-.24, -.23, .37), (.24, .22, .54), 560, w_belt, .6, lambda P: .6 * (on_plate(P) | (P[:, 1] < -.160)), step=.0040, density=.9)
    add("trousers", trousers, trousers_colour, (-.27, -.18, .11), (.27, .20, .44), 720, w_trousers, .93, step=.0045, density=.8)
    lo, hi = box((AX, AY - .06, .10), (.10, .19, .11))
    add("boot", boot, boot_colour, lo, hi, 520, w_foot(1), .55, chart=ch_sole, uvs={1: .4})
    lo, hi = box(J["ankle.R"] + (0, -.06, .06), (.13, .22, .20))
    add("foot.R", foot_r, foot_r_colour, lo, hi, 560, w_foot(-1), .60, chart=ch_sole, uvs={1: .4})
    lo, hi = lbox((A0 - .08, -.11, PC - .10), (.82, .11, PC + .26))
    add("post", post, post_colour, lo, hi, 760, rigid("weapon"), .80, node="star1to1", mat="tool", chart=ch_post, step=.0055, density=.75)
    lo, hi = lbox((-.30, -.13, -.04), (A1 + .02, .13, PC + .23))
    add("irons", irons, irons_colour, lo, hi, 1500, rigid("weapon"), .45, irons_metal, bump=irons_bump, node="star1to1", mat="tool", chart=ch_post, step=.0045)
    # ---- stars
    lo, hi = lbox((-.36, -.12, -.04), (.52, .12, PC + .12))
    add("stub", stub, stub_colour, lo, hi, 1100, rigid("weapon"), .62, lambda P: .6 * stub_iron(P), node="star2", mat="tool", chart=ch_post, step=.0048)
    for nm, tris, node, dens in (("bull", 1000, "star2to4", 1.0), ("ram", 1200, "star5", .85)):
        k, a0, q = BULLS[nm]["k"], BULLS[nm]["a0"], PC + BULLS[nm]["drop"]
        lo, hi = lbox((a0 - .09 * k, -.32 * k, q - .43 * k), (a0 + .46 * k, .32 * k, q + .19 * k))
        add(nm, bull(nm), bull_colour(nm), lo, hi, tris, rigid("weapon"), .42, star_metal(bull_colour(nm), .7), node=node, mat="tool", glow=bull_glow(nm), chart=ch_bull, step=.0050 * k ** .7, density=dens)
    lo, hi = lbox((-.40, -.19, PC - .10), (.84, .19, PC + .26))
    add("bundle", bundle, bundle_colour, lo, hi, 700, rigid("weapon"), .82, node="star4to4", mat="tool", chart=ch_post, step=.0055, density=.8)
    add("flags", flags, flags_colour, (-.12, -.01, .58), (.12, .78, 1.57), 700, w_flags, .92, node="star4to4", mat="tool", step=.0055, chart=lambda P, N: (N[:, 0] > 0).astype(int))
    add("roof", roof, roof_colour, (-.36, -.02, .50), (.36, .70, 1.52), 1000, rigid("howdah"), .80, star_metal(roof_colour, .55), node="star5", mat="tool", step=.0075, density=.7,
        chart=lambda P, N: 2 * (P[:, 0] > 0) + (N[:, 2] > 0))
    for s, n in ((1, "L"), (-1, "R")):
        lo, hi = np.array([.08, -.12, .62]), np.array([.50, .36, 1.22])
        lo, hi = (lo, hi) if s > 0 else (np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]]))
        add("door." + n, door(s), door_colour(s), lo, hi, 470 if s > 0 else 400, w_door(s), .78, node="star3", mat="tool", chart=ch_door(s), step=.0055)
    lo, hi = hbox((0, -.050, .220), (.34, .14, .21))
    add("horns", horns, horns_colour, lo, hi, 520, rigid("head"), .42, node="star4", mat="tool", step=.0050)
    add("tail", tail, tail_colour, (-.15, .11, -.03), (.15, .59, .52), 600, w_tail, .45, star_metal(tail_colour), node="star3", mat="tool", step=.0038)
    return out
