"""classic-digger-zombie: the gravedigger. Tall, thin, stooped like a question mark around a spade that is taller than he is;
miner lamp on a felt cap, goggles pushed up on the forehead, a coil of rope on his back, one rubber boot and one bare foot in a rag."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, torus, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "classic-digger-zombie"
AO_ALONE = ("shaft", "blade")
# right-handed on purpose: the battle camera sees his left side, so the spade never covers the face
B = Body(
    hips=(0, .030, .520), spine=(0, .040, .600), chest=(0, .045, .710), neck=(0, -.010, .840), head=(0, -.055, .885),
    head_o=(0, -.120, .985), clav=(.036, .030, .815), shoulder=(.112, .040, .800), elbow=(.222, .070, .640), wrist=(.322, .012, .470),
    hip=(.062, .032, .475), knee=(.086, -.012, .275), ankle=(.092, .034, .082), toe=(.104, -.080, .026),
    arm_r=(.034, .030, .034, .030), leg_r=(.050, .040, .041, .034), hand_s=1.88, foot_s=1.30, finger_fan=.20)
J, O = B.J, B.head_o
HK = B.p["hand_s"]
HS = 1.12
# a mole: long pointed snout with a pink tip, tiny close-set eyes, hardly any chin, two digging teeth
H = Head(cranium=(.100, .118, .100), cranium_c=(0, .024, .070), face=(.094, .100, .092), face_c=(0, -.014, -.014),
         jowl=(.056, .066, .054), jowl_c=(.044, -.014, -.072), chin=(.048, .044, .034), chin_c=(0, -.040, -.108),
         eye_c=(.048, -.094, .020), eye_r=.0285, socket=.037, brow_z=.050, brow_out=.011, cheek=.2,
         nose=[(0, -.092, -.018), (0, -.152, -.030), (0, -.206, -.030)], nose_r=[.048, .035, .023], nostril=.0085,
         mouth_z=-.092, mouth_w=.048, mouth_h=.014, mouth_sag=.012, mouth_y=-.080, mouth_deep=.075, mouth_skew=.005, lip=.0080,
         ear=(.014, .030, .034), ear_c=(.103, .032, .002), ear_yaw=40, ear_tilt=-20, ear_notch=False,
         neck_r=.044, neck_to=(0, .095, -.165))
SKIN_D = (.335, .315, .425)
COAT, COAT_D, MUD = (.060, .084, .158), (.050, .070, .135), (.215, .130, .085)
IRON, WOOD = (.300, .275, .330), (.340, .175, .095)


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
    c = skin_colour(P, SKIN_D)
    e = H.p["eye_c"]
    c = blend(c, (.150, .065, .160), .80 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .008), (.044, .05, .044))))
    tip = np.array(H.p["nose"][-1])
    c = blend(c, (.440, .185, .235), .90 * sstep(.044, .018, S.ln(Q - tip.astype(S.F))))
    c = blend(c, (.215, .180, .290), .45 * sstep(-.02, .05, Q[:, 2]) * sstep(-.06, .0, Q[:, 1]))          # velvet nape
    c = blend(c, (.430, .200, .280), .55 * sstep(.030, -.030, ell(A, (.112, .03, .0), (.030, .05, .065))))
    c = blend(c, (.340, .135, .210), .75 * sstep(.012, .003, np.abs(H.mouth_d(Q))) * (Q[:, 1] < -.05))
    # smears of soil on the cheek and chin
    c = blend(c, MUD, .60 * sstep(.10, .50, S.fbm(Q, (9, 9, 15), 2, 41)) * sstep(-.02, -.09, Q[:, 2]))
    return blend(c, (.060, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))


def arm_skin(s):
    def f(P):
        Q = B.side(P, s)
        a, w = J["elbow.L"], J["wrist.L"]
        return smax(smin(B.arm(Q), B.hand(Q), .016), -S.half(Q, a + (w - a) * .30, w - a), .004)
    return f


# ------------------------------------------------------------------ long work coat, belted with rope, tails at the back
def torso_vol(P):
    d = ell(P, (0, .046, .725), (.112, .090, .115))
    d = smin(d, ell(P, (0, .010, .600), (.100, .092, .105)), .055)
    d = smin(d, ell(P, (0, .024, .500), (.112, .100, .075)), .050)
    return smin(d, tube(P, [(-.098, .040, .806), (0, .062, .834), (.098, .040, .806)], [.043, .060, .043]), .032)


def sleeve(Q, s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
    end = b + (w - b) * (.62 if s > 0 else .84)
    d = tube(Q, [a - (.045, 0, -.004), a, (a + b) / 2, b, (b + end) / 2, end], [.050, .057, .052, .054, .053, .062], sub=5)
    ang, t = tube_frame(Q, a, w)
    u = t / float(np.linalg.norm(w - a))
    amp = .0105 * np.exp(-((u - .52) / .15) ** 2) + .0085 * np.exp(-((u - (.72 if s > 0 else .84)) / .08) ** 2)
    d = d + amp * crease(t * 122 + 1.5 * np.sin(ang + s) + 2.5 * S.noise(Q, 9, 5 + s)) - amp * .3
    ax = (end - b) / np.linalg.norm(end - b)
    d = smax(d, S.half(Q, end, ax) + .004 * S.noise(Q, 34, 8), .005)
    d = smax(d, -cap(Q, end - ax * .045, end + ax * .05, .038, .052), .005)
    ang2, t2 = tube_frame(Q, end - ax * .020, end)
    return d - .0060 * np.exp(-((t2 - .004) / .013) ** 2)


BELT = .545


def coat(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    th = np.arctan2(x, -(y - .02))
    back = sstep(.6, 2.2, np.abs(th))
    low = sstep(BELT, .33, z)
    d = torso_vol(P) - low * (.022 + .028 * back)
    legs = smin(cap(P, (.062, .032, .50), (.086, .000, .30), .088), cap(P, (-.062, .032, .50), (-.086, .000, .30), .088), .05)
    d = smin(d, smax(legs, z - .50, .03), .05)
    d = d + low * .0150 * crease(th * 7 + 1.6 * S.noise(P, (7, 7, 3), 2) + .4, 1.9) - low * .004
    front = sstep(-.01, -.08, y)
    d = d + .0080 * front * crease((z - .66) * 80 + np.abs(x) * 40 + 1.6 * S.noise(P, 8, 7), 2.3) * sstep(.79, .74, z) * sstep(BELT, .60, z)
    d = d + .0090 * sstep(.04, .10, y) * crease(z * 78 + 28 * np.abs(x) + 1.5 * S.noise(P, 7, 4), 2.2) * sstep(.82, .76, z) * sstep(BELT, .60, z)
    d = d + .012 * np.exp(-((z - BELT) / .020) ** 2)
    for s in (1, -1):
        Q = B.side(P, s)
        d = smin(d, S.culled(Q, (.03, -.08, .42), (.42, .16, .90), .05, lambda K, s=s: sleeve(K, s)), .022)
    # tails: short in front, long and torn behind
    hem = .385 - .115 * back + .016 * np.sin(th * 5 + 1) + .014 * S.noise(P, 24, 9)
    slit = np.where(y > .05, np.abs(x - .010) - .020 * sstep(.44, .27, z), 1.)
    d = smax(d, -slit, .006)
    open_ = np.where(y < 0, np.abs(x) - .046 * sstep(.52, .36, z), 1.)
    d = smax(d, -open_, .008)
    d = smax(d, hem - z, .005)
    inner = smin(torso_vol(P), smax(legs, z - .50, .03), .05) - low * (.022 + .028 * back) + .014
    d = smax(d, -smax(inner, z - .47, .02), .005)
    d = smax(d, -ell(P, (0, -.040, .868), (.066, .076, .060)), .010)
    for s in (1, -1):          # stand-up collar, turned against the cold
        leaf = tube(P, [(s * .020, -.078, .752), (s * .070, -.058, .800), (s * .090, .010, .850), (s * .070, .090, .886), (0, .118, .894)], [.014, .022, .027, .030, .030])
        d = smin(d, leaf + .003 * S.noise(P, 26, 3), .007)
    for s in (1, -1):          # two square pockets for worms and small change
        d = smin(d, rbox(P, (s * .094, -.068, .455), (.036, .026, .034), .009, S.rot(6, 0, s * 38)), .006)
    return d


def coat_colour(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    c = col(COAT, len(P)) * (1.18 + .20 * S.fbm(P, 5, 2, 11))[:, None]
    c = blend(c, np.array(COAT) * 2.1, .45 * sstep(.76, .88, z))
    # clay climbs up from the hem and down from the cuffs
    m = sstep(.44, .27, z + .07 * S.fbm(P, 11, 2, 5))
    for s in (1, -1):
        Q = B.side(P, s)
        a, w = J["elbow.L"], J["wrist.L"]
        t = (Q - a.astype(S.F)) @ ((w - a) / np.linalg.norm(w - a)).astype(S.F)
        m = np.maximum(m, .8 * sstep(.05, .13, t + .03 * S.fbm(P, 14, 2, 8)) * (Q[:, 0] > .15))
    c = blend(c, np.array(MUD) * 1.25, .78 * m)
    p = np.maximum(np.abs((x + .050) + .2 * (z - .665)) - .034, np.abs(z - .665) - .030) + .003 * S.noise(P, 34, 3)
    return blend(c, np.array(COPPER) * .95, .95 * sstep(.003, -.003, p) * (y > .06))


def belt(P):
    d0 = torso_vol(P)
    z = P[:, 2] - BELT - .012 * np.sin(np.arctan2(P[:, 0], -P[:, 1]) + 1)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .02))
    d = np.hypot(np.maximum(np.abs(d0 - .010) - .003, 0), z) - .0175 + .0032 * np.sin(th * 34 + z * 150)
    k = ell(P, (.030, -.108, BELT - .006), (.030, .024, .027))
    e = tube(P, [(.030, -.114, BELT - .02), (.040, -.122, BELT - .085), (.034, -.118, BELT - .150)], [.0150, .0145, .0210]) + .0025 * np.sin(P[:, 2] * 260 + P[:, 0] * 200)
    return smin(smin(d, k, .008), e, .006)


ROPE_C = (.400, .285, .165)


def belt_colour(P):
    th = np.arctan2(P[:, 0], -(P[:, 1] - .02))
    return col(ROPE_C, len(P)) * (1 + .22 * np.sin(th * 34 + P[:, 2] * 150) + .15 * S.fbm(P, 12, 2, 2))[:, None]


def coil(P):
    """Rope coil worn across the back like a doughnut, one end hanging."""
    R = S.rot(64, 0, 24)
    L = S.local(P, (-.012, .148, .690), R)
    r = np.hypot(L[:, 0], L[:, 1])
    a = np.arctan2(L[:, 0], L[:, 1])
    d = np.full(len(P), 1., dtype=S.F)
    for i, (dr, dz) in enumerate(((0, 0), (.020, .016), (-.004, .034), (.024, -.016), (.004, -.032))):
        d = smin(d, np.hypot(r - .096 - dr - .004 * np.sin(a * 2 + i), L[:, 2] - dz) - .0195, .005)
    d = d + .0030 * np.sin(a * 44 + L[:, 2] * 90 + r * 90)
    e = tube(P, [(-.090, .172, .640), (-.098, .182, .560), (-.080, .172, .470)], [.0180, .0175, .0245])
    return smin(d, e + .0025 * np.sin(P[:, 2] * 230), .008)


def coil_colour(P):
    L = S.local(P, (-.012, .148, .690), S.rot(64, 0, 24))
    a = np.arctan2(L[:, 0], L[:, 1])
    return col(ROPE_C, len(P)) * (1 + .24 * np.sin(a * 44 + L[:, 2] * 90 + np.hypot(L[:, 0], L[:, 1]) * 90) + .15 * S.fbm(P, 10, 2, 2))[:, None]


# ------------------------------------------------------------------ legs and feet
def trousers(P):
    z = P[:, 2]
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        Q = B.side(P, s)
        h, k, a = J["hip.L"], J["knee.L"], J["ankle.L"]
        en = k + (a - k) * (.66 if s > 0 else .60)
        g = tube(Q, [h, (h + k) / 2, k + (0, -.006, 0), en], [.064, .062, .060, .062], sub=5)
        th = np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1]))
        amp = .0100 * np.exp(-((z - .270) / .05) ** 2) + .0060 * sstep(.24, .16, z)
        g = g + amp * crease(z * 116 + 1.5 * np.sin(th + s) + 2.3 * S.noise(Q, 8, 12 + s)) - amp * .3
        g = smax(g, en[2] + .008 * np.sin(th * 3 + s) - z, .005)
        d = np.minimum(d, g)
    return smax(d, z - .47, .01)


def trousers_colour(P):
    c = col((.235, .180, .230), len(P)) * (1.1 + .2 * S.fbm(P, 6, 2, 4))[:, None]
    c = blend(c, (.140, .105, .160), .5 * stripes(P[:, 2] / .058, .35))
    k = np.hypot(np.abs(P[:, 0]) - J["knee.L"][0], P[:, 2] - J["knee.L"][2]) * 1.0
    c = blend(c, np.array(MUD) * 1.2, .70 * sstep(.055, .020, k + .015 * S.fbm(P, 20, 2, 3)) * (P[:, 1] < 0))
    return c


AX, AY = J["ankle.L"][0], J["ankle.L"][1]


def boot(P):
    d = tube(P, [(AX, AY - .010, .235), (AX, AY, .160), (AX, AY + .002, .070)], [.064, .056, .053])
    d = smin(d, ell(P, (AX + .004, AY - .040, .044), (.060, .102, .047)), .030)
    d = smin(d, ell(P, (AX + .010, AY - .112, .048), (.063, .062, .050)), .026)
    d = d + .0065 * crease(P[:, 2] * 128 + 1.6 * S.noise(P, 11, 3)) * sstep(.075, .105, P[:, 2]) * sstep(.215, .185, P[:, 2])
    d = smin(d, torus(P, (AX, AY - .010, .228), .060, .0130), .006)
    sole = smax(np.abs(P[:, 2] - .013) - .013, d - .009, .006)
    d = smin(d, sole, .004)
    d = smax(d, P[:, 2] - .238, .010)
    return smax(d, .001 - P[:, 2], .006)


def boot_colour(P):
    c = col((.300, .118, .062), len(P)) * (1.1 + .12 * S.fbm(P, 9, 2, 3))[:, None]
    c = blend(c, (.460, .220, .120), .8 * sstep(.216, .220, P[:, 2]))
    c = blend(c, (.330, .250, .180), sstep(.028, .024, P[:, 2]))
    return blend(c, np.array(MUD) * 1.15, .78 * sstep(.085, .035, P[:, 2] + .025 * S.fbm(P, 22, 2, 4)))


def foot_r(P):
    Q = S.mirror(P)
    d = smin(smax(B.leg(Q), Q[:, 2] - .235, .004), B.foot(Q), .012)
    v = (Q[:, 1] + .010) / .030 + .5 * (Q[:, 2] - .06) / .03
    m = sstep(-1.7, -1.5, v) * sstep(1.7, 1.5, v)
    a = (Q[:, 2] - .118) / .020
    m2 = sstep(-1.2, -1.0, a) * sstep(1.2, 1.0, a)
    return d - .0085 * np.maximum(m * sstep(.002, .012, Q[:, 2]), m2)


def foot_r_colour(P):
    Q = S.mirror(P)
    c = skin_colour(P, SKIN_D)
    c = blend(c, (.140, .090, .120), .85 * B.toenails(Q))
    c = blend(c, np.array(MUD) * 1.1, .65 * sstep(.045, .0, P[:, 2] + .012 * S.fbm(P, 24, 2)))
    v = (Q[:, 1] + .010) / .030 + .5 * (Q[:, 2] - .06) / .03
    a = (Q[:, 2] - .118) / .020
    m = np.maximum(sstep(-1.8, -1.6, v) * sstep(1.8, 1.6, v), sstep(-1.3, -1.1, a) * sstep(1.3, 1.1, a))
    return blend(c, np.array(CLOTH) * .72, m)


# ------------------------------------------------------------------ felt cap, lamp, goggles
def felt(P):
    Q = hs(P)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    h = Q[:, 2] - .112 + .30 * (Q[:, 1] - .02)
    th = np.arctan2(Q[:, 0], -(Q[:, 1] - .02))
    dome = ell(Q, (.0, .036, .118), (.112, .122, .088)) + .010 * crease(np.arctan2(Q[:, 1] - .05, Q[:, 0]) * 3 + 1.5 * S.noise(Q, 8, 3), 1.8) * sstep(.02, .07, h)
    d = smax(dome, -h, .006)
    r = np.hypot(Q[:, 0], (Q[:, 1] - .020) * .90)
    wob = .016 * np.sin(th * 2 + .8) + .010 * np.sin(th * 3)
    brim = smax(np.abs(h - .006 - wob * sstep(.09, .15, r)) - .0095, r - .158 - .008 * np.sin(th * 3 + 2), .008)
    d = smin(d, brim, .012)
    band = smax(dome - .008, np.abs(h - .028) - .014, .004)
    d = smin(d, band, .003)
    return smax(d, -(sk - .003), .003) * S.F(HS)


def felt_colour(P):
    Q = hs(P)
    h = Q[:, 2] - .112 + .30 * (Q[:, 1] - .02)
    r = np.hypot(Q[:, 0], (Q[:, 1] - .020) * .90)
    c = col(np.array(COAT) * 1.45, len(P)) * (1 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    c = blend(c, np.array(COPPER) * .9, .92 * sstep(.017, .013, np.abs(h - .028)) * (r < .135))
    return blend(c, np.array(MUD) * 1.2, .5 * sstep(.15, .6, S.fbm(P, 13, 2, 9)))


LAMP = np.array([.0, -.100, .186])
LAMP_D = np.array([0, -1.0, -.16]) / np.linalg.norm([0, -1.0, -.16])


def lamp(P):
    Q = hs(P) - LAMP.astype(S.F)
    t = Q @ LAMP_D.astype(S.F)
    r = S.ln(Q - t[:, None] * LAMP_D.astype(S.F))
    d = smax(r - .030 - .016 * sstep(.0, .034, t), np.abs(t - .012) - .030, .006)
    d = smin(d, np.hypot(r - .046, t - .040) - .0075, .004)
    d = smax(d, -smax(r - .038, .026 - t, .004), .003)
    return smin(d, ball(Q, LAMP_D * -.022, .020), .008) * S.F(HS)


def lamp_colour(P):
    c = col(np.array(COPPER) * 1.25, len(P)) * (1 + .3 * S.fbm(P, 16, 2, 3))[:, None]
    return blend(c, (.170, .380, .300), .7 * sstep(.15, .5, S.fbm(P, 15, 2, 8)))


def glass(P):
    Q = hs(P) - (LAMP + LAMP_D * .020).astype(S.F)
    t = Q @ LAMP_D.astype(S.F)
    r = S.ln(Q - t[:, None] * LAMP_D.astype(S.F))
    return smax(np.hypot(r, t * 2.0) - .0385, -t, .003) * S.F(HS)


def glass_colour(P):
    Q = hs(P) - (LAMP + LAMP_D * .020).astype(S.F)
    t = Q @ LAMP_D.astype(S.F)
    r = S.ln(Q - t[:, None] * LAMP_D.astype(S.F))
    return blend(col((1.0, .62, .20), len(P)), (.62, .23, .05), sstep(.012, .036, r))


GOG = {s: np.array([s * .040, -.110, .114]) for s in (1, -1)}


def gog_frame(Q, s):
    n = np.array([s * .30, -1.0, .42])
    n /= np.linalg.norm(n)
    D = Q - GOG[s].astype(S.F)
    t = D @ n.astype(S.F)
    return S.ln(D - t[:, None] * n.astype(S.F)), t


def goggles(P):
    Q = hs(P)
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        r, t = gog_frame(Q, s)
        cup = smax(np.abs(r - .0305) - .0085, np.abs(t - .004) - .015, .005)
        d = np.minimum(d, cup)
    d = smin(d, cap(Q, (-.012, -.126, .112), (.012, -.126, .112), .0085), .004)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    h = Q[:, 2] - .106 + .14 * (Q[:, 1] + .1)
    strap = smax(smax(np.abs(sk - .006) - .0055, np.abs(h) - .014, .004), -(np.abs(Q[:, 0]) - .058) - .04 * (Q[:, 1] > -.03), .004)
    return smin(d, strap, .004) * S.F(HS)


def goggles_colour(P):
    Q = hs(P)
    c = col((.200, .110, .070), len(P)) * (1.1 + .2 * S.fbm(P, 14, 2, 3))[:, None]
    for s in (1, -1):
        r, t = gog_frame(Q, s)
        c = blend(c, np.array(COPPER) * 1.35, sstep(.006, .010, t) * (r < .045))
    return c


def lenses(P):
    Q = hs(P)
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        r, t = gog_frame(Q, s)
        d = np.minimum(d, smax(np.hypot(r, (t + .002) * 2.2) - .0275, -(t + .006), .002))
    return d * S.F(HS)


def lens_colour(P):
    Q = hs(P)
    return blend(col((.075, .160, .175), len(P)), (.300, .480, .460), .8 * sstep(.35, .75, np.sin((Q[:, 0] + Q[:, 2]) * 95)))


# ------------------------------------------------------------------ the spade: taller than he is. Axes as for a held stick:
# a along the shaft (thumb side = up), b palm normal, c finger direction. Blade at the far end, a < 0.
_M = B.hand_R * np.array([-1, 1, 1])[:, None]
BU, BN, BD = _M[:, 0], _M[:, 1], _M[:, 2]
GRIP = J["wrist.R"] + BD * .072 * HK + BN * .026 * HK
TOP, SOCK, TIP = .440, -.540, -1.040          # handle, socket, tip of the blade along a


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


def shaft(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1] - .012 * np.sin(L[:, 0] * 3.2 + .6), L[:, 2]          # a stick that has seen things
    ang = np.arctan2(b, c)
    d = np.hypot(b, c) - .0245 - .003 * np.sin(a * 21) + .0016 * np.sin(ang * 7 + 2 * S.noise(L, (5, 20, 20), 2))
    d = smax(d, np.abs(a - (TOP + SOCK) / 2 + .02) - (TOP - SOCK) / 2 + .01, .006)
    # T handle, wrapped in rag
    d = smin(d, cap(L, (TOP - .012, 0, -.078), (TOP + .004, 0, .078), .029, .027), .016)
    wrap = smax(np.hypot(b, c) - .0325 - .004 * np.abs(np.sin(a * 95 + ang * .5)), np.abs(a - .250) - .052, .006)
    return smin(d, wrap, .004)


def shaft_colour(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2]
    g = .5 + .5 * np.sin(np.arctan2(b, c) * 7 + 2 * S.noise(L, (5, 20, 20), 2) + a * 6)
    o = col(WOOD, len(P)) * (.92 + .32 * g + .2 * S.fbm(L, (4, 20, 20), 2, 5))[:, None]
    o = blend(o, (.180, .085, .070), .5 * sstep(.16, .02, np.abs(a + .02)))
    return blend(o, np.array(CLOTH) * .80, sstep(.056, .052, np.abs(a - .250)))


def blade(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2]
    u = np.clip((SOCK - .070 - a) / (SOCK - .070 - TIP), 0, 1.05)             # 0 shoulder .. 1 tip
    half = .165 * (1 - .10 * u) * np.sqrt(np.clip(1 - np.clip((u - .52) / .48, 0, 1) ** 2.4, 0, 1)) + .002
    dish = 1.25 * c * c - .020 + .050 * u * u
    d = np.maximum(np.abs(b + dish) - .0115 + .006 * u, np.maximum(np.abs(c) - half, a - (SOCK - .070)))
    d = np.where(d > -.004, smax(np.abs(b + dish) - .0115 + .006 * u, np.maximum(np.abs(c) - half, a - (SOCK - .070)), .005), d)
    # bites out of the edge
    d = smax(d, TIP + .012 - a, .006)
    d = smax(d, -(np.hypot(c - .155, a + .800) - .030), .004)
    d = smax(d, -(np.hypot(c + .112, a + .955) - .024), .004)
    step = cap(L, (SOCK - .078, .020, -.148), (SOCK - .078, .020, .148), .0165)                 # rolled treads
    d = smin(d, smin(step, 1, .001), .006)
    sock = smax(np.hypot(b, c) - .036 + .010 * (a - SOCK) / .14, np.abs(a - SOCK + .012) - .072, .006)
    ridge = tube(L, [(SOCK - .05, .012, 0), (SOCK - .16, .010, 0), (SOCK - .27, -.018, 0)], [.024, .016, .005])
    return smin(smin(d, sock, .012), ridge, .014) * .85


def blade_colour(P):
    L = loc(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2]
    o = col(IRON, len(P)) * (1.05 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    o = blend(o, np.array(COPPER) * .80, .72 * sstep(-.05, .40, S.fbm(P, 8, 3, 12)) * sstep(-.93, -.70, a))
    u = np.clip((SOCK - .070 - a) / (SOCK - .070 - TIP), 0, 1.05)
    half = .165 * (1 - .10 * u) * np.sqrt(np.clip(1 - np.clip((u - .52) / .48, 0, 1) ** 2.4, 0, 1)) + .002
    edge = np.maximum(sstep(.024, .006, half - np.abs(c)), sstep(.045, .010, a - TIP)) * (a < SOCK - .10)
    o = blend(o, (.700, .690, .740), .85 * edge * (.6 + .4 * S.fbm(P, 20, 2, 7)))
    soil = sstep(.55, .95, u + .28 * S.fbm(P, 10, 2, 17)) * (1 - .55 * edge)
    return blend(o, np.array(MUD) * .95, .75 * soil)


def blade_metal(P):
    g = blade_colour(P)
    return np.clip(.75 - 3.0 * np.abs(g[:, 0] - g[:, 2]), .05, .8)


# ================================================================== star parts (ART.md section 5): the tools keep growing.
# 2 pickaxe in the other hand | 3 basket of earth with three stakes on the back | 4 tall miner's lamp on it, great spade slung across
# 5 spade and pick make way for a drill on a post: housing on two skids, crank wheel on top, the bit reaches half a metre ahead and turns
STEEL, BRASS, HOT = (.560, .540, .610), (.620, .330, .100), (1.0, .50, .10)


def iron_colour(P, rust=.5, k=1.0):
    o = col(np.array(IRON) * k, len(P)) * (1 + .20 * S.fbm(P, 9, 2, 3))[:, None]
    return blend(o, (.270, .105, .055), rust * sstep(.0, .40, S.fbm(P, 8, 3, 12)))


def wood_colour(P, along, k=1.0):
    g = .5 + .5 * np.sin(along * 26 + 5 * S.noise(P, 14, 5))
    return col(np.array(WOOD) * k, len(P)) * (.85 + .30 * g + .2 * S.fbm(P, 22, 2, 5))[:, None]


def star_metal(f, k=.75):
    def m(P):
        g = f(P)
        return np.clip(k - 3.0 * np.maximum(g[:, 0] - g[:, 2], 0), .05, .8)
    return m


# ---- 2: pick. Modelled upright at the left fist; the joint `pick` turns it
PICK = J["wrist.L"] + B.hand_R[:, 2] * .072 * HK + B.hand_R[:, 1] * .026 * HK
PICK_H = [(0, -.250, .330), (0, -.135, .425), (0, 0, .462), (0, .130, .430), (0, .235, .345)]


def pick(P):
    Q = P - PICK.astype(S.F)
    d = cap(Q, (0, 0, -.150), (0, 0, .470), .0225, .0200) + .002 * S.noise(Q, (20, 20, 6), 4)
    h = tube(Q * S.V(.72, 1, 1), PICK_H, [.006, .026, .036, .027, .012], sub=5)
    d = smin(d, h, .006)
    return smin(d, rbox(Q, (0, 0, .455), (.036, .046, .040), .012), .008)


def pick_colour(P):
    Q = P - PICK.astype(S.F)
    iron = np.maximum(sstep(.030, .036, np.abs(Q[:, 1])), sstep(.405, .412, Q[:, 2]))
    c = blend(wood_colour(P, Q[:, 0] + Q[:, 1], 1.1), iron_colour(P, .5, 1.25), iron)
    c = blend(c, np.array(CLOTH) * .8, sstep(.050, .046, np.abs(Q[:, 2] + .070)) * (1 - iron))
    return blend(c, (.720, .700, .760), .85 * sstep(.150, .215, np.abs(Q[:, 1])))


# ---- 3: basket. Its own upright frame, leaning back in the rest pose because he always stoops
PK_O, PK_R = np.array([0, .222, .480]), S.rot(-25, 0, 0)


def pk(P):
    return S.local(P, PK_O, PK_R)


def pk_box(lo, hi):
    c = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[k][2]] for i in (0, 1) for j in (0, 1) for k in (0, 1)], float)
    w = PK_O + c @ np.asarray(PK_R, float).T
    return w.min(0) - .01, w.max(0) + .01


BK_H = .400


def basket_loc(P):
    Q = pk(P)
    r = np.hypot(Q[:, 0] / 1.16, Q[:, 1] / .92)
    return Q, np.arctan2(Q[:, 0], Q[:, 1]), r - (.120 + .115 * Q[:, 2] - .06 * Q[:, 2] ** 2)


def basket(P):
    Q, th, r = basket_loc(P)
    z = Q[:, 2]
    weave = .0062 * np.sin(z * 118) * np.sign(np.sin(th * 13)) * sstep(0, .25, np.abs(np.sin(th * 13)))
    d = smax(r - weave, np.abs(z - BK_H / 2) - BK_H / 2, .014)
    for z0, w in ((.010, .018), (BK_H * .52, .014), (BK_H - .004, .022)):
        d = smin(d, np.hypot(r - .004, z - z0) - w, .005)
    d = smax(d, -smax(r + .020, BK_H - .055 - z, .008), .005)
    soil = ell(Q, (.010, 0, BK_H - .045), (.150, .120, .070)) + .012 * S.noise(P, 26, 6)
    return smin(d, smax(soil, r + .006, .01), .004)


def basket_colour(P):
    Q, th, r = basket_loc(P)
    z = Q[:, 2]
    c = col((.400, .235, .110), len(P)) * (1.0 + .26 * np.sin(z * 118) * np.sign(np.sin(th * 13)) + .18 * S.fbm(P, 12, 2, 2))[:, None]
    for z0 in (.010, BK_H * .52, BK_H - .004):
        c = blend(c, (.235, .110, .062), .9 * sstep(.026, .018, np.abs(z - z0)) * (r > -.006))
    return blend(c, np.array(MUD) * (1.1), sstep(-.012, -.020, r) * (z > BK_H - .10))


STAKES = (((-.085, -.020, .20), (-.150, .020, .640)), ((.004, .035, .20), (.020, .060, .760)), ((.090, -.015, .20), (.165, .005, .600)))


def stakes(P):
    Q = pk(P)
    d = np.full(len(P), 1., dtype=S.F)
    for a, b in STAKES:
        a, b = np.array(a), np.array(b)
        d = np.minimum(d, tube(Q, [a, a + (b - a) * .5, a + (b - a) * .74, b], [.034, .035, .034, .003], sub=3))
    return d + .003 * S.noise(P, 30, 4)


def stakes_colour(P):
    Q = pk(P)
    c = wood_colour(P, Q[:, 0] - Q[:, 1], .85)
    tip = np.zeros(len(P), dtype=S.F)
    for a, b in STAKES:
        near = sstep(.05, .03, cap(Q, a, b, .0))
        tip = np.maximum(tip, near * sstep(b[2] - .13, b[2] - .11, Q[:, 2]))
    return blend(c, (.560, .390, .220), .85 * tip)


def straps(P):
    A = S.absx(P)
    d = tube(A, [(.080, .240, .770), (.082, .130, .872), (.084, .030, .868), (.090, -.058, .770), (.108, -.052, .660), (.125, .040, .570), (.085, .190, .540)], [.018] * 7, sub=5)
    return smin(d, rbox(A, (.092, -.066, .742), (.024, .014, .020), .006), .004)


def straps_colour(P):
    A = S.absx(P)
    c = col((.215, .100, .060), len(P)) * (1.1 + .2 * S.fbm(P, 14, 2, 3))[:, None]
    return blend(c, BRASS, .95 * sstep(.006, .0, rbox(A, (.092, -.066, .742), (.024, .014, .020), .006)))


# ---- 4: lamp on a pole, great spade across the back
MAST, LANT = np.array([-.045, .075, .300]), np.array([-.045, .100, 1.130])


def mast(P):
    Q = pk(P)
    d = tube(Q, [MAST - (0, 0, .10), (-.040, .090, .60), (-.052, .084, .88), LANT - (0, 0, .070)], [.020, .019, .018, .020], sub=4)
    D = Q - LANT.astype(S.F)
    r = np.hypot(D[:, 0], D[:, 1])
    d = smin(d, smax(r - .062, np.abs(D[:, 2] + .078) - .014, .006), .005)
    d = smin(d, smax(r - .125 + 1.05 * (D[:, 2] - .070), np.abs(D[:, 2] - .115) - .045, .006), .004)      # shade
    d = smin(d, ball(D, (0, 0, .172), .020), .006)
    a = np.arctan2(D[:, 0], D[:, 1])
    t = ((a * 4 / (2 * np.pi)) % 1 - .5) * 2 * np.pi / 4
    return smin(d, smax(np.hypot(r - .072, r * np.sin(t)) - .0085, np.abs(D[:, 2]) - .085, .003), .003)


def mast_colour(P):
    Q = pk(P)
    z = Q[:, 2] - LANT[2]
    c = wood_colour(P, Q[:, 0] + Q[:, 1], .9)
    c = blend(c, iron_colour(P, .4, 1.1), sstep(-.095, -.090, z))
    return blend(c, BRASS, .9 * sstep(.066, .072, z))


def lant(P):
    return ell(pk(P), LANT, (.060, .060, .078))


def lant_colour(P):
    D = pk(P) - LANT.astype(S.F)
    return blend(col((1.0, .66, .22), len(P)), (.95, .36, .07), sstep(.02, .075, np.abs(D[:, 2])))


GS_A, GS_B = np.array([-.285, .170, .060]), np.array([.235, .185, .820])
GS_U = (GS_B - GS_A) / np.linalg.norm(GS_B - GS_A)
GS_N = np.array([0, 1.0, 0]) - GS_U * GS_U[1]
GS_N /= np.linalg.norm(GS_N)
GS_W = np.cross(GS_U, GS_N)


def gs_loc(P):
    D = pk(P) - GS_B.astype(S.F)
    return np.stack([D @ GS_W.astype(S.F), D @ GS_N.astype(S.F), D @ GS_U.astype(S.F)], 1)


def spade4(P):
    L = gs_loc(P)
    w, n, u = L[:, 0], L[:, 1], L[:, 2]
    long = float(np.linalg.norm(GS_B - GS_A))
    d = cap(L, (0, 0, -long), (0, 0, .02), .0225)
    d = smin(d, cap(L, (-.062, 0, -long), (.062, 0, -long), .024), .012)
    half = .140 * np.sqrt(np.clip(1 - np.clip((u - .20) / .16, 0, 1) ** 2.2, 0, 1)) + .002
    b = smax(np.abs(n + 1.3 * w * w - .014) - .012, np.maximum(np.abs(w) - half, np.maximum(.010 - u, u - .358)), .006) * .85
    d = smin(d, b, .008)
    d = smin(d, smax(np.hypot(w, n) - .034, np.abs(u + .005) - .060, .008), .008)
    return smin(d, cap(L, (-.135, .0, .016), (.135, .0, .016), .017), .006)


def spade4_colour(P):
    L = gs_loc(P)
    c = blend(wood_colour(P, L[:, 0] + L[:, 1], 1.0), iron_colour(P, .65, 1.15), sstep(-.068, -.062, L[:, 2]))
    e = np.maximum(sstep(.300, .350, L[:, 2]), sstep(.112, .135, np.abs(L[:, 0])) * (L[:, 2] > .03))
    c = blend(c, (.700, .690, .740), .85 * e)
    return blend(c, np.array(MUD), .6 * sstep(.1, .5, S.fbm(P, 11, 2, 17)) * (L[:, 2] > .05) * (1 - e))


# ---- 5: the drill hangs on the end of its post, modelled level: x left, f ahead, z up from the pivot
DR_A = -.420
DR = wor(np.array([[DR_A, 0, 0]]))[0]
BIT0, BIT1, BIT_R = .100, .540, .195
WHEEL = np.array([0, .035, .205])


def dr(P):
    Q = P - DR.astype(S.F)
    return Q[:, 0], -Q[:, 1], Q[:, 2]


def dr_box(x, f, z):
    return np.array([DR[0] + x[0], DR[1] - f[1], DR[2] + z[0]]), np.array([DR[0] + x[1], DR[1] - f[0], DR[2] + z[1]])


def post5(P):
    L = loc(P)
    d = cap(L, (DR_A, 0, 0), (.350, 0, 0), .0225)
    d = smin(d, cap(L, (.350, 0, -.090), (.350, 0, .090), .025), .012)
    for a0 in (.0, .225):
        d = smin(d, smax(np.hypot(L[:, 1], L[:, 2]) - .031 - .003 * np.sin(L[:, 0] * 190), np.abs(L[:, 0] - a0) - .070, .006), .004)
    return d


def post5_colour(P):
    L = loc(P)
    c = iron_colour(P, .35, 1.1)
    c = blend(c, (.200, .095, .060), np.maximum(sstep(.074, .070, np.abs(L[:, 0])), sstep(.074, .070, np.abs(L[:, 0] - .225))))
    return blend(c, BRASS, sstep(.040, .046, np.abs(L[:, 2])) * (L[:, 0] > .30))


def housing_heat(P):
    x, f, z = dr(P)
    r, a = np.hypot(x, z), np.arctan2(x, z)
    slit = np.abs(((a * 12 / (2 * np.pi)) % 1) - .5) * 2 * np.pi / 12 * .17
    back = sstep(.020, .015, slit) * sstep(.036, .030, np.abs(f + .045)) * (r > .150)
    return np.maximum(back, sstep(.080, .086, f) * sstep(.172, .160, r))


def housing5(P):
    x, f, z = dr(P)
    Q = np.stack([x, f, z], 1)
    r, a = np.hypot(x, z), np.arctan2(x, z)
    d = smax(r - .170 - .10 * np.minimum(f, 0), np.abs(f + .040) - .130, .030)
    for f0, R in ((.066, .188), (-.110, .172)):
        d = smin(d, smax(np.abs(r - R + .010) - .016, np.abs(f - f0) - .020, .006), .004)
    n = 14
    w = np.abs((a * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi / n * .18
    d = smin(d, S.ln(np.stack([w, f - .066, r - .186], 1)) - .013, .004)
    d = d + .010 * housing_heat(P)
    d = smin(d, ell(Q, (0, -.175, 0), (.090, .045, .090)), .012)
    A = np.stack([np.abs(x), f, z], 1)
    for f1, f2 in ((.030, .070), (-.090, -.140)):                                # legs down to the skids
        d = smin(d, cap(A, (.110, f1, -.100), (.185, f2, -.385), .022, .018), .010)
    d = smin(d, tube(A, [(.185, -.200, -.392), (.185, -.10, -.400), (.185, .080, -.400), (.185, .160, -.365)], [.021] * 4, sub=3), .010)
    d = smin(d, smax(np.hypot(x, z - .10) - .040, np.abs(f - WHEEL[1]) - .026, .006), .006)
    for s in (1, -1):                                                         # fork that carries the wheel
        d = smin(d, cap(Q, (s * .045, WHEEL[1], .13), (s * .045, WHEEL[1], WHEEL[2]), .017), .008)
    return d


def housing5_colour(P):
    x, f, z = dr(P)
    r = np.hypot(x, z)
    c = blend(col((.330, .120, .058), len(P)) * (1 + .22 * S.fbm(P, 6, 2, 4))[:, None], (.150, .330, .270), .55 * sstep(.1, .45, S.fbm(P, 8, 3, 21)))
    c = blend(c, iron_colour(P, .4, 1.0), np.maximum(sstep(.195, .200, r), sstep(-.166, -.172, f)))
    for f0 in (.066, -.110):
        c = blend(c, BRASS, .95 * sstep(.024, .020, np.abs(f - f0)) * (r > .165) * (r < .205))
    return blend(c, HOT, housing_heat(P))


def bit_loc(P):
    x, f, z = dr(P)
    u = np.clip((f - BIT0) / (BIT1 - BIT0), 0, 1)
    a = np.arctan2(x, z)
    turn = (a * 2 / (2 * np.pi) + 3.6 * u ** .85) % 1                          # two threads
    ridge = 1 - np.abs(turn - .5) * 2
    return np.hypot(x, z), f, u, ridge


def bit5(P):
    r, f, u, ridge = bit_loc(P)
    R = BIT_R * (1 - u) ** .92 + .004
    d = r - R * (.70 + .34 * sstep(.25, .85, ridge))
    d = smax(d, np.maximum(BIT0 - f, f - BIT1), .008) * .55
    return smin(d, smax(r - .060, np.abs(f - BIT0 + .015) - .030, .004), .006)


def bit5_colour(P):
    r, f, u, ridge = bit_loc(P)
    c = iron_colour(P, .55, .95)
    c = blend(c, (.780, .760, .820), .95 * sstep(.60, .86, ridge))
    c = blend(c, np.array(MUD) * .9, .55 * sstep(.45, .15, ridge) * sstep(-.1, .4, S.fbm(P, 12, 2, 5)))
    return blend(c, (1.0, .70, .34), .8 * sstep(.86, .99, u))


def bit_glow(P):
    r, f, u, ridge = bit_loc(P)
    return np.array(HOT, dtype=S.F)[None] * (.9 * sstep(.86, .99, u) + .30 * sstep(.80, .95, ridge) * sstep(.45, .9, u))[:, None]


def wheel5(P):
    x, f, z = dr(P)
    q1, q2 = f - WHEEL[1], z - WHEEL[2]
    r = np.hypot(q1, q2)
    t = ((np.arctan2(q1, q2) * 5 / (2 * np.pi)) % 1 - .5) * 2 * np.pi / 5
    d = np.hypot(r - .108, x) - .0170
    d = smin(d, smax(np.hypot(r * np.sin(t), x) - .0115, r - .108, .004), .006)
    d = smin(d, smax(r - .026, np.abs(x) - .072, .006), .006)
    Q = np.stack([x, q1, q2], 1)
    d = smin(d, cap(Q, (.070, 0, 0), (.080, .070, .070), .014), .006)
    return smin(d, cap(Q, (.080, .070, .070), (.170, .070, .070), .0225, .0245), .006)


def wheel5_colour(P):
    x, f, z = dr(P)
    r = np.hypot(f - WHEEL[1], z - WHEEL[2])
    c = blend(iron_colour(P, .3, 1.2), col((.500, .058, .040), len(P)) * (1.1 + .25 * S.fbm(P, 12, 2, 4))[:, None], sstep(.030, .024, np.abs(x)))
    c = blend(c, BRASS, (r < .032) * 1.0)
    return blend(c, wood_colour(P, r, 1.3), (x > .096) * 1.0)


def glow_of(f):
    return lambda P: np.array(HOT, dtype=S.F)[None] * f(P)[:, None]


# ------------------------------------------------------------------ stitches
HEAD_SEAM = seams("dhead", head_skin, [[O + np.array(q) * HS for q in ((-.060, -.090, .010), (-.074, -.076, -.022), (-.074, -.066, -.056))]])
COAT_SEAM = seams("coat", coat, [
    [(-.082, .20, .698), (-.016, .20, .696), (-.018, .20, .634), (-.084, .20, .636), (-.082, .20, .692)],
    [(.150, .10, .772), (.128, .13, .720), (.112, .14, .650)], [(.060, -.16, .720), (.066, -.16, .660), (.060, -.15, .600)]])
KNEE = J["knee.L"]
TR_SEAM = seams("dtr", trousers, [[KNEE + np.array(q) for q in ((-.030, -.09, .040), (.006, -.09, .046), (.036, -.09, .034))]])


def GRADIENT(P):
    return mix(.86, 1.12, sstep(.02, 1.0, P[:, 2]))


# ------------------------------------------------------------------ weights
def w_torso(P):
    z = P[:, 2]
    out = chain(z, [("hips", -9), ("spine", .565), ("chest", .670)], [.05, .05, .05])
    nk = .5 * sstep(.820, .870, z) * sstep(.14, .09, np.hypot(P[:, 0], P[:, 1] - .02))
    out = {k: v * (1 - nk) for k, v in out.items()}
    out["neck"] = nk
    return out


def w_coat(P):
    out = w_torso(P)
    z = P[:, 2]
    low = .92 * sstep(.500, .360, z)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .02))
    q = {"hem.F": np.maximum(np.cos(th), 0) ** 2, "tail.L": np.maximum(-np.cos(th), 0) ** 2 * (P[:, 0] > .01), "tail.R": np.maximum(-np.cos(th), 0) ** 2 * (P[:, 0] <= .01),
         "hem.L": np.maximum(np.sin(th), 0) ** 2, "hem.R": np.maximum(-np.sin(th), 0) ** 2}
    out = {k: v * (1 - low) for k, v in out.items()}
    out.update({k: v * low for k, v in q.items()})
    for s, n in ((1, "L"), (-1, "R")):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        da = np.minimum(cap(Q, a, b, .054), cap(Q, b, w, .054))
        m = sstep(-.030, .028, torso_vol(Q) - da) * sstep(.058, .108, Q[:, 0] + .25 * (Q[:, 2] - .80)) * (z > .42)
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.034, .034, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        sh = sstep(-.030, .050, (Q - a.astype(S.F)) @ d1.astype(S.F))
        out = blendw(out, {"clav." + n: 1 - sh, "uparm." + n: sh * (1 - el), "foarm." + n: sh * el}, m)
    return out


def w_belt(P):
    m = sstep(BELT - .02, BELT - .07, P[:, 2])
    return {"hips": .55 * (1 - m), "spine": .45 * (1 - m), "hem.F": m}


def w_coil(P):
    m = .9 * sstep(.62, .50, P[:, 2])
    return {"coil": 1 - m, "tail.R": 0 * m, "coil2": m}


def w_trousers(P):
    out = {}
    for s, n in ((1, "L"), (-1, "R")):
        side = (P[:, 0] > 0) if s > 0 else (P[:, 0] <= 0)
        for k, v in chain(-P[:, 2], [("hips", -9), ("thigh." + n, -.455), ("shin." + n, -.275)], [.04, .04, .045]).items():
            out[k] = out.get(k, 0) + v * side
    return out


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        sh = sstep(.080, .150, Q[:, 2])
        t = sstep(-.062, -.104, Q[:, 1]) * (1 - sh)
        return {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - t), "toe." + n: t}
    return f


def rig():
    from zkit.anim import Rig
    from artkit.glb import qfrommat
    g = RG.gl
    L = RG.humanoid(B, H, HS)
    w = lambda a, b, c: tuple(wor(np.array([[a, b, c]]))[0])
    L += [("hem.F", "hips", (0, -.09, .47)), ("hem.L", "hips", (.12, .02, .47)), ("hem.R", "hips", (-.12, .02, .47)), ("tail.L", "hips", (.06, .13, .47)), ("tail.R", "hips", (-.05, .13, .47)),
          ("coil", "chest", (-.01, .10, .77)), ("coil2", "coil", (-.092, .175, .60)), ("weapon", "hand.R", tuple(GRIP)),
          ("mast", "chest", tuple(PK_O + np.asarray(PK_R, float) @ MAST)), ("pick", "hand.L", tuple(PICK)), ("drill", "weapon", tuple(DR)),
          ("bit", "drill", tuple(DR + (0, -BIT0, 0))), ("crank", "drill", tuple(DR + (0, -WHEEL[1], WHEEL[2])))]
    sp = [dict(bones=["coil", "coil2"], tips=[g((-.012, .17, .62)), g((-.080, .172, .46))], k=.26, damp=.76, limit=22),
          dict(bones=["mast"], tips=[g(PK_O + np.asarray(PK_R, float) @ LANT)], k=.34, damp=.78, limit=12)]
    for k, q in (("hem.F", (0, -.11, .37)), ("hem.L", (.15, .02, .36)), ("hem.R", (-.15, .02, .36)), ("tail.L", (.07, .17, .27)), ("tail.R", (-.06, .17, .27))):
        sp.append(dict(bones=[k], tips=[g(q)], k=.24, damp=.76, limit=34))
    to = lambda M: np.stack([g(M[:, i]) for i in range(3)], 1)
    left, right = to(B.hand_R), to(_M)
    goal = np.stack([right[:, 0], -right[:, 1], right[:, 2]], 1)          # both thumbs the same way along the shaft
    rot = qfrommat(goal @ np.linalg.inv(left))
    lp = g(GRIP) - goal @ np.array([0, .026, .072]) * HK
    return Rig(L, B, sp, second=dict(pos=lp, rot=rot, axis=g(BU)))


def attach():
    g = RG.gl
    w = lambda a, b, c: tuple(g(wor(np.array([[a, b, c]]))[0]))
    return {"muzzle": ("weapon", w(TIP, 0, 0)), "hand": ("weapon", tuple(g(GRIP))), "head": ("head", tuple(g(O + np.array((0, .02, .24)) * HS))),
            "center": ("chest", tuple(g((0, 0, .66)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import classic_digger_anim as A
    return A.clips(R)


def ch_coat(P, N):
    lab = (N[:, 1] > 0).astype(int)
    for i, s in enumerate((1, -1)):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        arm = (np.minimum(cap(Q, a, b, .054), cap(Q, b, w, .054)) < torso_vol(P) - .012) & (Q[:, 0] > .09) & (P[:, 2] > .43)
        lab = np.where(arm, 2 + 2 * i + (N[:, 1] > 0), lab)
    inner = (np.einsum("ij,ij->i", (P - (0, .02, 0))[:, :2], N[:, :2]) < 0) & (P[:, 2] < .46) & (lab < 2)
    return np.where(inner, 6 + (P[:, 1] > .03), lab)


def ch_blade(P, N):
    return (N @ BN > 0).astype(int)


def ch_blade4(P, N):
    return (N @ (np.asarray(PK_R, float) @ GS_N) > 0).astype(int)


def parts():
    out = []
    add = lambda *a, **k: out.append(Part(*a, **k))
    lo, hi = hbox((0, -.020, -.02), (.18, .25, .23))
    add("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2100, head_weights(O, HS, H), .58, chart=ch_head(O, HS, H), uvs={1: .6, 3: .6, 4: .45, 5: .45}, density=1.6, **sewn_kw(HEAD_SEAM))
    for s, n in ((1, "L"), (-1, "R")):
        lo, hi = box(J["wrist." + n] + (s * .05, -.02, -.06), (.22, .22, .28))
        add("arm." + n, arm_skin(s), hand_colour(B, s, SKIN_D), lo, hi, 880, hand_weights(B, s), .58, chart=ch_hand(B, s), density=1.1)
        lo, hi = hbox(H.eye[s], .046)
        ec = amber(O + H.eye[s] * HS, s, look=(-.10, -1, -.12))
        add("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), ec, lo, hi, 170, rigid("eye." + n), .22, mat="eyes", glow=lambda P, ec=ec: ec(P) ** 1.15, density=2.4, uvs={1: .15}, cavity=0)
        lo, hi = hbox(H.eye[s], .056)
        add("lid." + n, in_head(lambda Q, s=s: H.lid(Q, s, True)), flat((.220, .125, .245)), lo, hi, 210, rigid("lid." + n), .58, step=.0030, density=.9, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3})
        lo, hi = hbox((s * .048, -.10, .06), (.070, .08, .05))
        add("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.0135, length=.042)), flat((.300, .270, .330)), lo, hi, 140, rigid("brow." + n), .9, step=.003, density=1.0)
    teeth = [(-.0125, 1, .023, .030, 3), (.0125, 1, .022, .026, -3)]
    lo, hi = hbox((0, -.08, -.105), (.05, .08, .055))
    add("teeth", in_head(lambda Q: H.teeth(Q, teeth)), flat(BONE, .25), lo, hi, 120, rigid("head"), .4, step=.0024)
    lo, hi = hbox((0, .03, .14), (.20, .22, .12))
    add("felt", felt, felt_colour, lo, hi, 880, rigid("head"), .93)
    lo, hi = hbox(LAMP, .072)
    add("lamp", lamp, lamp_colour, lo, hi, 300, rigid("head"), .45, .6, step=.0030)
    add("glass", glass, glass_colour, lo, hi, 90, rigid("head"), .20, mat="eyes", glow=lambda P: glass_colour(P) * .9, step=.0030, cavity=0, density=1.4)
    lo, hi = hbox((0, .0, .105), (.13, .16, .065))
    add("goggles", goggles, goggles_colour, lo, hi, 560, rigid("head"), .55, step=.0032)
    add("lenses", lenses, lens_colour, lo, hi, 100, rigid("head"), .15, step=.0030, cavity=0)
    add("coat", coat, sewn(coat_colour, COAT_SEAM), (-.43, -.18, .22), (.43, .26, .94), 2140, w_coat, .93, chart=ch_coat, uvs={6: .35, 7: .35}, **sewn_kw(COAT_SEAM))
    add("belt", belt, belt_colour, (-.17, -.17, .37), (.17, .17, .60), 420, w_belt, .9, step=.0032, density=.8)
    add("coil", coil, coil_colour, (-.19, .03, .42), (.17, .27, .84), 600, w_coil, .9, step=.0040, density=.8, node="star1to2")
    add("trousers", trousers, sewn(trousers_colour, TR_SEAM), (-.18, -.12, .12), (.18, .13, .48), 600, w_trousers, .93, density=.8, **sewn_kw(TR_SEAM))
    lo, hi = box((AX, AY - .05, .12), (.09, .17, .13))
    add("boot", boot, boot_colour, lo, hi, 480, w_foot(1), .42, chart=ch_sole, uvs={1: .4})
    lo, hi = box(J["ankle.R"] + (0, -.05, .06), (.11, .19, .19))
    add("foot.R", foot_r, foot_r_colour, lo, hi, 540, w_foot(-1), .62, chart=ch_sole, uvs={1: .4})
    lo, hi = lbox((SOCK - .02, -.05, -.12), (TOP + .05, .05, .12))
    add("shaft", shaft, shaft_colour, lo, hi, 560, rigid("weapon"), .72, node="star1to4", mat="tool", step=.0040)
    lo, hi = lbox((TIP - .02, -.10, -.19), (SOCK + .08, .07, .19))
    add("blade", blade, blade_colour, lo, hi, 700, rigid("weapon"), .42, blade_metal, node="star1to4", mat="tool", chart=ch_blade, step=.0040)
    # ---- stars
    st = lambda *a, **k: out.append(Part(*a, mat="tool", **k))
    on = rigid("chest")
    round_ = lambda P, N: (N[:, 0] > 0) * 1 + 2 * (N[:, 1] > 0)
    st("pick", pick, pick_colour, PICK + (-.06, -.29, -.19), PICK + (.06, .28, .52), 460, rigid("pick"), .50, star_metal(pick_colour), node="star2to4", density=.8)
    lo, hi = pk_box((-.21, -.18, -.03), (.21, .18, .45))
    st("basket", basket, basket_colour, lo, hi, 1000, on, .90, node="star3", chart=round_, step=.0052, density=.62)
    lo, hi = pk_box((-.20, -.07, .16), (.21, .11, .78))
    st("stakes", stakes, stakes_colour, lo, hi, 330, on, .85, node="star3", step=.0052, density=.6)
    st("straps", straps, straps_colour, (-.16, -.10, .51), (.16, .27, .91), 420, w_torso, .75, node="star3", step=.0042, density=.55)
    lo, hi = pk_box((-.19, -.05, .17), (.10, .24, 1.34))
    st("mast", mast, mast_colour, lo, hi, 620, rigid("mast"), .55, star_metal(mast_colour), node="star4", step=.0050, density=.6)
    lo, hi = pk_box((-.12, .02, 1.03), (.03, .18, 1.23))
    st("lantern", lant, lant_colour, lo, hi, 130, rigid("mast"), .25, glow=lambda P: lant_colour(P) * 1.0, node="star4", step=.0036, density=.6, cavity=0)
    lo, hi = pk_box((-.38, .08, -.02), (.52, .28, 1.18))
    st("spade4", spade4, spade4_colour, lo, hi, 560, on, .50, star_metal(spade4_colour), node="star4", chart=ch_blade4, step=.0052, density=.6)
    lo, hi = lbox((DR_A - .04, -.05, -.13), (.40, .05, .13))
    st("post5", post5, post5_colour, lo, hi, 300, rigid("weapon"), .55, star_metal(post5_colour), node="star5", step=.0042, density=.55)
    lo, hi = dr_box((-.24, .24), (-.25, .21), (-.44, .25))
    st("housing5", housing5, housing5_colour, lo, hi, 1250, rigid("drill"), .42, star_metal(housing5_colour), glow=glow_of(housing_heat), node="star5", chart=round_, step=.0056, density=.62)
    lo, hi = dr_box((-.23, .23), (.03, .57), (-.23, .23))
    st("bit5", bit5, bit5_colour, lo, hi, 1150, rigid("bit"), .30, star_metal(bit5_colour, .8), glow=bit_glow, node="star5", chart=lambda P, N: ((P - DR)[:, 0] > 0) * 1 + 2 * ((P - DR)[:, 2] > 0), step=.0050, density=.75)
    lo, hi = dr_box((-.10, .22), (-.12, .19), (.05, .36))
    st("wheel5", wheel5, wheel5_colour, lo, hi, 460, rigid("crank"), .42, star_metal(wheel5_colour, .4), node="star5", chart=lambda P, N: (N[:, 0] > 0) * 1, step=.0040, density=.6)
    return out
