"""classic-newspaper: the reader. A stooped old man in a quilted dressing gown behind a broadsheet wider than himself.
Two looks: `paper` is the open newspaper; `rage` and `rage5` are what he makes of it once it is torn. The game shows one of them."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "classic-newspaper"
SCALE = .945             # five stars stay within 1.3 cells
MIRROR = True            # written right-handed; the rolled paper goes to the camera side
AO_ALONE = ("paper", "roll", "blade5", "hat2", "stack3", "fans4", "reel5", "frame5", "web5")
B = Body(
    hips=(0, .022, .430), spine=(0, .022, .505), chest=(0, .034, .610), neck=(0, .000, .722), head=(0, -.040, .785),
    head_o=(0, -.098, .945), clav=(.045, .020, .700), shoulder=(.126, .024, .680), elbow=(.244, .060, .535), wrist=(.352, .000, .395),
    hip=(.068, .022, .385), knee=(.084, -.010, .215), ankle=(.094, .030, .080), toe=(.106, -.085, .026),
    arm_r=(.040, .035, .038, .036), leg_r=(.056, .046, .044, .038), hand_s=1.95, foot_s=1.32, finger_fan=.22)
J, O = B.J, B.head_o
HK = B.p["hand_s"]
HS = 1.24
# long face, a nose like a pear, ears that never stopped growing
H = Head(cranium=(.108, .122, .116), cranium_c=(0, .024, .070), face=(.108, .108, .112), jowl=(.062, .080, .070), jowl_c=(.064, -.028, -.100),
         chin=(.078, .066, .048), chin_c=(0, -.076, -.142), eye_c=(.052, -.102, .020), eye_r=.0385, socket=.048, brow_z=.068, brow_out=.020,
         nose=[(0, -.120, .034), (0, -.154, .006), (0, -.190, -.024)], nose_r=[.016, .026, .041], nostril=.010,
         mouth_z=-.106, mouth_w=.066, mouth_h=.015, mouth_sag=.016, mouth_y=-.100, mouth_deep=.095, mouth_skew=.005, lip=.0085,
         ear=(.018, .050, .070), ear_c=(.126, .030, .002), ear_yaw=40, ear_tilt=-14, ear_notch=True, neck_r=.048, neck_to=(0, .070, -.175))
SKIN_N = (.420, .355, .500)
NEWS, PRINT = (.640, .585, .470), (.075, .070, .095)
GOWN, GOWN2 = (.105, .165, .330), (.200, .290, .480)
HAIR = (.600, .580, .640)
BRASS, EMBER = (.640, .345, .095), (1.0, .30, .035)


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


def tri(x):
    """Zigzag between -1 and 1, period 1."""
    return np.abs((x % 1.0) - .5) * 4 - 1


def head_skin(P):
    return H.skin(hs(P)) * S.F(HS)


def head_colour(P):
    Q = hs(P)
    A = S.absx(Q)
    c = skin_colour(P, SKIN_N)
    e = H.p["eye_c"]
    c = blend(c, (.130, .050, .135), .82 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .006), (.048, .05, .042))))
    tip = np.array(H.p["nose"][-1])
    c = blend(c, (.470, .150, .205), .80 * sstep(.062, .014, S.ln(Q - tip.astype(S.F))))
    c = blend(c, (.440, .185, .250), .60 * sstep(.030, -.030, ell(A, (.130, .03, .0), (.030, .05, .070))))
    c = blend(c, (.440, .180, .240), .45 * sstep(.045, .0, ell(A, (.082, -.07, -.040), (.03, .04, .03))))
    # liver spots on the bald crown
    c = blend(c, (.250, .165, .260), .55 * sstep(.30, .48, S.fbm(Q, 17, 2, 31)) * sstep(.10, .15, Q[:, 2]))
    c = blend(c, (.190, .070, .140), .8 * sstep(.013, .004, np.abs(H.mouth_d(Q))) * (Q[:, 1] < -.06))
    return blend(c, (.060, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))


def arm_skin(s):
    def f(P):
        Q = B.side(P, s)
        a, w = J["elbow.L"], J["wrist.L"]
        return smax(smin(B.arm(Q), B.hand(Q), .016), -S.half(Q, a + (w - a) * .25, w - a), .004)
    return f


def hair(P):
    """Wild white tufts over the ears."""
    A = S.absx(hs(P))
    d = tube(A, [(.098, .010, .066), (.142, .030, .100), (.186, .052, .106)], [.026, .036, .013])
    d = smin(d, tube(A, [(.100, .050, .052), (.146, .082, .066), (.194, .108, .058)], [.030, .038, .012]), .012)
    d = smin(d, tube(A, [(.086, .092, .024), (.116, .130, .012), (.146, .160, -.016)], [.032, .038, .012]), .012)
    d = smin(d, tube(A, [(.040, .128, .010), (.044, .160, -.012), (.050, .178, -.050)], [.034, .036, .014]), .014)
    return (d + .0045 * np.sin(A[:, 2] * 190 + A[:, 1] * 120)) * S.F(HS)


def moustache(P):
    A = S.absx(hs(P))
    d = tube(A, [(.004, -.152, -.062), (.050, -.152, -.078), (.098, -.128, -.112), (.150, -.106, -.104), (.176, -.100, -.066)], [.024, .035, .031, .021, .009])
    return (d + .0035 * np.sin(A[:, 0] * 130 + A[:, 2] * 240)) * S.F(HS)


def hair_colour(P):
    return blend(col(HAIR, len(P)) * (1 + .14 * S.fbm(P, 30, 2, 5))[:, None], (.330, .300, .400), .5 * sstep(.1, .6, S.fbm(P, 12, 2, 8)))


# ------------------------------------------------------------------ dressing gown
def gown_vol(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = ell(P, (0, .036, .625), (.132, .102, .100))
    d = smin(d, ell(P, (0, .086, .655), (.104, .078, .078)), .05)                       # the stoop
    d = smin(d, ell(P, (0, -.012, .505), (.150, .136, .100)), .055)
    r = .146 + .062 * sstep(.46, .17, z)
    d = smin(d, smax(np.hypot(x, (y - .012) * 1.10) - r, np.abs(z - .305) - .135, .030), .050)
    return smin(d, tube(P, [(-.112, .024, .680), (0, .044, .706), (.112, .024, .680)], [.052, .066, .052]), .035)


def sleeve(Q, s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
    end = b + (w - b) * .84
    d = tube(Q, [a - (.05, 0, -.004), a, (a + b) / 2 + (.004, 0, -.006), b + (.004, .012, -.010), (b + end) / 2 + (0, .006, -.016), end], [.060, .067, .064, .068, .076, .088], sub=5)
    ang, t = tube_frame(Q, a, w)
    u = t / float(np.linalg.norm(w - a))
    amp = .0120 * np.exp(-((u - .47) / .17) ** 2)
    d = d + amp * crease(t * 118 + 1.5 * np.sin(ang + s) + 2.6 * S.noise(Q, 9, 5 + s)) - amp * .30
    ax = (end - b) / np.linalg.norm(end - b)
    d = smax(d, S.half(Q, end, ax), .005)
    d = smax(d, -cap(Q, end - ax * .060, end + ax * .04, .050, .076), .005)
    h = S.half(Q, end - ax * .018, ax)
    return d - .0060 * np.exp(-(h / .017) ** 2)                                           # turned-up cuff


def opening(P):
    z = P[:, 2]
    return .012 + .050 * sstep(.36, .62, z) - .040 * sstep(.36, .17, z)


def gown(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = gown_vol(P)
    th = np.arctan2(x, -(y - .01))
    low, front = sstep(.44, .24, z), sstep(-.02, -.09, y)
    d = d + low * .0150 * crease(th * 8 + 1.6 * S.noise(P, (7, 7, 3), 2) + .6, 1.9) - low * .005
    d = d + .0100 * crease((z - .475) * 95 + 1.6 * S.noise(P, 8, 7), 2.0) * np.exp(-((z - .475) / .055) ** 2)
    for s in (1, -1):
        Q = B.side(P, s)
        d = smin(d, S.culled(Q, (.04, -.12, .28), (.46, .16, .78), .05, lambda K, s=s: sleeve(K, s)), .024)
    px = opening(P)
    d = d - .0070 * sstep(-.004, .004, x - px) * front
    d = smax(d, front * sstep(.36, .17, z) * .062 - np.abs(x - px), .008)                # falls open over the shins
    hem = .178 + .010 * np.sin(th * 3 + 1)
    d = smax(d, hem - z, .006)
    d = d - .0060 * np.exp(-((z - hem - .016) / .011) ** 2)
    r = .146 + .062 * sstep(.46, .17, z)
    d = smax(d, -smax(np.hypot(x, (y - .012) * 1.10) - r + .026, z - .345, .03), .006)
    d = smax(d, -ell(P, (0, -.030, .748), (.074, .088, .058)), .010)
    for s in (1, -1):                                                                     # shawl collar
        leaf = tube(P, [(s * .012 + .030, -.150, .520), (s * .066 + .014, -.128, .612), (s * .108, -.052, .690), (s * .092, .052, .738), (0, .106, .752)], [.016, .031, .034, .034, .034])
        d = smin(d, leaf + .002 * S.noise(P, 26, 3), .007)
    pk = rbox(P, (-.098, -.118, .400), (.044, .030, .044), .010, S.rot(6, -4, -34))
    return smin(d, smax(pk, gown_vol(P) - .016, .004), .004)


def collar_d(P):
    return np.minimum(*[tube(P, [(s * .012 + .030, -.150, .520), (s * .066 + .014, -.128, .612), (s * .108, -.052, .690), (s * .092, .052, .738), (0, .106, .752)], [.016, .031, .034, .034, .034]) for s in (1, -1)])


def quilt(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    u, v = np.arctan2(x, -(y - .01)) * 13 / (2 * np.pi), z / .078
    body = gown_vol(P)
    for s in (1, -1):
        Q = B.side(P, s)
        ang, t = tube_frame(Q, J["shoulder.L"], J["wrist.L"])
        arm = np.minimum(cap(Q, J["shoulder.L"], J["elbow.L"], .060), cap(Q, J["elbow.L"], J["wrist.L"], .066)) < body
        u, v = np.where(arm, ang * 6 / (2 * np.pi), u), np.where(arm, t / .078, v)
    a, b = np.abs((u + v) % 1 - .5), np.abs((u - v) % 1 - .5)
    return np.maximum(sstep(.40, .47, a), sstep(.40, .47, b))


def cuff_mask(P):
    m = np.zeros(len(P), dtype=S.F)
    b, w = J["elbow.L"], J["wrist.L"]
    end = b + (w - b) * .84
    ax = (end - b) / np.linalg.norm(end - b)
    for s in (1, -1):
        Q = B.side(P, s)
        m = np.maximum(m, sstep(-.042, -.034, S.half(Q, end, ax)) * (cap(Q, b, w, .11) < 0))
    return m


def gown_colour(P):
    z = P[:, 2]
    c = cloth(P, GOWN, GOWN2, .75 * quilt(P), 3, .10)
    trim = np.maximum(sstep(.008, .002, collar_d(P)), cuff_mask(P))
    trim = np.maximum(trim, sstep(.214, .206, z))
    c = blend(c, np.array(ROSE) * (1.05), .95 * trim)
    return blend(c, (.060, .040, .070), .6 * sstep(-.012, -.022, gown_vol(P)) * (z < .36))


def gown_bump(P):
    return -.0030 * quilt(P) * (1 - cuff_mask(P)) * sstep(.0, .010, collar_d(P))


BELT = [(.164 * np.cos(a), .004 + .150 * np.sin(a), .478 + .010 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 15)]


def belt(P):
    d = tube(P, BELT, [.0200] * 15, sub=3)
    d = smin(d, ell(P, (.040, -.160, .474), (.034, .028, .028)), .008)
    for x, z in ((.022, .300), (.074, .330)):
        d = smin(d, tube(P, [(.040, -.168, .470), (x, -.196, .400), (x + .004, -.204, z)], [.015, .014, .014]), .006)
        d = smin(d, ell(P, (x + .004, -.204, z - .022), (.024, .024, .036)), .006)
    return d + .0030 * np.sin(np.arctan2(P[:, 0], P[:, 1]) * 30 + P[:, 2] * 150)


# ------------------------------------------------------------------ long johns, a slipper and a sock
def legs(P):
    d = ell(P, (0, .020, .385), (.118, .100, .070))
    for s in (1, -1):
        Q = B.side(P, s)
        h, k, a = J["hip.L"], J["knee.L"], J["ankle.L"]
        g = tube(Q, [h, (h + k) / 2, k, (k + a) / 2 + (.002, 0, 0), a + (0, 0, .020)], [.072, .066, .062, .060, .060], sub=5)
        g = g + .0090 * crease(P[:, 2] * 120 + 2.0 * S.noise(Q, 8, 12 + s)) * sstep(.26, .12, P[:, 2]) - .003
        d = smin(d, smax(g, .076 - P[:, 2], .006), .020)
    return smax(d, P[:, 2] - .420, .01)


AX, AY = J["ankle.L"][0], J["ankle.L"][1]


def slipper(P):
    d = ell(P, (AX + .002, AY - .040, .040), (.066, .112, .046))
    d = smin(d, ell(P, (AX + .006, AY - .100, .052), (.066, .062, .052)), .022)
    d = smin(d, tube(P, [(AX + .006, AY - .130, .058), (AX + .006, AY - .176, .084), (AX + .004, AY - .172, .126)], [.040, .026, .015]), .016)      # curled toe
    d = smax(d, -cap(P, (AX, AY, .066), (AX, AY + .002, .15), .052, .060), .010)
    d = smin(d, smax(np.abs(P[:, 2] - .012) - .012, d - .008, .006), .004)
    return smax(d, .001 - P[:, 2], .006)


def slipper_colour(P):
    u, v = P[:, 0] / .040, (P[:, 1] + P[:, 2]) / .040
    m = np.maximum(sstep(.30, .24, np.abs(u % 1 - .5)), sstep(.30, .24, np.abs(v % 1 - .5)))
    c = blend(cloth(P, np.array(ROSE) * 1.05, PLUM, .75 * m, 4), (.250, .190, .130), sstep(.027, .023, P[:, 2]))
    return blend(c, CLOTH, sstep(.030, .022, S.ln(P - S.V(AX + .004, AY - .172, .126))))


def sock(P):
    Q = S.mirror(P)
    d = smin(B.foot(Q, toes=False) - .008, tube(Q, [(AX, AY, .070), (AX, AY, .150)], [.056, .064]), .02)
    d = d + .0050 * crease(P[:, 2] * 170 + 1.8 * S.noise(P, 12, 5)) * sstep(.075, .095, P[:, 2])
    t = J["toe.L"]
    d = smin(d, tube(Q, [(t[0] - .026, t[1] - .010, .036), (t[0] + .034, t[1] + .004, .032)], [.036, .032]), .02)
    return smax(smax(d, P[:, 2] - .152, .012), .001 - P[:, 2], .006)


def sock_colour(P):
    c = cloth(P, CLOTH, np.array(GOWN) * 1.1, stripes((P[:, 2] * .55 - P[:, 1] * .75) / .060, .5), 4)
    return blend(c, (.110, .080, .070), .6 * sstep(.045, .01, P[:, 2]))


# ================================================================== newsprint: big shapes only, a line of type is a bar
def newsprint(u, v, seed=0):
    """Ink on a page about .33 wide and .54 high; u and v in metres from its middle."""
    i = np.floor(u / .042).astype(np.int64)
    gap = np.abs((u / .042) % 1 - .5) < .43
    h = S._hash(i, np.zeros_like(i), np.zeros_like(i) + seed, 5)
    head = sstep(.030, .026, np.abs(v - .205)) * gap * (np.abs(((v - .205) / .052 + h) % 1 - .5) > .11) * (np.abs(u) < .148)
    sub = sstep(.012, .009, np.abs(v - .148)) * (np.abs(u + .02) < .110)
    # a picture: a flower crossed out
    pu, pv = u + .072 * (1 if seed % 2 == 0 else -1), v - .040
    fr = np.maximum(np.abs(pu), np.abs(pv)) 
    r, a = np.hypot(pu, pv), np.arctan2(pu, pv)
    flower = np.maximum(sstep(.050, .046, r + .010 * np.cos(a * 8)) * sstep(.021, .025, r), sstep(.012, .008, np.minimum(np.abs(pu - pv), np.abs(pu + pv))) * (r < .072))
    pic = np.maximum(sstep(.005, .003, np.abs(fr - .074)), flower)
    lines = sstep(.30, .24, np.abs((v / .026) % 1 - .5)) * (np.abs((u + .148) % .102 - .048) < .040) * (np.abs(u) < .150)
    row = np.floor(v / .026).astype(np.int64)
    lines = lines * (((u + .148) % .102) < .050 + .036 * (S._hash(row, i * 0, np.floor((u + .148) / .102).astype(np.int64), seed) * .5 + .5))
    body = lines * (v < .118) * (v > -.250) * (fr > .084)
    return np.maximum(np.maximum(head, sub), np.maximum(pic * (fr < .080), .62 * body))


def aged(P, seed=1):
    c = col(NEWS, len(P)) * (1 + .10 * S.fbm(P, 7, 2, seed))[:, None]
    return blend(c, (.400, .300, .175), .35 * sstep(.15, .65, S.fbm(P, 9, 2, seed + 7)))


def scorch(P, m):
    """A smouldering torn edge: brown, black, then embers."""
    return lambda c: blend(blend(c, (.210, .095, .045), sstep(.0, .5, m)), (.050, .025, .020), sstep(.35, .75, m))


# ---- the open broadsheet. Rest place in front of him; both hands hold its side edges (see paper_hook in the clips)
PC = np.array([0, -.340, .640])
PW, PH = .345, .275


def sheet_y(x, z):
    return -.070 + .20 * np.abs(x) + .030 * (np.abs(z) / PH) ** 3 * sstep(.05, .30, np.abs(x)) + .006 * np.sin(z * 17 + x * 9)


def paper(P):
    x, y, z = (P[:, i] - S.F(PC[i]) for i in range(3))
    d = np.full(len(P), 1., dtype=S.F)
    for k, (dy, dw, dh, dz) in enumerate(((0, 0, 0, 0), (.017, -.018, -.010, -.030))):
        e = np.maximum(np.abs(x) - PW - dw - .005 * np.sin(z * 40 + k), np.abs(z - dz) - PH - dh - .006 * np.sin(x * 30 + 2 * k))
        e = np.maximum(e, .72 * (np.abs(x) - PW - dw + np.abs(z - dz) - PH - dh + .020))
        d = smin(d, smax(np.abs(y - sheet_y(x, z) - dy) - .0085, e, .006), .003)
    return d * .92


def paper_colour(P):
    x, y, z = (P[:, i] - S.F(PC[i]) for i in range(3))
    side = np.where(x > 0, 1.0, -1.0)
    front = y < sheet_y(x, z) + .004
    ink = np.where(x > 0, newsprint(x - .172, z, 2), newsprint(x + .172, z, 5))
    c = blend(aged(P), PRINT, .90 * ink * (front | (y > sheet_y(x, z) + .018)))
    return blend(c, (.330, .270, .200), .5 * sstep(.012, .002, np.abs(x)))


# ---- torn and rolled up: a club. Local axes: a along the thumb side, b palm normal, c fingers; origin where the right fist closes
_M = B.hand_R * np.array([-1, 1, 1])[:, None]
BU, BN, BD = _M[:, 0], _M[:, 1], _M[:, 2]
GRIP = J["wrist.R"] + BD * .072 * HK + BN * .026 * HK


def rl(P):
    Q = P - GRIP.astype(S.F)
    return Q @ BU.astype(S.F), Q @ BN.astype(S.F), Q @ BD.astype(S.F)


def rbounds(a0, a1, r):
    p, q = GRIP + BU * a0, GRIP + BU * a1
    return np.minimum(p, q) - r, np.maximum(p, q) + r


def roll(P):
    a, b, c = rl(P)
    r, an = np.hypot(b, c), np.arctan2(b, c)
    R = .050 + .030 * sstep(-.05, .45, a)
    turn = ((an / (2 * np.pi) + a * .9) % 1.0)                          # the loose edge winds around it
    d = r - R - .009 * turn
    d = smax(d, a - .500 - .030 * tri(an * 7 / (2 * np.pi)), .005)
    d = smax(d, -.130 - a, .008)
    return smax(d, -smax(np.abs(r - .030) - .008, .455 - a, .004), .004) * .9


def tip_heat(P):
    a, b, c = rl(P)
    return sstep(.440, .520, a + .020 * tri(np.arctan2(b, c) * 7 / (2 * np.pi)) + .012 * S.noise(P, 30, 4))


def roll_colour(P):
    a, b, c = rl(P)
    an = np.arctan2(b, c)
    ink = newsprint(a - .16, an * .062, 2)
    o = blend(aged(P, 4), PRINT, .88 * ink)
    o = blend(o, (.260, .200, .150), .7 * sstep(.05, .0, ((an / (2 * np.pi) + a * .9) % 1.0)))
    for z0 in (.085, .330):
        o = blend(o, np.array(ROSE) * 1.1, sstep(.016, .012, np.abs(a - z0)))
    return scorch(P, tip_heat(P))(o)


def ember_of(f, k=.95):
    return lambda P: np.array(EMBER, dtype=S.F)[None] * (k * np.exp(-((f(P) - .62) / .20) ** 2) * (f(P) > .05))[:, None]


# ---- five stars: folded into a great sword
def blade_w(a):
    return .070 + .095 * sstep(.05, .60, a) - .135 * sstep(.74, 1.02, a)


def blade5(P):
    a, b, c = rl(P)
    w = blade_w(a) + .020 * tri(a * 9.0) * sstep(.10, .22, a)
    fold = .010 * tri(c / .075 + .25)
    d = smax(np.abs(b - fold) - .030 * (1 - .55 * np.clip(np.abs(c) / np.maximum(w, .02), 0, 1)), np.abs(c) - w, .008)
    d = smax(d, np.maximum(a - 1.02, .070 - a), .006)
    d = smin(d, smax(np.hypot(b, c) - .046 + .004 * np.sin(a * 150), np.abs(a + .020) - .150, .010), .010)       # wrapped grip
    return smin(d, rbox(np.stack([a, b, c], 1), (.095, 0, 0), (.030, .046, .135), .016), .008) * .85


def blade_heat(P):
    a, b, c = rl(P)
    w = blade_w(a) + .020 * tri(a * 9.0)
    return np.maximum(sstep(.045, .0, w - np.abs(c)) * (a > .15), sstep(.90, 1.02, a))


def blade5_colour(P):
    a, b, c = rl(P)
    o = blend(aged(P, 4), PRINT, .88 * np.where(a > .55, newsprint(c, a - .80, 2), newsprint(c, a - .35, 5)) * (a > .14))
    o = blend(o, np.array(ROSE) * 1.05, sstep(.125, .118, np.abs(a + .02)) * (np.hypot(b, c) < .058) * (a < .06))
    return scorch(P, blade_heat(P))(o)


# ================================================================== star parts: he sits deeper and deeper in his paper.
# 2 folded paper hat | 3 a bundle of old issues on his back | 4 two pleated paper fans like wings | 5 the reel of a printing press, the web arches over him
HAT_R = S.rot(-9, 7, 6)


def hat_loc(P):
    return S.local(hs(P), (.004, .012, .108), HAT_R)


def hat2(P):
    L = hat_loc(P)
    x, y, z = np.abs(L[:, 0]), L[:, 1], L[:, 2]
    top = .285 - 1.62 * np.abs(y)
    d = smax(x - .100 * (1 - np.clip(z / .31, 0, 1)) - .010, np.maximum((z - top) * .55, -.010 - z), .008)
    rise = 1.75 * y * y
    wb = .134 * np.sqrt(np.clip(1 - (y / .262) ** 2, 0, 1)) + .006
    d = smin(d, smax(x - wb - .10 * np.clip(z, 0, .1), np.maximum(z - rise - .078, rise * .9 - .022 - z), .008), .004)
    return d * S.F(HS) * .8


def hat2_colour(P):
    L = hat_loc(P)
    y, z = L[:, 1], L[:, 2]
    rise = 1.75 * y * y
    brim = z < rise + .080
    o = aged(P, 9) * np.where(brim, 1.0, .92)[:, None]
    ink = np.where(brim, sstep(.022, .018, np.abs(z - rise - .030)) * (np.abs((y / .046) % 1 - .5) < .42) * (np.abs(y) < .17), .75 * sstep(.28, .22, np.abs((z / .034) % 1 - .5)) * (np.abs(y) < .15 - .45 * z))
    o = blend(o, PRINT, .88 * ink)
    o = blend(o, (.330, .270, .200), .6 * sstep(.010, .003, np.abs(z - rise - .078)))
    return blend(o, np.array(ROSE) * 1.2, sstep(.030, .026, np.hypot(y + .02, z - .165)))


STACK = [(.000, .000, 0, .052), (.016, -.010, 9, .048), (-.018, .008, -7, .054), (.012, .004, 12, .046), (-.006, -.006, -4, .050)]
ST_C, ST_R = np.array([0, .262, .480]), S.rot(-13, 7, 0)


def stack_loc(P):
    return S.local(P, ST_C, ST_R)


def stack3(P):
    L = stack_loc(P)
    d, z0 = np.full(len(P), 1., dtype=S.F), 0.0
    for dx, dy, yaw, h in STACK:
        q = S.local(L, (dx, dy, z0 + h), S.rot(0, 0, yaw))
        d = smin(d, rbox(q, (0, 0, 0), (.178, .102, h - .002), .026), .003)
        z0 += 2 * h
    for w in (np.abs(L[:, 0] - .06) - .013, np.abs(L[:, 0] + .07) - .013):
        band = smax(rbox(L, (0, 0, z0 / 2), (.200, .122, z0 / 2 + .012), .030), w, .006)
        d = smin(d, band, .004)
    d = smin(d, tube(L, [(.06, -.02, z0 + .01), (.02, -.02, z0 + .075), (-.03, -.02, z0 + .075), (-.07, -.02, z0 + .01)], [.014] * 4), .006)
    for s in (1, -1):                                                    # straps over the shoulders
        d = smin(d, tube(P, [(s * .080, .190, .840), (s * .098, .080, .765), (s * .104, -.050, .705), (s * .100, -.112, .600)], [.018, .021, .021, .016]), .006)
    return d


def stack3_colour(P):
    L = stack_loc(P)
    page = sstep(.30, .22, np.abs((L[:, 2] / .017) % 1 - .5)) * (np.abs(L[:, 1]) < .5)
    o = blend(aged(P, 12), (.300, .240, .180), .55 * page)
    z0 = 0.0
    for k, (dx, dy, yaw, h) in enumerate(STACK):
        q = S.local(L, (dx, dy, z0 + h), S.rot(0, 0, yaw))
        m = (np.abs(q[:, 2]) < h)
        o = np.where(m[:, None], o * (1.0 - .10 * (k % 2)), o)
        o = blend(o, PRINT, .85 * m * (q[:, 1] > .075) * sstep(.020, .016, np.abs(q[:, 2])) * (np.abs((q[:, 0] / .046) % 1 - .5) < .42) * (np.abs(q[:, 0]) < .14))
        o = blend(o, (.120, .090, .080), .8 * sstep(.007, .002, np.abs(np.abs(q[:, 2]) - h)))
        z0 += 2 * h
    cord = np.minimum(np.abs(L[:, 0] - .06), np.abs(L[:, 0] + .07)) < .016
    out = rbox(L, (0, 0, z0 / 2), (.200, .122, z0 / 2 + .012), .030) > -.007
    strap = np.minimum(*[tube(P, [(s * .080, .190, .840), (s * .098, .080, .765), (s * .104, -.050, .705), (s * .100, -.112, .600)], [.018, .021, .021, .016]) for s in (1, -1)]) < .004
    return blend(o, (.420, .175, .080), 1.0 * ((cord & out) | strap | (L[:, 2] > z0 + .016)))


FAN_P = np.array([.085, .150, .760])
FAN_V = np.array([.62, .785, 0.0]) / np.linalg.norm([.62, .785, 0.0])
FAN_N = np.cross(FAN_V, (0, 0, 1.0))
FAN_A, FAN_H, FAN_RR = np.radians(24), np.radians(58), .520


def fan_loc(P):
    D = S.absx(P) - FAN_P.astype(S.F)
    u, w, n = D @ FAN_V.astype(S.F), D[:, 2], D @ FAN_N.astype(S.F)
    r = np.hypot(u, w)
    return r, np.arctan2(u, w) - S.F(FAN_A), n


def fans4(P):
    r, a, n = fan_loc(P)
    z = tri(a * 5.5 / FAN_H + .25)
    d = smax(np.abs(n - .055 * z * r) * .80 - .0095, np.maximum((np.abs(a) - FAN_H) * r, r - FAN_RR - .035 * z), .006)
    d = smax(d, .02 - r, .01)
    A = S.absx(P)
    d = smin(d, ball(A, FAN_P, .044), .010)
    return smin(d, cap(A, FAN_P, (.050, .080, .700), .026), .010) * .85


def fan_heat(P):
    r, a, n = fan_loc(P)
    return sstep(FAN_RR - .080, FAN_RR + .010, r - .035 * tri(a * 5.5 / FAN_H + .25) + .014 * S.noise(P, 24, 6))


def fans4_colour(P):
    r, a, n = fan_loc(P)
    o = aged(P, 15) * (.90 + .16 * tri(a * 5.5 / FAN_H + .25))[:, None]
    ink = np.maximum(sstep(.028, .023, np.abs(r - .375)) * (np.abs((a * 9) % 1 - .5) < .40), .7 * sstep(.28, .22, np.abs((r / .034) % 1 - .5)) * (r < .325) * (r > .12))
    o = blend(o, PRINT, .88 * ink * (r > .10))
    o = blend(o, BRASS, sstep(.056, .050, r))
    return scorch(P, fan_heat(P))(o)


RC, RR, RL = np.array([0, .345, .490]), .225, .235


def reel5(P):
    r = np.hypot(P[:, 1] - RC[1], P[:, 2] - RC[2])
    an = np.arctan2(P[:, 1] - RC[1], P[:, 2] - RC[2]) / (2 * np.pi) % 1.0
    return smax(r - RR + .012 * an, np.abs(P[:, 0]) - RL - .004 * np.sin(r * 200), .012)


def reel5_colour(P):
    r = np.hypot(P[:, 1] - RC[1], P[:, 2] - RC[2])
    an = np.arctan2(P[:, 1] - RC[1], P[:, 2] - RC[2])
    end = np.abs(P[:, 0]) > RL - .012
    o = aged(P, 18)
    ringm = sstep(.26, .20, np.abs(((r + .020 * an / (2 * np.pi)) / .024) % 1 - .5))
    ink = newsprint(P[:, 0] % .34 - .17, (an * RR) % .54 - .27, 2)
    return np.where(end[:, None], blend(o, (.300, .230, .160), .7 * ringm), blend(o, PRINT, .85 * ink))


WEB = [(0, .345, .712), (0, .425, .900), (0, .415, 1.130), (0, .300, 1.330), (0, .100, 1.420), (0, -.110, 1.385), (0, -.270, 1.250)]


def web5(P):
    Q = P * np.array([0, 1, 1], dtype=S.F)
    d, t = tube(Q, WEB, [.0110] * 7, sub=6, want_t=True)
    x = P[:, 0]
    w = .205 + .012 * np.sin(t * 40) - .030 * sstep(.8, 1.0, t)
    d = smax(d + .0 * x, np.abs(x) - w, .006)
    return smax(d, (t - .930 - .055 * tri(x / .105)) * 1.0, .006) * .85


def web_heat(P):
    _, t = tube(P * np.array([0, 1, 1], dtype=S.F), WEB, [.0110] * 7, sub=6, want_t=True)
    return sstep(.80, .97, t - .055 * tri(P[:, 0] / .105) + .02 * S.noise(P, 22, 2))


def web5_colour(P):
    _, t = tube(P * np.array([0, 1, 1], dtype=S.F), WEB, [.0110] * 7, sub=6, want_t=True)
    v = (t * 1.62) % .56 - .28
    o = blend(aged(P, 21), PRINT, .90 * newsprint(P[:, 0] * .86, v, 2))
    return scorch(P, web_heat(P))(o)


def frame5(P):
    A = S.absx(P)
    r = np.hypot(A[:, 1] - RC[1], A[:, 2] - RC[2])
    an = np.arctan2(A[:, 1] - RC[1], A[:, 2] - RC[2])
    R = .236 + .024 * np.clip(tri(an * 14 / (2 * np.pi)) * 2.2, -1, 1)
    d = smax(r - R, np.abs(A[:, 0] - .268) - .020, .006)
    holes = np.hypot(((an * 6 / (2 * np.pi)) % 1 - .5) * 2 * np.pi / 6 * .140, r - .140) - .040
    d = smax(d, -holes, .006)
    d = smin(d, cap(A, (.24, RC[1], RC[2]), (.318, RC[1], RC[2]), .046), .008)
    d = smin(d, cap(A, (.262, RC[1], RC[2]), (.262, .285, 1.290), .024), .008)                # posts
    d = smin(d, cap(A, (0, .285, 1.290), (.285, .285, 1.290), .038), .008)                      # roller under the web
    d = smin(d, ball(A, (.292, .285, 1.290), .052), .006)
    return smin(d, cap(A, (.100, .100, .640), (.255, RC[1], RC[2]), .026), .010)


def frame5_colour(P):
    r = np.hypot(P[:, 1] - RC[1], P[:, 2] - RC[2])
    o = col((.190, .160, .215), len(P)) * (1 + .22 * S.fbm(P, 9, 2, 3))[:, None]
    o = blend(o, (.260, .092, .050), .45 * sstep(.05, .45, S.fbm(P, 7, 3, 12)))
    m = np.maximum(sstep(.205, .215, r) * (r < .275) * (np.abs(P[:, 0]) > .24), (S.ln(S.absx(P) - S.V(.292, .285, 1.290)) < .058) * 1.0)
    return blend(o, BRASS, np.maximum(m, sstep(.062, .054, r) * (np.abs(P[:, 0]) > .24)))


# ------------------------------------------------------------------ stitches
HEAD_SEAM = seams("nhead", head_skin, [[O + np.array(q) * HS for q in ((.060, -.080, .130), (.050, -.040, .165), (.030, .010, .188))],
                                       [O + np.array(q) * HS for q in ((-.108, -.070, -.030), (-.124, -.030, -.056), (-.120, .010, -.090))]])
GOWN_SEAM = seams("gown", gown, [[(-.100, -.15, .560), (-.130, -.13, .520), (-.150, -.09, .470)], [(.130, .16, .330), (.110, .18, .270), (.120, .18, .210)]])
ARM_SEAM = seams("narm", arm_skin(-1), [[(J["wrist.L"] + B.hand_R @ (np.array(q) * HK)) * (-1, 1, 1) for q in ((-.026, -.03, .020), (-.004, -.03, .034), (.022, -.03, .048))]])


def GRADIENT(P):
    return mix(.82, 1.12, sstep(.02, .95, P[:, 2]))


# ------------------------------------------------------------------ weights
def w_legs(P):
    lr = sstep(-.030, .030, P[:, 0])
    out = {}
    for s, n in ((1, "L"), (-1, "R")):
        for k, v in chain(-P[:, 2], [("hips", -9), ("thigh." + n, -.355), ("shin." + n, -.215)], [.05, .05, .042]).items():
            out[k] = out.get(k, 0) + v * (lr if s > 0 else 1 - lr)
    return out


def w_gown(P):
    z = P[:, 2]
    out = chain(z, [("hips", -9), ("spine", .465), ("chest", .580)], [.05, .05, .05])
    nk = .5 * sstep(.715, .765, z) * sstep(.13, .08, np.hypot(P[:, 0], P[:, 1] - .01))
    out = {k: v * (1 - nk) for k, v in out.items()}
    out["neck"] = nk
    be = .6 * sstep(.030, -.050, ell(P, (0, -.060, .505), (.135, .115, .090)))
    out = {k: v * (1 - be) for k, v in out.items()}
    out["belly"] = be
    low = .92 * sstep(.430, .280, z)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .01))
    q = {"hem.F": np.maximum(np.cos(th), 0) ** 2, "hem.B": np.maximum(-np.cos(th), 0) ** 2, "hem.L": np.maximum(np.sin(th), 0) ** 2, "hem.R": np.maximum(-np.sin(th), 0) ** 2}
    lr = sstep(-.05, .05, P[:, 0])
    out = {k: v * (1 - low) for k, v in out.items()}
    for k, v in q.items():
        out[k] = v * low * .62
    out["thigh.L"], out["thigh.R"] = low * .38 * lr, low * .38 * (1 - lr)
    for s, n in ((1, "L"), (-1, "R")):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        da = np.minimum(cap(Q, a, b, .062), cap(Q, b, w, .072))
        m = sstep(-.034, .030, gown_vol(Q) - da) * sstep(.062, .118, Q[:, 0] + .25 * (Q[:, 2] - .680))
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.034, .034, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        sh = sstep(-.030, .050, (Q - a.astype(S.F)) @ d1.astype(S.F))
        cu = .7 * sstep(-.090, .0, (Q - (b + (w - b) * .84).astype(S.F)) @ d2.astype(S.F)) * el
        out = blendw(out, {"clav." + n: 1 - sh, "uparm." + n: sh * (1 - el), "foarm." + n: sh * el * (1 - cu), "cuff." + n: sh * el * cu}, m)
    return out


def w_belt(P):
    m = sstep(.450, .390, P[:, 2])
    return {"hips": .5 * (1 - m), "spine": .5 * (1 - m), "hem.F": m}


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        sh = .8 * sstep(.080, .150, Q[:, 2])
        t = sstep(-.066, -.108, Q[:, 1]) * (1 - sh)
        return {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - t), "toe." + n: t}
    return f


def w_fans(P):
    r, a, n = fan_loc(P)
    m = sstep(.05, .22, r)
    l = P[:, 0] > 0
    return {"chest": 1 - m, "fan.L": m * l, "fan.R": m * ~l}


def rig():
    from zkit.anim import Rig
    L = RG.humanoid(B, H, HS)
    g = RG.gl
    L += [("belly", "spine", (0, -.02, .50)), ("hem.F", "hips", (0, -.13, .420)), ("hem.B", "hips", (0, .14, .420)), ("hem.L", "hips", (.14, .01, .420)), ("hem.R", "hips", (-.14, .01, .420)),
          ("paper", "chest", tuple(PC)), ("roll", "hand.R", tuple(GRIP))]
    sp = []
    for k, q in (("hem.F", (0, -.19, .19)), ("hem.B", (0, .20, .19)), ("hem.L", (.20, .01, .19)), ("hem.R", (-.20, .01, .19))):
        sp.append(dict(bones=[k], tips=[g(q)], k=.30, damp=.72, limit=28))
    for s, n in ((1, "L"), (-1, "R")):
        b, w = J["elbow." + n], J["wrist." + n]
        L += [("cuff." + n, "foarm." + n, tuple(b + (w - b) * .30)), ("fan." + n, "chest", tuple(FAN_P * (s, 1, 1)))]
        sp.append(dict(bones=["cuff." + n], tips=[g(b + (w - b) * .90)], k=.40, damp=.66, limit=14))
        sp.append(dict(bones=["fan." + n], tips=[g((FAN_P + FAN_V * .30 + np.array([0, 0, .30])) * (s, 1, 1))], k=.26, damp=.74, limit=20))
    return Rig(L, B, sp)


def attach():
    g = RG.gl
    return {"muzzle": ("head", tuple(g(O + np.array((0, -.18, -.10)) * HS))), "hand": ("hand.R", tuple(g(GRIP + BU * .30))),
            "head": ("head", tuple(g(O + np.array((0, .02, .24)) * HS))), "center": ("chest", tuple(g((0, -.02, .55)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import classic_newspaper_anim as A
    return A.clips(R)


def ch_gown(P, N):
    lab = (N[:, 1] > 0).astype(int)
    for i, s in enumerate((1, -1)):
        Q = B.side(P, s)
        d = np.minimum(cap(Q, J["shoulder.L"], J["elbow.L"], .062), cap(Q, J["elbow.L"], J["wrist.L"], .072))
        lab = np.where((d < gown_vol(P) - .012) & (Q[:, 0] > .11), 2 + 2 * i + (N[:, 1] > 0), lab)
    return np.where((gown_vol(P) < -.012) & (P[:, 2] < .37), 6, lab)


def ch_legs(P, N):
    return (N[:, 1] > 0).astype(int) + 2 * (P[:, 0] > 0)


def ch_dir(v):
    v = np.asarray(v, float)
    return lambda P, N: (N @ v > 0).astype(int)


def ch_fans(P, N):
    n = np.einsum("ij,j->i", N * np.where(P[:, :1] > 0, [1.0, 1, 1], [-1.0, 1, 1]), FAN_N)
    return (n > 0).astype(int) + 2 * (P[:, 0] > 0)


def ch_reel(P, N):
    return np.where(np.abs(N[:, 0]) > .7, (N[:, 0] > 0).astype(int), 2 + (N[:, 2] > 0))


def parts():
    out = []
    add = lambda *a, **k: out.append(Part(*a, **k))
    lo, hi = hbox((0, -.010, .0), (.215, .235, .22))
    add("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2300, head_weights(O, HS, H), .58, chart=ch_head(O, HS, H), uvs={1: .6, 3: .6, 4: .45, 5: .45}, density=1.7, **sewn_kw(HEAD_SEAM))
    for s, n in ((1, "L"), (-1, "R")):
        lo, hi = box(J["wrist." + n] + (s * .05, -.02, -.05), (.23, .23, .28))
        c = hand_colour(B, s, SKIN_N)
        add("arm." + n, arm_skin(s), c if s > 0 else sewn(c, ARM_SEAM), lo, hi, 920, hand_weights(B, s), .58, chart=ch_hand(B, s), density=1.1, **({} if s > 0 else sewn_kw(ARM_SEAM)))
        lo, hi = hbox(H.eye[s], .050)
        ec = amber(O + H.eye[s] * HS, s, pupil=.24)
        add("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), ec, lo, hi, 170, rigid("eye." + n), .22, mat="eyes", glow=lambda P, ec=ec: ec(P) ** 1.15, density=2.6, uvs={1: .15}, cavity=0)
        lo, hi = hbox(H.eye[s], .060)
        add("lid." + n, in_head(lambda Q, s=s: H.lid(Q, s, True)), flat((.215, .110, .225)), lo, hi, 210, rigid("lid." + n), .58, step=.0030, density=.9, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3})
        lo, hi = hbox((s * .055, -.10, .085), (.085, .09, .06))
        add("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.0215, length=.056)), hair_colour, lo, hi, 170, rigid("brow." + n), .92, step=.003, density=1.1)
    lo, hi = hbox((0, -.10, -.10), (.09, .09, .06))
    add("tooth", in_head(lambda Q: H.teeth(Q, [(-.020, -1, .024, .018, 4), (.022, -1, .020, .013, -7)])), flat(BONE, .25), lo, hi, 110, rigid("jaw"), .4, step=.0024, density=1.0)
    lo, hi = hbox((0, .085, .03), (.23, .13, .15))
    add("hair", hair, hair_colour, lo, hi, 620, rigid("head"), .94, density=.8)
    lo, hi = hbox((0, -.13, -.085), (.21, .08, .08))
    add("moustache", moustache, hair_colour, lo, hi, 420, rigid("head"), .92, density=1.2)
    add("gown", gown, sewn(gown_colour, GOWN_SEAM), (-.48, -.26, .14), (.48, .27, .83), 2700, w_gown, .90, chart=ch_gown, uvs={6: .3}, density=.95, **sewn_kw(GOWN_SEAM))
    add("belt", belt, flat(np.array(CLOTH) * .95, .2), (-.20, -.25, .22), (.20, .18, .53), 460, w_belt, .9, density=.7)
    add("legs", legs, lambda P: cloth(P, np.array(CLOTH) * .92, ROSE, .8 * stripes(P[:, 2] / .070, .22), 5), (-.20, -.12, .05), (.20, .15, .44), 720, w_legs, .93, chart=ch_legs, density=.6)
    lo, hi = box((AX + .004, AY - .060, .070), (.09, .16, .10))
    add("slipper", slipper, slipper_colour, lo, hi, 560, w_foot(1), .92, chart=ch_sole, uvs={1: .4})
    lo, hi = box((-AX, AY - .05, .08), (.11, .17, .10))
    add("sock", sock, sock_colour, lo, hi, 440, w_foot(-1), .95, chart=ch_sole, uvs={1: .4})
    # ---- what he reads, and what becomes of it
    tool = lambda *a, **k: out.append(Part(*a, mat="tool", **k))
    tool("paper", paper, paper_colour, PC - (.38, .12, .31), PC + (.38, .13, .31), 1050, rigid("paper"), .88, node="paper", chart=ch_dir((0, 1, 0)), step=.0045, density=1.15, cavity=.5)
    lo, hi = rbounds(-.14, .54, .10)
    ax = ch_dir(BN)
    tool("roll", roll, roll_colour, lo, hi, 520, rigid("roll"), .86, glow=ember_of(tip_heat), node="rage", chart=ax, step=.0040, density=.95)
    lo, hi = rbounds(-.18, 1.04, .19)
    tool("blade5", blade5, blade5_colour, lo, hi, 820, rigid("roll"), .82, glow=ember_of(blade_heat), node="rage5", chart=ax, step=.0055, density=.70)
    # ---- stars
    lo, hi = hbox((.0, .02, .22), (.19, .30, .21))
    tool("hat2", hat2, hat2_colour, lo, hi, 460, rigid("head"), .88, node="star2", chart=ch_dir((1, 0, 0)), step=.0048, density=.85)
    tool("stack3", stack3, stack3_colour, (-.30, -.17, .42), (.30, .52, 1.13), 1150, rigid("chest"), .90, node="star3to4", chart=ch_dir((0, 1, 0)), step=.0055, density=.70)
    tool("fans4", fans4, fans4_colour, (-.62, .04, .55), (.62, .68, 1.36), 1500, w_fans, .86, glow=ember_of(fan_heat), node="star4to4", chart=ch_fans, step=.0055, density=.62)
    tool("reel5", reel5, reel5_colour, (-.26, .10, .24), (.26, .60, .74), 620, rigid("chest"), .90, node="star5", chart=ch_reel, step=.0070, density=.55)
    tool("frame5", frame5, frame5_colour, (-.37, .05, .20), (.37, .64, 1.37), 1350, rigid("chest"), .48, lambda P: np.full(len(P), .55), node="star5", chart=ch_dir((1, 0, 0)), step=.0060, density=.45)
    tool("web5", web5, web5_colour, (-.25, -.36, .66), (.25, .50, 1.46), 1300, rigid("chest"), .86, glow=ember_of(web_heat), node="star5", chart=ch_web, step=.0050, density=.70)
    return out


def ch_web(P, N):
    """Above or below the arch."""
    v = P[:, 1:] - np.array([.10, 1.00])
    return (np.einsum("ij,ij->i", N[:, 1:], v) > 0).astype(int)
