"""classic-gargantuar: the bell ringer. Hunchback giant with a tonsure and corks in his ears; his hammer is a bronze bell
on a broken beam, used mouth down. An imp hangs inside by its feet: its head is the clapper (separate node "imp")."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, torus, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "classic-gargantuar"
AO_ALONE = (("beam", "bell", "rope", "imp_head", "imp_eyes", "imp_helmet", "imp_body"), ("bell5",), ("spikes",), ("pads",), ("crown",))   # groups; star parts must not darken what they do not cover yet
SCALE = .925
MIRROR = True            # the bell goes to the camera side; everything here is written right-handed
B = Body(
    hips=(0, .050, .700), spine=(0, .060, .860), chest=(0, .080, 1.080), neck=(0, -.060, 1.330), head=(0, -.170, 1.390),
    head_o=(0, -.330, 1.500), clav=(.120, .050, 1.330), shoulder=(.375, .060, 1.300), elbow=(.610, .110, .990), wrist=(.800, .010, .700),
    hip=(.165, .050, .640), knee=(.215, -.030, .390), ankle=(.225, .060, .135), toe=(.250, -.150, .046),
    arm_r=(.145, .118, .135, .092), leg_r=(.140, .112, .108, .082), hand_s=3.05, foot_s=2.35, finger_fan=.20)
J, O = B.J, B.head_o
HK = B.p["hand_s"]
HS = 1.72
H = Head(cranium=(.108, .122, .112), cranium_c=(0, .022, .070), face=(.108, .108, .118), face_c=(0, -.014, -.022),
         jowl=(.066, .080, .080), jowl_c=(.060, -.022, -.110), chin=(.076, .062, .052), chin_c=(0, -.068, -.148),
         eye_c=(.050, -.100, .018), eye_r=.0320, socket=.044, brow_z=.058, brow_out=.027,
         nose=[(0, -.120, .034), (.004, -.158, .010), (.010, -.180, -.038)], nose_r=[.016, .024, .034], nostril=.010,
         mouth_z=-.106, mouth_w=.074, mouth_h=.017, mouth_sag=.022, mouth_y=-.100, mouth_deep=.100, mouth_skew=.010, lip=.0105,
         ear=(.018, .046, .058), ear_c=(.122, .030, -.004), ear_yaw=44, ear_tilt=-8, ear_notch=False,
         neck_r=.082, neck_to=(0, .150, -.120))
SKIN_G = (.318, .285, .435)
SACK, SACK_D, WOOD = (.400, .270, .250), (.235, .140, .190), (.300, .155, .090)
BRONZE, PATINA = (.400, .205, .078), (.130, .340, .265)


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


# ------------------------------------------------------------------ head
def head_skin(P):
    return H.skin(hs(P)) * S.F(HS)


def head_colour(P):
    Q = hs(P)
    A = S.absx(Q)
    c = skin_colour(P * 1.4, SKIN_G)
    e = H.p["eye_c"]
    c = blend(c, (.110, .045, .125), .85 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .006), (.044, .05, .040))))
    tip = np.array(H.p["nose"][-1])
    c = blend(c, (.420, .160, .230), .75 * sstep(.056, .012, S.ln(Q - tip.astype(S.F))))
    c = blend(c, (.420, .185, .270), .55 * sstep(.030, -.030, ell(A, (.122, .03, .0), (.030, .05, .065))))
    c = blend(c, (.330, .125, .205), .75 * sstep(.013, .003, np.abs(H.mouth_d(Q))) * (Q[:, 1] < -.05))
    # stubble shadow
    c = blend(c, (.150, .130, .215), .45 * sstep(-.055, -.110, Q[:, 2]) * (Q[:, 1] < .02))
    return blend(c, (.055, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))


def hair(P):
    """Tonsure: a thick ring of combed clay hair, open on top, thin over the brow."""
    Q = hs(P)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    th = np.arctan2(Q[:, 0], -(Q[:, 1] - .02))
    lo = .062 - .070 * sstep(.9, 1.9, np.abs(th)) - .045 * sstep(1.9, 2.9, np.abs(th))
    hi = .128 - .012 * np.cos(th)
    mid = (lo + hi) / 2
    band = np.abs(Q[:, 2] - mid) - (hi - lo) / 2
    lock = crease(th * 17 + 2.2 * S.noise(Q, 9, 4) + Q[:, 2] * 30, 1.6)
    d = smax(sk - .030 - .010 * np.sin(th * 3 + 1) + .012 * lock, band + .008 * S.noise(Q, 24, 6) + .010 * lock, .022)
    return smax(d, -(sk + .004), .003) * S.F(HS)


def hair_colour(P):
    Q = hs(P)
    th = np.arctan2(Q[:, 0], -(Q[:, 1] - .02))
    return col((.115, .070, .120), len(P)) * (1.1 + .5 * np.sin(th * 34 + Q[:, 2] * 60 + 3 * S.noise(Q, 12, 2)) * .35 + .2 * S.fbm(Q, 8, 2, 3))[:, None]


def corks(P):
    Q = hs(P)
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        a, b = np.array((s * .108, .012, .000)), np.array((s * .172, -.010, .006 + .008 * s))
        u = (b - a) / np.linalg.norm(b - a)
        c = smax(cap(Q, a, b, .019, .025), S.half(Q, b, u), .005)
        d = np.minimum(d, c)
    return d * S.F(HS)


# ------------------------------------------------------------------ arms: bare, one bandaged, one wrapped with rope
def arm_skin(s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]

    def f(P):
        Q = B.side(P, s)
        d = B.arm(Q)
        d = smin(d, ell(Q, a + (b - a) * .45 + (.020, -.050, .020), (.085, .080, .130), S.rot(0, -36, 0)), .05)      # biceps
        d = smin(d, ell(Q, b + (w - b) * .28 + (.020, .010, .020), (.105, .110, .150), S.rot(12, -32, 0)), .05)     # forearm
        d = smin(d, ball(Q, b + (.012, .062, -.010), .060), .05)
        d = smin(d, B.hand(Q), .045)
        ax = (w - b) / np.linalg.norm(w - b)
        t = (Q - b.astype(S.F)) @ ax.astype(S.F)
        L = float(np.linalg.norm(w - b))
        if s > 0:      # three turns of dirty bandage
            v = (t - L * .52) / .046 + .35 * np.sin(np.arctan2(Q[:, 1] - b[1], Q[:, 0] - b[0] - .6 * t))
            in_ = sstep(-1.75, -1.6, v) * sstep(1.75, 1.6, v)
            d = d - in_ * (.010 + .007 * np.abs(np.sin(np.pi * v * .86)) ** .6)
        else:          # hemp rope around the wrist
            for k in range(3):
                d = d - .016 * np.exp(-((t - L * (.74 + .085 * k)) / .015) ** 2)
        return smax(d, -S.half(Q, a + (b - a) * .22, b - a), .010)
    return f


def arm_colour(s):
    b, w = J["elbow.L"], J["wrist.L"]
    base = hand_colour(B, s, SKIN_G)

    def f(P):
        Q = B.side(P, s)
        c = base(P)
        ax = (w - b) / np.linalg.norm(w - b)
        t = (Q - b.astype(S.F)) @ ax.astype(S.F)
        L = float(np.linalg.norm(w - b))
        c = blend(c, (.150, .115, .235), .45 * sstep(.05, -.15, t))
        if s > 0:
            v = (t - L * .52) / .046 + .35 * np.sin(np.arctan2(Q[:, 1] - b[1], Q[:, 0] - b[0] - .6 * t))
            m = sstep(-1.8, -1.65, v) * sstep(1.8, 1.65, v)
            c = blend(c, np.array(CLOTH) * (.88), m)
            return blend(c, (.170, .110, .095), .5 * m * sstep(.1, .7, S.fbm(P, 14, 2, 3)))
        m = 0
        for k in range(3):
            m = np.maximum(m, sstep(.017, .013, np.abs(t - L * (.74 + .085 * k))))
        ang = np.arctan2(Q[:, 1] - b[1], Q[:, 0] - b[0] - .6 * t)
        rope = np.array((.330, .230, .130)) * (1 + .35 * np.sin(ang * 16 + t * 260))[:, None]
        return c + (rope - c) * np.asarray(m)[:, None]
    return f


# ------------------------------------------------------------------ sackcloth smock
def torso_vol(P):
    d = ell(P, (0, .050, 1.180), (.360, .275, .260))
    d = smin(d, ell(P, (.040, .230, 1.400), (.300, .230, .250)), .13)                # the hump, off centre
    d = smin(d, ell(P, (0, -.055, .890), (.335, .305, .240)), .13)
    d = smin(d, ell(P, (0, .045, .690), (.320, .280, .200)), .12)
    return smin(d, tube(P, [(-.33, .060, 1.310), (0, .100, 1.360), (.33, .060, 1.310)], [.155, .190, .155]), .08)


BELT = .770


def belt_line(P):
    return P[:, 2] - BELT - .030 * np.sin(np.arctan2(P[:, 0], -P[:, 1]) + .5) + .10 * np.maximum(-P[:, 1] - .15, 0)


def smock(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = torso_vol(P) - .006
    th = np.arctan2(x, -(y - .03))
    b = belt_line(P)
    low = sstep(.03, -.20, b)
    d = d - .030 * low * sstep(0, -.25, b) + low * .030 * crease(th * 9 + 1.8 * S.noise(P, (3.5, 3.5, 1.5), 2) + .6, 1.7) - low * .008
    up = sstep(.02, .12, b)
    # cloth pulled in at the belt, sagging above it
    d = d + .026 * np.exp(-(b / .040) ** 2) - .014 * np.exp(-((b - .085) / .055) ** 2)
    d = d + .020 * up * crease(th * 7 + z * 9 + 2.2 * S.noise(P, 3.2, 7), 2.0) * np.exp(-((b - .10) / .14) ** 2)
    d = d + .017 * up * crease(z * 33 + 3.5 * np.abs(x) * 3 + 1.8 * S.noise(P, 3.4, 4), 2.3) * sstep(.02, -.10, y) * sstep(1.30, 1.18, z)
    d = d + .015 * crease((z * .8 - x * .55) * 34 + 1.6 * S.noise(P, 3, 9), 2.2) * sstep(.10, .24, y) * sstep(1.62, 1.48, z) * up
    for s in (1, -1):
        Q = B.side(P, s)
        a, e = J["shoulder.L"], J["elbow.L"]
        en = a + (e - a) * (.40 if s > 0 else .24)
        g = tube(Q, [a - (.12, 0, -.01), a, en], [.150, .178, .172], sub=4)
        ax = (e - a) / np.linalg.norm(e - a)
        g = g + .012 * crease(((Q - a.astype(S.F)) @ ax.astype(S.F)) * 52 + 1.6 * S.noise(Q, 4, 6 + s), 2.0)
        g = smax(g, S.half(Q, en, ax) + .016 * S.noise(Q, 17, 8 + s), .010)
        g = smax(g, -cap(Q, en - ax * .06, en + ax * .15, .128, .150), .010)
        d = smin(d, g, .050)
    hem = .455 + .020 * np.sin(th * 2 + .4) + .026 * S.noise(np.stack([th * .5, 0 * z, 0 * z], 1), 6, 9) + .014 * S.noise(P, 16, 5)
    d = smax(d, hem - z, .010)
    d = smax(d, -smax(torso_vol(P) + .012, z - .600, .03), .010)
    # cowl: a heavy roll of cloth around the neck, with a dropped hood behind
    cowl = tube(P, [(0, -.250, 1.180), (.150, -.190, 1.260), (.235, -.040, 1.390), (.190, .110, 1.500), (0, .180, 1.560), (-.190, .110, 1.500), (-.235, -.040, 1.390), (-.150, -.190, 1.260), (0, -.250, 1.180)], [.052, .056, .064, .072, .078, .072, .064, .056, .052], sub=4)
    cowl = cowl + .013 * crease(np.arctan2(x, -(y + .02)) * 8 + z * 20 + 1.8 * S.noise(P, 5, 3), 1.9)
    d = smax(d, -ell(P, (0, -.140, 1.440), (.170, .190, .170)), .03)
    return smin(d, cowl, .016)


def smock_colour(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    c = col(SACK, len(P)) * (1.18 + .20 * S.fbm(P, 3, 2, 11))[:, None]
    c = blend(c, SACK_D, .55 * sstep(.05, .65, S.fbm(P, 5, 3, 21)))
    c = blend(c, (.300, .185, .200), .45 * sstep(1.18, 1.42, z + .2 * np.abs(x)))
    c = blend(c, (.150, .095, .130), .45 * sstep(.62, .46, z + .05 * S.fbm(P, 9, 2, 5)))
    # two honest patches
    p1 = np.maximum(np.abs((x - .125) + .2 * (z - 1.36)) - .080, np.abs((z - 1.36) - .15 * (x - .125)) - .066) + .004 * S.noise(P, 30, 3)
    c = blend(c, np.array(ROSE) * .80, .95 * sstep(.004, -.004, p1) * (y > .15))
    p2 = np.maximum(np.abs((x + .13) - .2 * (z - .98)) - .066, np.abs(z - .98) - .056) + .004 * S.noise(P, 30, 5)
    return blend(c, np.array(INK) * 1.7, .95 * sstep(.004, -.004, p2) * (y < -.1))


def belt(P):
    d0 = torso_vol(P)
    b = belt_line(P)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .03))
    d = np.hypot(np.maximum(np.abs(d0 - .010) - .004, 0), b) - .030 + .0050 * np.sin(th * 46 + b * 95)
    # the bell rope ends in a knot and hangs down
    x0, z0 = .145, .735
    k = ell(P, (x0, -.330, z0), (.052, .044, .046)) + .004 * np.sin(P[:, 0] * 130 + P[:, 2] * 90)
    e1 = tube(P, [(x0, -.345, z0 - .02), (x0 + .018, -.352, z0 - .13), (x0 + .012, -.345, z0 - .235)], [.026, .025, .036]) + .0045 * np.sin(P[:, 2] * 150 + P[:, 0] * 120)
    return smin(smin(d, k, .012), e1, .010)


def belt_colour(P):
    th = np.arctan2(P[:, 0], -(P[:, 1] - .03))
    return col((.330, .230, .130), len(P)) * (1 + .20 * np.sin(th * 46 + belt_line(P) * 95) + .15 * S.fbm(P, 9, 2, 2))[:, None]


# ------------------------------------------------------------------ legs and feet
def trousers(P):
    z = P[:, 2]
    d = np.full(len(P), 1., dtype=S.F)
    for s in (1, -1):
        Q = B.side(P, s)
        h, k, a = J["hip.L"], J["knee.L"], J["ankle.L"]
        en = k + (a - k) * (.62 if s > 0 else .30)
        g = tube(Q, [h, (h + k) / 2, k + (0, -.010, 0), en], [.170, .158, .146, .142], sub=5)
        th = np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1]))
        amp = .018 * np.exp(-((z - .41) / .08) ** 2) + .012
        g = g + amp * crease(z * 58 + 1.5 * np.sin(th + s) + 2.2 * S.noise(Q, 4, 12 + s), 2.0) - amp * .3
        g = smax(g, en[2] + .022 * np.sin(th * 3 + s) + .016 * S.noise(Q, 15, 6 + s) - z, .008)
        g = smax(g, -cap(Q, en - (0, 0, .12), en + (0, 0, .03), .122, .105), .008)
        d = np.minimum(d, g)
    return smax(d, z - .640, .01)


def trousers_colour(P):
    c = col((.120, .088, .185), len(P)) * (1.25 + .25 * S.fbm(P, 4, 2, 4))[:, None]
    c = blend(c, (.170, .110, .175), .5 * stripes(np.arctan2(np.abs(P[:, 0]) - .2, -P[:, 1]) * 7 / (2 * np.pi), .3))
    return blend(c, (.075, .055, .060), .6 * sstep(.34, .22, P[:, 2]))


def foot_r(P):
    """Bare, bandaged round the instep, toes like potatoes."""
    Q = S.mirror(P)
    d = smin(smax(B.leg(Q), Q[:, 2] - .36, .01), B.foot(Q), .03)
    v = (Q[:, 1] + .045) / .048 + 1.2 * (Q[:, 0] - .225) + .5 * (Q[:, 2] - .1) / .05
    m = sstep(-1.6, -1.45, v) * sstep(1.6, 1.45, v)
    return d - m * (.008 + .006 * np.abs(np.sin(np.pi * v * .9)) ** .6) * sstep(.002, .02, Q[:, 2])


def foot_r_colour(P):
    Q = S.mirror(P)
    c = skin_colour(P * 1.4, SKIN_G)
    c = blend(c, (.110, .075, .080), .65 * sstep(.060, .0, P[:, 2] + .012 * S.fbm(P, 20, 2)))
    c = blend(c, (.130, .085, .110), .85 * B.toenails(Q))
    v = (Q[:, 1] + .045) / .048 + 1.2 * (Q[:, 0] - .225) + .5 * (Q[:, 2] - .1) / .05
    m = sstep(-1.7, -1.5, v) * sstep(1.7, 1.5, v)
    c = blend(c, np.array(CLOTH) * .80, m)
    return blend(c, (.150, .100, .090), .5 * m * sstep(.0, .6, S.fbm(P, 12, 2, 3)))


def clog(P):
    """A giant wooden clog on the left foot, with the shin going in."""
    x, y = J["ankle.L"][0], J["ankle.L"][1]
    d = ell(P, (x + .008, y - .080, .082), (.118, .215, .084))
    d = smin(d, ell(P, (x + .012, y - .225, .100), (.108, .100, .078)), .05)
    d = smin(d, ball(P, (x + .014, y - .315, .142), .034), .05)
    d = smin(d, ell(P, (x, y + .040, .100), (.095, .080, .090)), .03)
    d = smax(d, -smin(cap(P, (x, y, .125), (x, y, .30), .078, .092), cap(P, (x, y - .05, .150), (x, y - .05, .30), .068, .090), .03), .014)
    d = d + .0035 * np.sin((P[:, 0] + .35 * S.noise(P, 5, 2) * .1) * 150 + P[:, 2] * 40)
    d = smax(d, -rbox(P, (x, y - .075, .000), (.20, .040, .022), .010), .008)
    leg = smax(smax(B.leg(P), P[:, 2] - .36, .01), .085 - P[:, 2], .01)
    return np.minimum(smax(d, .002 - P[:, 2], .010), leg)


def clog_colour(P):
    x, y = J["ankle.L"][0], J["ankle.L"][1]
    skin = B.leg(P) < .004
    skin = skin & (np.hypot(P[:, 0] - x, P[:, 1] - y) < .082)
    g = .5 + .5 * np.sin((P[:, 0] + .035 * S.noise(P, 5, 2)) * 150 + P[:, 2] * 40)
    c = col(WOOD, len(P)) * (1.15 + .35 * g + .2 * S.fbm(P, 6, 2, 3))[:, None]
    c = blend(c, (.390, .215, .120), .55 * sstep(.105, .150, P[:, 2]) * (P[:, 1] < y - .16))
    c = blend(c, (.070, .045, .050), .6 * sstep(.05, .0, P[:, 2]))
    return np.where(skin[:, None], skin_colour(P * 1.4, SKIN_G), c)


# ------------------------------------------------------------------ the bell. Local axes: a along the beam away from the thumb,
# b palm normal, c the way the mouth looks. Origin where the right fist closes.
_M = B.hand_R * np.array([-1, 1, 1])[:, None]
BU, BN, BD = _M[:, 0], _M[:, 1], _M[:, 2]
GRIP = J["wrist.R"] + BD * .072 * HK + BN * .026 * HK
BELL_A = .700


def bl(P):
    Q = P - GRIP.astype(S.F)
    return np.stack([Q @ BU.astype(S.F), Q @ BN.astype(S.F), Q @ BD.astype(S.F)], 1)


def bw(p):
    p = np.asarray(p, float)
    return GRIP + p[..., :1] * BU + p[..., 1:2] * BN + p[..., 2:3] * BD


def lbox(lo, hi):
    c = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[k][2]] for i in (0, 1) for j in (0, 1) for k in (0, 1)], float)
    w = bw(c)
    return w.min(0) - .01, w.max(0) + .01


def beam(P):
    L = bl(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2]
    ang = np.arctan2(b, c)
    r = .060 + .004 * np.cos(4 * ang) + .012 * sstep(.30, .55, a)
    d = np.hypot(b, c) - r + .0035 * np.sin(ang * 9 + 2.5 * S.noise(L, (3, 9, 9), 2) + a * 5)
    d = smax(d, -.225 - a, .014)
    # snapped end: long splinters
    end = .955 + .085 * S.noise(np.stack([b, c, 0 * a], 1), 26, 3) + .30 * b
    d = smax(d, a - end, .008)
    for x in (BELL_A - .165, BELL_A + .165):          # iron straps carrying the crown
        d = smin(d, smax(np.hypot(b, c) - r - .013, np.abs(a - x) - .026, .005), .003)
    return d


def beam_colour(P):
    L = bl(P)
    a, b, c = L[:, 0], L[:, 1], L[:, 2]
    ang = np.arctan2(b, c)
    g = .5 + .5 * np.sin(ang * 9 + 2.5 * S.noise(L, (3, 9, 9), 2) + a * 5)
    o = col(WOOD, len(P)) * (.95 + .45 * g + .25 * S.fbm(L, (3, 14, 14), 2, 5))[:, None]
    o = blend(o, (.480, .300, .170), .80 * sstep(.875, .930, a))
    o = blend(o, (.110, .060, .065), .55 * sstep(.13, .0, np.abs(a)))                                 # greasy grip
    iron = 0
    for x in (BELL_A - .165, BELL_A + .165):
        iron = np.maximum(iron, sstep(.028, .024, np.abs(a - x)))
    return blend(o, (.125, .110, .140), .95 * iron)


def beam_metal(P):
    a = bl(P)[:, 0]
    return .75 * np.maximum(sstep(.028, .024, np.abs(a - BELL_A + .165)), sstep(.028, .024, np.abs(a - BELL_A - .165)))


BC = np.array([.075, .110, .170, .300, .450, .570, .660, .720])
BR = np.array([.040, .150, .205, .232, .252, .292, .345, .378])


def bell_r(c):
    c = np.clip(c, BC[0], BC[-1])
    i = np.clip(np.searchsorted(BC, c, "right") - 1, 0, len(BC) - 2)
    h = np.diff(BC)
    s = np.diff(BR) / h
    m = np.concatenate([[s[0]], (s[1:] + s[:-1]) / 2, [s[-1]]])
    t = (c - BC[i]) / h[i]
    return (2*t**3-3*t**2+1)*BR[i]+(t**3-2*t**2+t)*h[i]*m[i]+(-2*t**3+3*t**2)*BR[i+1]+(t**3-t**2)*h[i]*m[i+1]


def bell_polar(P):
    L = bl(P)
    a, b, c = L[:, 0] - BELL_A, L[:, 1], L[:, 2]
    return np.arctan2(a, b), np.hypot(a, b), c, a, b


def bell_dent(th, c):
    return .034 * np.exp(-(((th - 1.1) * .27) ** 2 + (c - .43) ** 2) / .085 ** 2) + .022 * np.exp(-(((th + 2.0) * .25) ** 2 + (c - .30) ** 2) / .06 ** 2)


def bell(P):
    th, rr, c, a, b = bell_polar(P)
    r = bell_r(c)
    sl = np.sqrt(1 + ((bell_r(c + .01) - bell_r(c - .01)) / .02) ** 2)
    dent = bell_dent(th, c)
    out = (rr - r + dent) / sl
    d = np.maximum(out, .098 - c)
    inner = (rr - (r - .034) + dent) / sl
    d = smax(d, -smax(inner, .150 - c, .03), .010)
    d = smax(d, c - .722, .016)
    for z0, w, h in ((.185, .012, .010), (.560, .014, .012), (.605, .009, .008)):          # raised mouldings
        d = d - h * np.exp(-((c - z0) / w) ** 2) * (out > -.02)
    d = smin(d, np.hypot(out + .010, c - .700) - .030, .012)                                    # heavy lip
    # a bite broken out of the lip, and the crack that runs up from it
    d = smax(d, -(np.hypot((th + .75) * .37, (c - .735) * 1.0) - .062 - .012 * np.sin(th * 23)), .006)
    # crown loops hold the beam
    for s in (-1, 1):
        Q = np.stack([a - s * .075, b, c], 1)
        lp = np.hypot(np.hypot(Q[:, 1], (Q[:, 2] - .010) * .92) - .098, Q[:, 0]) - .028
        d = smin(d, lp, .018)
    return d


def crack(P):
    th, rr, c, a, b = bell_polar(P)
    path = -.75 + .10 * np.sin(c * 34) + .05 * np.sin(c * 71 + 1)
    return np.exp(-(((th - path) * bell_r(c)) / (.0045 + .006 * sstep(.45, .68, c))) ** 2) * sstep(.34, .40, c) * (rr > bell_r(c) - .02)


def frieze(P):
    """Little cast moons and stars between the mouldings."""
    th, rr, c, a, b = bell_polar(P)
    n = 11
    k = np.floor(th * n / (2 * np.pi))
    u = ((th * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi * .235 / n
    v = c - .245
    moon = np.maximum(np.hypot(u, v) - .034, .030 - np.hypot(u - .017, v - .010))
    an = np.arctan2(u, v)
    star = np.hypot(u, v) - .024 - .009 * np.cos(5 * an)
    return sstep(.004, -.004, np.where(k % 2 == 0, moon, star)) * (rr > bell_r(c) - .015)


def bell_bump(P):
    return .0075 * frieze(P) - .009 * crack(P) + .0016 * S.fbm(P, 16, 2, 8)


def bell_colour(P):
    th, rr, c, a, b = bell_polar(P)
    o = col(BRONZE, len(P)) * (1.0 + .30 * S.fbm(P, 3.4, 2, 3))[:, None]
    run = sstep(-.05, .50, S.fbm(np.stack([np.sin(th) * .24, np.cos(th) * .24, c * .22], 1), 17, 3, 5))
    low = sstep(.12, .52, c)
    pat = np.clip(.30 + .75 * run * (.45 + .55 * low), 0, 1) * sstep(-.45, .15, S.fbm(P, 5, 2, 31) + .12)
    for z0 in (.200, .545, .625):
        pat = np.maximum(pat, .9 * np.exp(-((c - z0) / .016) ** 2))
    o = blend(o, np.array(PATINA) * (1.0 + .3 * S.fbm(P, 8, 2, 13))[:, None], .88 * pat)
    o = blend(o, (.620, .360, .130), .80 * frieze(P))
    worn = np.maximum(np.exp(-((c - .712) / .022) ** 2), .8 * np.exp(-((c - .562) / .009) ** 2))
    o = blend(o, (.640, .370, .140), .78 * worn * (.55 + .45 * S.fbm(P, 9, 2, 7)))
    o = blend(o, (.030, .025, .035), .85 * crack(P))
    return blend(o, (.075, .060, .085), .75 * (rr < bell_r(c) - bell_dent(th, c) - .020) * (c > .12) * (c < .70))


def bell_rough(P):
    th, rr, c, a, b = bell_polar(P)
    return np.clip(.50 + .18 * S.fbm(P, 5, 2, 31) - .10 * frieze(P) + .25 * (rr < bell_r(c) - bell_dent(th, c) - .020), .36, .9)


def bell_metal(P):
    g = bell_colour(P)
    return np.clip(.85 - 2.2 * np.maximum(g[:, 1] - g[:, 0], -.12) - .30, .15, .9)


# the pull rope: folded up inside the crown at rest, pays out when the bell joint moves away from the beam
ROPE_C = (.030, .125)


def rope(P):
    L = bl(P)
    a, b, c = L[:, 0] - BELL_A, L[:, 1], L[:, 2]
    r = np.hypot(a, b)
    d = np.abs(c - sum(ROPE_C) / 2) - (ROPE_C[1] - ROPE_C[0]) / 2
    return smax(r - .030, d, .004)


def rope_colour(P):
    L = bl(P)
    th = np.arctan2(L[:, 0] - BELL_A, L[:, 1])
    u = (L[:, 2] - ROPE_C[0]) / (ROPE_C[1] - ROPE_C[0])
    return col((.330, .230, .130), len(P)) * (1 + .4 * np.sin(th * 2 + u * 160))[:, None]


# ------------------------------------------------------------------ the imp, upside down: feet at the crown, head at the mouth
IH = .640                                             # height of its head along c


def il(P):
    L = bl(P)
    return np.stack([L[:, 0] - BELL_A, L[:, 1], L[:, 2]], 1)


IMP_E = {s: np.array([s * .040, .082, IH + .006]) for s in (1, -1)}          # it looks along +b


def imp_head(P):
    Q = il(P)
    A = S.absx(Q)
    d = ell(Q, (0, .0, IH + .012), (.108, .098, .096))
    d = smin(d, ell(Q, (0, .022, IH - .046), (.088, .072, .052)), .03)              # jowls hang towards the crown
    for s in (1, -1):
        d = smax(d, -ball(Q, IMP_E[s] + (0, .016, 0), .033), .012)
    d = smin(d, ell(Q, (0, .108, IH - .016), (.020, .024, .018)), .012)
    d = smin(d, tube(A, [(.092, -.010, IH + .004), (.150, -.030, IH - .012), (.200, -.044, IH - .040)], [.030, .028, .012]), .02)      # bat ears
    w = np.abs(Q[:, 0]) / .058
    m = np.maximum(np.maximum(np.abs(Q[:, 2] - (IH - .052) + .012 * w * w) - .011, w * .058 - .058), .02 - Q[:, 1])
    return smax(d, -m, .006)


def imp_head_colour(P):
    Q = il(P)
    A = S.absx(Q)
    c = skin_colour(P * 2, (.330, .255, .345))
    c = blend(c, (.130, .050, .135), .85 * sstep(.052, .034, S.ln(A - (IMP_E[1] + (0, .006, 0)).astype(S.F))))
    c = blend(c, (.440, .170, .230), .7 * sstep(.045, .015, S.ln(Q - S.V(0, .115, IH - .016))))
    c = blend(c, (.430, .180, .240), .6 * sstep(.12, .18, A[:, 0]))
    w = np.abs(Q[:, 0])
    return blend(c, (.060, .012, .035), sstep(.016, .010, np.abs(Q[:, 2] - (IH - .052) + .012 * (w / .058) ** 2)) * (w < .058) * (Q[:, 1] > .04) * (Q[:, 1] < .088))


def imp_eyes(P):
    Q = il(P)
    return np.minimum(ball(Q, IMP_E[1], .0275), ball(Q, IMP_E[-1], .0275))


def imp_eye_colour(P):
    Q = il(P)
    s = np.where(Q[:, 0] > 0, 1, -1)
    D = Q - np.stack([s * IMP_E[1][0], 0 * s + IMP_E[1][1], 0 * s + IMP_E[1][2]], 1).astype(S.F)
    a = np.arccos(np.clip(D[:, 1] / np.maximum(S.ln(D), 1e-6), -1, 1))
    c = blend(col(AMBER, len(P)), (1.0, .72, .20), .7 * sstep(.62, .25, a))
    c = blend(c, (.230, .050, .020), sstep(.70, 1.15, a))
    return blend(c, (.020, .006, .012), sstep(.36, .30, a))


def imp_helmet(P):
    """Padded leather cap: he is hit on the head for a living."""
    Q = il(P)
    th = np.arctan2(Q[:, 0], Q[:, 1])
    sk = ell(Q, (0, -.006, IH + .016), (.112, .102, .100))
    h = Q[:, 2] - (IH + .036) + .22 * Q[:, 1]
    d = sk - .017 + .013 * crease(th * 6, 1.5)
    d = smax(d, -h, .008)
    d = smin(d, smax(sk - .024, np.abs(h - .004) - .015, .010), .005)
    return smin(d, ball(Q, (0, -.006, IH + .136), .024), .010)


def imp_helmet_colour(P):
    Q = il(P)
    h = Q[:, 2] - (IH + .036) + .22 * Q[:, 1]
    c = col(np.array(INK) * 1.9, len(P)) * (1 + .15 * S.fbm(P, 9, 2, 3))[:, None]
    c = blend(c, np.array(ROSE) * .9, sstep(.020, .016, np.abs(h - .004)))
    return blend(c, np.array(ROSE) * .9, sstep(IH + .112, IH + .118, Q[:, 2]))


def imp_body(P):
    """Nightshirt body, legs hooked over the crown bolt, arms braced against the bronze."""
    Q = il(P)
    A = S.absx(Q)
    shirt = ell(Q, (0, 0, .440), (.076, .068, .105))
    shirt = smin(shirt, ell(Q, (0, .010, .360), (.092, .082, .060)), .04)
    th = np.arctan2(Q[:, 0], Q[:, 1])
    shirt = shirt + .012 * crease(th * 8, 1.7) * sstep(.42, .33, Q[:, 2])
    legs = tube(A, [(.034, .0, .350), (.050, .030, .275), (.036, .0, .205), (.022, -.020, .178)], [.032, .028, .024, .030], sub=4)
    arms = tube(A, [(.060, .0, .505), (.128, .012, .470), (.176, .020, .520)], [.030, .027, .025], sub=4)
    hands = smin(ball(A, (.186, .022, .532), .034), cap(A, (.186, .030, .540), (.190, .040, .580), .015), .012)
    return smin(smin(shirt, legs, .012), smin(arms, hands, .010), .014)


def imp_body_colour(P):
    Q = il(P)
    A = S.absx(Q)
    c = skin_colour(P * 2, (.330, .255, .345))
    cl = cloth(P, CLOTH, ROSE, stripes(Q[:, 2] / .062, .45), 3)
    m = (A[:, 0] < .150) & (Q[:, 2] > .315)
    m = m & ~((Q[:, 2] < .345) & (S.ln(A[:, :2] - S.V(.045, .015)[None, :2]) < .024))
    return np.where(m[:, None], cl, c)


def S2(a, b):
    return np.hypot(a, b)


# ================================================================== star parts (ART.md section 5): from a bell thief to a walking belfry.
# 2 spiked iron band round the mouth of the bell | 3 two halves of a small bell on the shoulders | 4 iron crown of burning candles | 5 giant bell, rammed onto the beam
IRON = (.135, .118, .155)
HOT = (1.0, .46, .07)


def iron_colour(P, rust=.5):
    o = col(IRON, len(P)) * (1.30 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    return blend(o, np.array(COPPER) * .85, rust * sstep(.0, .40, S.fbm(P, 7, 3, 12)))


BAND_C, BAND_N = .628, 9


def spike_loc(th, rr, c, n):
    """Everything folded onto one spike: along it, across it, towards the mouth."""
    w = ((th * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi / n
    return np.stack([rr * np.cos(w), rr * np.sin(w), c], 1).astype(S.F)


def spikes(P):
    th, rr, c, a, b = bell_polar(P)
    d = smax(np.abs(rr - bell_r(c) - .012) - .017, np.abs(c - BAND_C) - .040, .008)
    Q = spike_loc(th, rr, c, BAND_N)
    d = smin(d, cap(Q, (.330, 0, BAND_C), (.368, 0, BAND_C), .044, .040), .010)
    return smin(d, cap(Q, (.360, 0, BAND_C), (.500, 0, BAND_C + .030), .034, .006), .008)


def spikes_colour(P):
    rr = bell_polar(P)[1]
    return blend(iron_colour(P), (.640, .610, .690), .85 * sstep(.400, .470, rr))


PAD_N = np.array([.80, -.06, .60]) / np.linalg.norm([.80, -.06, .60])
PAD_V = np.array([0, 1.0, 0]) - PAD_N * PAD_N[1]
PAD_V /= np.linalg.norm(PAD_V)
PAD_U = np.cross(PAD_N, PAD_V)
PAD_O = J["shoulder.L"] + np.array([-.010, -.004, .004])


def pad_loc(P):
    D = P * np.array([1, 1, 1], dtype=S.F)
    D[:, 0] = np.abs(D[:, 0])
    D = D - PAD_O.astype(S.F)
    return np.stack([D @ PAD_V.astype(S.F), D @ PAD_U.astype(S.F), D @ PAD_N.astype(S.F)], 1)


PAD_SPIKES = ((0, 0), (.62, .3), (.62, .3 + 2.094), (.62, .3 + 4.189))


def pads(P):
    """A church bell sawn in two, one half over each shoulder, with coffin nails driven through."""
    Q = pad_loc(P)
    r = np.hypot(Q[:, 0], Q[:, 1])
    e = ell(Q, (0, 0, 0), (.218, .218, .222))
    d = smax(smax(e, -(e + .026), .006), .040 - Q[:, 2], .010)
    d = smin(d, np.hypot(r - .222, Q[:, 2] - .046) - .024, .012)                                   # rolled lip
    d = d - .008 * np.exp(-((Q[:, 2] - .125) / .010) ** 2) * (e > -.01)
    for t, a in PAD_SPIKES:
        n = S.V(np.sin(t) * np.cos(a), np.sin(t) * np.sin(a), np.cos(t))
        d = smin(d, cap(Q, n * .200, n * (.345 if t == 0 else .310), .036, .006), .010)
    return d


def pads_colour(P):
    Q = pad_loc(P)
    o = col(BRONZE, len(P)) * (1.1 + .30 * S.fbm(P, 5, 2, 3))[:, None]
    o = blend(o, PATINA, .85 * sstep(.0, .45, S.fbm(P, 7, 3, 5) + .15))
    o = blend(o, (.640, .370, .140), .75 * sstep(.030, .012, np.abs(np.hypot(Q[:, 0], Q[:, 1]) - .232)) * (Q[:, 2] < .085))
    far = S.ln(Q)
    o = blend(o, iron_colour(P, .3), sstep(.232, .240, far) * (Q[:, 2] > .085))
    return blend(o, (.640, .610, .690), .85 * sstep(.270, .310, far))


def w_pads(P):
    m = P[:, 0] > 0
    return {"clav.L": .55 * m, "uparm.L": .45 * m, "clav.R": .55 * ~m, "uparm.R": .45 * ~m}


CROWN_Z, CROWN_R = .152, (.098, .108)
CANDLES = tuple((np.sin(t) * CROWN_R[0], .022 - np.cos(t) * CROWN_R[1], h) for t, h in ((0, .100), (1.05, .062), (2.15, .118), (-2.15, .080), (-1.05, .125)))


def flame(Q):
    d = np.full(len(Q), 1., dtype=S.F)
    for x, y, h in CANDLES:
        z = CROWN_Z + h
        d = np.minimum(d, cap(Q, (x, y, z + .022), (x + .004, y + .008, z + .068), .0190, .0030))
    return d


def crown(P):
    """An iron chandelier ring pressed onto the tonsure; the wax has run down for years."""
    Q = hs(P)
    u = np.hypot(Q[:, 0] / CROWN_R[0], (Q[:, 1] - .022) / CROWN_R[1])
    ring_ = smax(np.abs((u - 1) * .103) - .0095, np.abs(Q[:, 2] - CROWN_Z + .012) - .017, .005)
    d = ring_
    for i, (x, y, h) in enumerate(CANDLES):
        d = smin(d, ell(Q, (x, y, CROWN_Z + .006), (.034, .034, .011)), .005)                       # drip pan
        wax = cap(Q, (x, y, CROWN_Z), (x, y, CROWN_Z + h), .0240, .0205)
        for k in range(3):
            a = k * 2.1 + i
            wax = smin(wax, cap(Q, (x + .019 * np.cos(a), y + .019 * np.sin(a), CROWN_Z + h - .004), (x + .023 * np.cos(a), y + .023 * np.sin(a), CROWN_Z + h - .030 - .018 * k), .0070, .0085), .005)
        d = smin(d, wax, .004)
    return smin(d, flame(Q), .003) * S.F(HS)


def crown_colour(P):
    Q = hs(P)
    wax = np.zeros(len(P), dtype=S.F)
    for x, y, h in CANDLES:
        wax = np.maximum(wax, sstep(.035, .031, np.hypot(Q[:, 0] - x, Q[:, 1] - y)) * sstep(CROWN_Z + .016, CROWN_Z + .022, Q[:, 2]))
    o = blend(iron_colour(P, .4), (.690, .560, .370), wax)
    f = flame(Q)
    o = blend(o, (.900, .420, .120), .6 * wax * sstep(.030, .0, f))
    return blend(o, (1.0, .66, .16), sstep(.0035, .0005, f))


def crown_glow(P):
    f = flame(hs(P))
    return np.array((1.0, .52, .09), dtype=S.F)[None] * (sstep(.0035, .0005, f) + .10 * sstep(.030, .004, f))[:, None]


# five stars: the same bell a third larger, set so low on the beam that the wood goes through its crown; its lip hangs a little deeper
BIG_K, BIG_A, BIG_C = 1.36, .770, .190


def big(P):
    """The place on the ordinary bell that belongs to a place on the giant one."""
    L = bl(P)
    return bw(np.stack([BELL_A + (L[:, 0] - BIG_A) / BIG_K, L[:, 1] / BIG_K, (L[:, 2] + BIG_C) / BIG_K], 1)).astype(S.F)


BIG_N = 12


def bell5(P):
    Q = big(P)
    th, rr, c, a, b = bell_polar(Q)
    d = bell(Q)
    W = spike_loc(th, rr, c, BIG_N)
    d = smin(d, smax(np.abs(rr - bell_r(c) - .008) - .015, np.abs(c - BAND_C) - .032, .008), .004)
    return smin(d, cap(W, (.335, 0, BAND_C), (.462, 0, BAND_C + .024), .036, .005), .008) * S.F(BIG_K)


def big_cracks(Q):
    th, rr, c, a, b = bell_polar(Q)
    m = crack(Q)
    for t0, k, z in ((.55, 31, .30), (1.95, 27, .38), (-2.35, 36, .33)):
        path = t0 + .12 * np.sin(c * k) + .05 * np.sin(c * 71 + t0)
        m = np.maximum(m, np.exp(-(((th - path) * bell_r(c)) / (.0055 + .007 * sstep(.40, .60, c))) ** 2) * sstep(z, z + .05, c) * sstep(.595, .575, c) * (rr > bell_r(c) - .02))
    return m


def bell5_bump(P):
    Q = big(P)
    return BIG_K * (.0075 * frieze(Q) - .010 * big_cracks(Q) + .0016 * S.fbm(Q, 16, 2, 8))


def bell5_colour(P):
    Q = big(P)
    th, rr, c, a, b = bell_polar(Q)
    o = bell_colour(Q)
    ir = sstep(.036, .030, np.abs(c - BAND_C)) * (rr > bell_r(c) + .012)
    ir = np.maximum(ir, sstep(.392, .402, rr))
    o = blend(o, iron_colour(P, .4), ir)
    o = blend(o, (.640, .610, .690), .85 * sstep(.405, .445, rr))
    return blend(o, HOT, np.maximum(.95 * big_cracks(Q), .8 * frieze(Q)))


def bell5_glow(P):
    Q = big(P)
    return np.array(HOT, dtype=S.F)[None] * np.clip(big_cracks(Q) + .55 * frieze(Q), 0, 1)[:, None]


def iron_metal(f, k=.75):
    def m(P):
        g = f(P)
        return np.clip(k - 3.0 * np.abs(g[:, 0] - g[:, 2]), .10, .8)
    return m


# ------------------------------------------------------------------ stitches
HEAD_SEAM = seams("ghead", head_skin, [[O + np.array(q) * HS for q in ((.020, -.112, .100), (.046, -.112, .072), (.078, -.090, .062))],
                                       [O + np.array(q) * HS for q in ((-.090, -.075, -.050), (-.074, -.095, -.088), (-.052, -.110, -.140))]], pitch=.034, thread=.010, length=.040)
ARM_SEAM = seams("garm", arm_skin(1), [[J["elbow.L"] + (J["shoulder.L"] - J["elbow.L"]) * t + np.array(o) for t, o in ((.62, (.13, -.04, .06)), (.40, (.13, -.05, .05)), (.18, (.14, -.03, .04)))]], pitch=.036, thread=.011, length=.044)
SMOCK_SEAM = seams("smock", smock, [
    [(-.196, -.40, .925), (-.062, -.40, .925), (-.060, -.40, 1.036), (-.200, -.40, 1.036), (-.196, -.40, .930)],
    [(.045, .46, 1.290), (.205, .44, 1.305), (.200, .44, 1.430), (.050, .47, 1.425), (.045, .46, 1.295)],
    [(-.10, .44, 1.520), (-.17, .42, 1.420), (-.20, .40, 1.300), (-.19, .36, 1.180)]], pitch=.036, thread=.011, length=.042)


def GRADIENT(P):
    return mix(.82, 1.12, sstep(.05, 1.60, P[:, 2]))


# ------------------------------------------------------------------ weights
def w_head(P):
    Q = hs(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    wd = .004 + .046 * sstep(.72, 1.45, np.abs(x) / H.p["mouth_w"])
    jaw = sstep(-1, 1, (H.lipline(x) - z) / wd) * sstep(.045, -.045, y)
    nk = sstep(.055, .125, y - .35 * np.minimum(z, 0) * 0 + .45 * np.maximum(-z - .10, 0) - .5 * np.maximum(z, 0))
    nk = np.maximum(nk, 0)
    jaw = jaw * (1 - nk)
    return {"jaw": jaw, "neck": nk * .65, "chest": nk * .35, "head": (1 - jaw) * (1 - nk)}


def w_arm(s):
    n = "L" if s > 0 else "R"
    hw = hand_weights(B, s)
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]

    def f(P):
        out = hw(P)
        Q = B.side(P, s)
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.075, .075, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        out["uparm." + n] = out["foarm." + n] * (1 - el)
        out["foarm." + n] = out["foarm." + n] * el
        return out
    return f


def w_smock(P):
    z = P[:, 2]
    out = chain(z + .25 * np.maximum(P[:, 1], 0), [("hips", -9), ("spine", .800), ("chest", 1.010)], [.10, .10, .11])
    be = .75 * sstep(.06, -.10, ell(P, (0, -.150, .900), (.290, .230, .220)))
    out = {k: v * (1 - be) for k, v in out.items()}
    out["belly"] = be
    cw = .45 * sstep(1.24, 1.40, z) * sstep(.10, -.10, P[:, 1]) * sstep(.30, .18, np.abs(P[:, 0]))
    out = {k: v * (1 - cw) for k, v in out.items()}
    out["neck"] = cw
    low = .88 * sstep(.690, .500, z)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .03))
    q = {"hem.F": np.maximum(np.cos(th), 0) ** 2, "hem.B": np.maximum(-np.cos(th), 0) ** 2, "hem.L": np.maximum(np.sin(th), 0) ** 2, "hem.R": np.maximum(-np.sin(th), 0) ** 2}
    out = {k: v * (1 - low) for k, v in out.items()}
    out.update({k: v * low for k, v in q.items()})
    for s, n in ((1, "L"), (-1, "R")):
        Q = B.side(P, s)
        a, b = J["shoulder.L"], J["elbow.L"]
        d1 = (b - a) / np.linalg.norm(b - a)
        m = sstep(-.10, .06, torso_vol(Q) - cap(Q, a, b, .165)) * sstep(.20, .34, Q[:, 0] + .25 * (Q[:, 2] - 1.3))
        sh = sstep(-.09, .11, (Q - a.astype(S.F)) @ d1.astype(S.F))
        out = blendw(out, {"clav." + n: 1 - sh, "uparm." + n: sh}, m)
    return out


def w_belt(P):
    m = sstep(.700, .660, P[:, 2]) * (P[:, 1] < -.28)
    return {"hips": (1 - m) * .75, "spine": (1 - m) * .25, "hem.F": m}


def w_trousers(P):
    out = {}
    for s, n in ((1, "L"), (-1, "R")):
        side = (P[:, 0] > 0) if s > 0 else (P[:, 0] <= 0)
        for k, v in chain(-P[:, 2], [("hips", -9), ("thigh." + n, -.600), ("shin." + n, -.392)], [.06, .06, .085]).items():
            out[k] = out.get(k, 0) + v * side
    return out


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        sh = sstep(.13, .21, Q[:, 2]) * sstep(-.13, -.05, Q[:, 1])
        t = (sstep(-.115, -.190, Q[:, 1]) if s < 0 else 0 * Q[:, 1]) * (1 - sh)
        return {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - t), "toe." + n: t}
    return f


def w_rope(P):
    u = np.clip((bl(P)[:, 2] - ROPE_C[0] - .006) / (ROPE_C[1] - ROPE_C[0] - .012), 0, 1)
    return {"weapon": 1 - u, "bell": u}


def w_imp_body(P):
    Q = il(P)
    out = chain(Q[:, 2], [("imp", -9), ("imp.body", .330)], .05)
    for s, n in ((1, "L"), (-1, "R")):
        m = sstep(.055, .095, Q[:, 0] * s) * (Q[:, 2] > .40)
        out = {k: v * (1 - m) for k, v in out.items()}
        out["imp.arm." + n] = m
    return out


def rig():
    from zkit.anim import Rig
    from artkit.glb import qfrommat
    g = RG.gl
    L = RG.humanoid(B, H, HS)
    w = lambda a, b, c: tuple(bw(np.array([[a, b, c]]))[0])
    L += [("belly", "spine", (0, -.03, .88)),
          ("hem.F", "hips", (0, -.28, .680)), ("hem.B", "hips", (0, .30, .680)), ("hem.L", "hips", (.29, .03, .680)), ("hem.R", "hips", (-.29, .03, .680)),
          ("weapon", "hand.R", tuple(GRIP)), ("bell", "weapon", w(BELL_A, 0, .08)),
          ("imp", "bell", w(BELL_A, 0, .185)), ("imp.body", "imp", w(BELL_A, 0, .330)), ("imp.head", "imp.body", w(BELL_A, 0, .560)),
          ("imp.arm.L", "imp.body", w(BELL_A + .062, 0, .505)), ("imp.arm.R", "imp.body", w(BELL_A - .062, 0, .505))]
    sp = [dict(bones=["imp", "imp.body", "imp.head"], tips=[g(w(BELL_A, 0, .330)), g(w(BELL_A, 0, .560)), g(w(BELL_A, 0, IH + .10))], k=.10, damp=.86, g=(0, -.020, 0), limit=20)]
    for k, q in (("hem.F", (0, -.33, .46)), ("hem.B", (0, .34, .46)), ("hem.L", (.34, .03, .46)), ("hem.R", (-.34, .03, .46))):
        sp.append(dict(bones=[k], tips=[g(q)], k=.26, damp=.76, limit=28))
    # the left fist closes on the beam behind the right one, palm against palm
    m = np.array([1, 1, -1.0])
    to = lambda M: np.stack([g(M[:, i]) for i in range(3)], 1)
    left, right = to(B.hand_R), to(_M)
    # thumb side the same way along the beam, palm normal reversed
    goal = np.stack([right[:, 0], -right[:, 1], right[:, 2]], 1)
    rot = qfrommat(goal @ np.linalg.inv(left))
    lp = g(GRIP) - goal @ np.array([0, .026, .072]) * HK
    return Rig(L, B, sp, second=dict(pos=lp, rot=rot, axis=g(BU)))


def attach():
    g = RG.gl
    w = lambda a, b, c: tuple(g(bw(np.array([[a, b, c]]))[0]))
    return {"muzzle": ("bell", w(BELL_A, 0, .74)), "hand": ("weapon", tuple(g(GRIP))), "head": ("head", tuple(g(O + np.array((0, .02, .24)) * HS))),
            "center": ("chest", tuple(g((0, -.05, 1.05)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import classic_gargantuar_anim as A
    return A.clips(R)


def ch_smock(P, N):
    lab = np.where(N[:, 1] > .15, 1, 0)
    lab = np.where((np.abs(N[:, 0]) > .80) & (P[:, 2] < 1.15), 2 + (N[:, 0] > 0), lab)
    for i, s in enumerate((1, -1)):
        Q = B.side(P, s)
        a, b = J["shoulder.L"], J["elbow.L"]
        arm = (cap(Q, a, b, .165) < torso_vol(P) - .03) & (Q[:, 0] > .36)
        lab = np.where(arm, 4 + 2 * i + (N[:, 1] > 0), lab)
    inner = (torso_vol(P) < -.004) & (P[:, 2] < .64)
    return np.where(inner, 8, lab)


def ch_bell(P, N):
    th, rr, c, a, b = bell_polar(P)
    rad = (np.sin(th)[:, None] * BU + np.cos(th)[:, None] * BN)
    out = np.einsum("ij,ij->i", N, rad) > -.12
    q = (np.floor((th + np.pi) / (2 * np.pi) * 3) % 3).astype(int)
    lab = np.where(out, q, 3 + (q > 0))
    return np.where(c < .115, 5, lab)


def ch_beam(P, N):
    return (N @ BN > 0).astype(int)


def ch_arm(s):
    return ch_hand(B, s)


def parts():
    out = []
    add = lambda *a, **k: out.append(Part(*a, **k))
    lo, hi = hbox((0, .02, -.01), (.21, .25, .22))
    add("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2200, w_head, .58, chart=ch_head(O, HS, H), uvs={1: .5, 3: .6, 4: .45, 5: .45}, density=1.5, step=.0055, **sewn_kw(HEAD_SEAM))
    lo, hi = hbox((0, .02, .07), (.18, .19, .13))
    add("hair", hair, hair_colour, lo, hi, 750, rigid("head"), .85, step=.0050, density=.9)
    lo, hi = hbox((0, 0, 0), (.21, .06, .06))
    add("corks", corks, flat((.420, .250, .135), .35, 45), lo, hi, 120, rigid("head"), .85, step=.004, density=1.0)
    for s, n in ((1, "L"), (-1, "R")):
        w = J["wrist." + n]
        lo, hi = box(w + (-s * .10, .02, .10), (.44, .36, .60))
        kw = sewn_kw(ARM_SEAM) if s > 0 else {}
        c = arm_colour(s)
        add("arm." + n, arm_skin(s), sewn(c, ARM_SEAM) if s > 0 else c, lo, hi, 1350, w_arm(s), .60, chart=ch_arm(s), step=.0070, **kw)
        lo, hi = hbox(H.eye[s], .043)
        ec = amber(O + H.eye[s] * HS, s, look=(-.05, -1, -.16), pupil=.24)
        add("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), ec, lo, hi, 140, rigid("eye." + n), .22, mat="eyes", glow=lambda P, ec=ec: ec(P) ** 1.15, density=2.2, uvs={1: .15}, cavity=0)
        lo, hi = hbox(H.eye[s], .053)
        add("lid." + n, in_head(lambda Q, s=s: H.lid(Q, s, True)), flat((.185, .100, .225)), lo, hi, 170, rigid("lid." + n), .58, step=.004, density=.8, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3})
        lo, hi = hbox((s * .05, -.10, .08), (.075, .08, .05))
        add("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.019, length=.048)), hair_colour, lo, hi, 110, rigid("brow." + n), .9, step=.004, density=.9)
    teeth = [(-.028, -1, .021, .018, 5), (.034, 1, .017, .014, -5)]
    lo, hi = hbox((0, -.09, -.11), (.09, .09, .06))
    add("tooth.L", in_head(lambda Q: H.teeth(Q, teeth[:1])), flat(BONE, .25), lo, hi, 40, rigid("jaw"), .4, step=.0035)
    add("tooth.U", in_head(lambda Q: H.teeth(Q, teeth[1:])), flat(BONE, .25), lo, hi, 40, rigid("head"), .4, step=.0035)
    add("smock", smock, sewn(smock_colour, SMOCK_SEAM), (-.62, -.44, .38), (.62, .52, 1.72), 2200, w_smock, .93, chart=ch_smock, uvs={8: .3}, step=.0090, density=.8, **sewn_kw(SMOCK_SEAM))
    add("belt", belt, belt_colour, (-.42, -.44, .46), (.42, .40, .88), 600, w_belt, .9, step=.0060, density=.6)
    add("trousers", trousers, trousers_colour, (-.44, -.24, .17), (.44, .28, .66), 650, w_trousers, .93, step=.0065, density=.6)
    lo, hi = box(J["ankle.R"] + (0, -.09, .08), (.20, .32, .28))
    add("foot.R", foot_r, foot_r_colour, lo, hi, 650, w_foot(-1), .62, chart=ch_sole, uvs={1: .4}, step=.0060, density=.8)
    lo, hi = box(J["ankle.L"] + (0, -.09, .08), (.20, .32, .28))
    add("clog", clog, clog_colour, lo, hi, 550, w_foot(1), .72, chart=ch_sole, uvs={1: .4}, step=.0060, density=.8)
    lo, hi = lbox((-.25, -.09, -.09), (1.10, .09, .09))
    add("beam", beam, beam_colour, lo, hi, 550, rigid("weapon"), .75, beam_metal, node="weapon", mat="metal", chart=ch_beam, step=.0060)
    lo, hi = lbox((BELL_A - .42, -.42, -.13), (BELL_A + .42, .42, .76))
    add("bell", bell, bell_colour, lo, hi, 2000, rigid("bell"), bell_rough, bell_metal, node="star1to4", mat="metal", bump=bell_bump, chart=ch_bell, uvs={3: .35, 4: .35}, step=.0085)
    # ---- stars
    lo, hi = lbox((BELL_A - .53, -.53, BAND_C - .07), (BELL_A + .53, .53, BAND_C + .08))
    add("spikes", spikes, spikes_colour, lo, hi, 640, rigid("bell"), .42, iron_metal(spikes_colour), node="star2to4", mat="metal", step=.0060, density=.6)
    add("pads", pads, pads_colour, (-.80, -.32, 1.05), (.80, .42, 1.68), 720, w_pads, .45, iron_metal(pads_colour, .6), node="star3", mat="metal", step=.0060, density=.7, chart=lambda P, N: (P[:, 0] > 0).astype(int) * 2 + (np.einsum("ij,ij->i", pad_loc(P), pad_loc(P + N * .01) - pad_loc(P)) > 0))
    lo, hi = hbox((0, .022, .235), (.150, .160, .115))
    add("crown", crown, crown_colour, lo, hi, 800, rigid("head"), .60, lambda P: .6 * (hs(P)[:, 2] < CROWN_Z + .012), glow=crown_glow, node="star4", mat="metal", step=.0060, density=.8, cavity=.4)
    lo, hi = lbox((BIG_A - .66, -.66, -.36), (BIG_A + .66, .66, .83))
    add("bell5", bell5, bell5_colour, lo, hi, 2500, rigid("bell"), lambda P: bell_rough(big(P)), lambda P: bell_metal(big(P)), node="star5", mat="metal", bump=bell5_bump, glow=bell5_glow, chart=lambda P, N: ch_bell(big(P), N), uvs={3: .35, 4: .35}, step=.0110, density=.8)
    lo, hi = lbox((BELL_A - .05, -.05, 0), (BELL_A + .05, .05, .15))
    add("rope", rope, rope_colour, lo, hi, 110, w_rope, .9, node="weapon", mat="metal", step=.0100, density=2.5)
    lo, hi = lbox((BELL_A - .23, -.16, IH - .13), (BELL_A + .23, .16, IH + .13))
    add("imp_head", imp_head, imp_head_colour, lo, hi, 650, rigid("imp.head"), .58, node="imp", step=.0040, density=1.1)
    lo, hi = lbox((BELL_A - .08, .04, IH - .04), (BELL_A + .08, .12, IH + .05))
    add("imp_eyes", imp_eyes, imp_eye_colour, lo, hi, 120, rigid("imp.head"), .22, mat="eyes", node="imp", glow=lambda P: imp_eye_colour(P) ** 1.15, step=.0030, density=2.0, cavity=0)
    lo, hi = lbox((BELL_A - .15, -.15, IH), (BELL_A + .15, .14, IH + .18))
    add("imp_helmet", imp_helmet, imp_helmet_colour, lo, hi, 380, rigid("imp.head"), .7, node="imp", step=.0045)
    lo, hi = lbox((BELL_A - .24, -.11, .13), (BELL_A + .24, .12, .60))
    add("imp_body", imp_body, imp_body_colour, lo, hi, 650, w_imp_body, .9, node="imp", step=.0045)
    return out
