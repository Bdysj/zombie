"""classic-catapult-zombie: the coffin thrower. A stooped undertaker who pushes a small siege engine; coffins are his ammunition.
Written with the man around y = 0 and the cart in front of him; everything is moved back by OFF at the end so that both stand on one cell."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "classic-catapult-zombie"
SCALE = 1.0
OFF = np.array([0, .335, 0])
AO_ALONE = ("coffin", "pack2", "gate3", "hat", "hat4", "sides4", "giant5", "boom5", "weight", "arm")
B = Body(
    hips=(0, .022, .430), spine=(0, .022, .505), chest=(0, .034, .610), neck=(0, .000, .722), head=(0, -.040, .785),
    head_o=(0, -.098, .945), clav=(.045, .020, .700), shoulder=(.126, .024, .680), elbow=(.244, .060, .535), wrist=(.352, .000, .395),
    hip=(.068, .022, .385), knee=(.084, -.010, .215), ankle=(.094, .030, .080), toe=(.106, -.085, .026),
    arm_r=(.040, .035, .038, .036), leg_r=(.056, .046, .044, .038), hand_s=1.95, foot_s=1.32, finger_fan=.22)
J, O = B.J, B.head_o
HK = B.p["hand_s"]
HS = 1.18
# broad and heavy: more jaw than skull, small eyes under a thick brow, a flat nose
H = Head(cranium=(.106, .114, .106), cranium_c=(0, .026, .062), face=(.116, .104, .108), jowl=(.082, .088, .076), jowl_c=(.070, -.028, -.098),
         chin=(.096, .074, .050), chin_c=(0, -.080, -.146), eye_c=(.050, -.100, .022), eye_r=.0350, socket=.046, brow_z=.066, brow_out=.026,
         nose=[(0, -.116, .030), (0, -.150, .008), (0, -.166, -.014)], nose_r=[.020, .030, .036], nostril=.010,
         mouth_z=-.100, mouth_w=.082, mouth_h=.017, mouth_sag=.022, mouth_y=-.100, mouth_deep=.095, mouth_skew=-.006, lip=.0095,
         ear=(.018, .042, .056), ear_c=(.128, .030, -.004), ear_yaw=36, ear_tilt=-8, ear_notch=False, neck_r=.056, neck_to=(0, .070, -.175))
SKIN_N = (.450, .385, .600)
GOWN, GOWN2 = (.075, .200, .470), (.170, .340, .640)
HAIR = (.360, .270, .440)
WOOD, WOOD2, PALE = (.500, .260, .105), (.300, .140, .062), (.760, .500, .250)
IRON, GHOST = (.245, .225, .330), (.46, .13, 1.0)


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


def tri(x):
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
    """Mutton chops: down over the jaw and out."""
    A = S.absx(hs(P))
    d = tube(A, [(.108, .000, .040), (.132, -.012, -.030), (.146, -.040, -.092), (.156, -.066, -.140)], [.024, .036, .042, .014])
    d = smin(d, tube(A, [(.080, .100, .010), (.100, .136, -.030), (.120, .150, -.080)], [.036, .040, .014]), .02)
    return (d + .0045 * np.sin(A[:, 2] * 150 + A[:, 1] * 130)) * S.F(HS)


def hair_colour(P):
    return blend(col(HAIR, len(P)) * (1 + .14 * S.fbm(P, 30, 2, 5))[:, None], (.330, .300, .400), .5 * sstep(.1, .6, S.fbm(P, 12, 2, 8)))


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
    c = cloth(P, GOWN, GOWN2, .55 * stripes(np.arctan2(P[:, 0], -(P[:, 1] - .01)) * 15 / (2 * np.pi), .20), 3, .22)
    trim = np.maximum(sstep(.008, .002, collar_d(P)), cuff_mask(P))
    c = blend(c, PLUM, .95 * trim)
    c = blend(c, CLOTH, .8 * sstep(.206, .198, z))
    return blend(c, (.060, .040, .070), .6 * sstep(-.012, -.022, gown_vol(P)) * (z < .36))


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
    c = blend(cloth(P, (.150, .085, .075), (.240, .140, .100), sstep(.1, .5, S.fbm(P, 12, 2, 4)), 4), (.300, .220, .140), sstep(.027, .023, P[:, 2]))
    return blend(c, COPPER, sstep(.034, .026, S.ln(P - S.V(AX + .004, AY - .172, .126))))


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


# ================================================================== the machine
def planks(P, k, w, seed=1):
    """Old wood; k is the axis across the boards, w their width."""
    u = P[:, k] / w
    i = np.floor(u).astype(np.int64)
    c = blend(col(WOOD, len(P)), WOOD2, .30 + .28 * S._hash(i, i * 0, i * 0 + seed, 3))
    Q = P * np.array([9, 9, 9], dtype=S.F)
    Q[:, 1] *= .25
    c = blend(c, PALE, .32 * sstep(.15, .7, S.fbm(Q * 1.7, 2.2, 2, seed)))
    c = blend(c, (.060, .035, .030), .85 * sstep(.44, .49, np.abs(u % 1 - .5)))
    return blend(c, (.150, .200, .130), .30 * sstep(.35, .75, S.fbm(P, 7, 2, seed + 4)))


def iron(P, seed=3):
    c = col(IRON, len(P)) * (1 + .25 * S.fbm(P, 9, 2, seed))[:, None]
    return blend(c, COPPER, .55 * sstep(.05, .50, S.fbm(P, 8, 3, seed + 9)))


def coffin_w(y, LL, W):
    return np.interp(y / LL, [-.5, -.20, .5], [.66 * W / 2, W / 2, .50 * W / 2]).astype(S.F)


def coffin_box(Q, LL, W, H, k=1.0):
    """Lies along y, shoulders towards -y, lid up. k scales the trim."""
    x, y, z = np.abs(Q[:, 0]), Q[:, 1], Q[:, 2]
    w = coffin_w(y, LL, W)
    d = smax(smax(x - w, np.abs(y) - LL / 2, .010 * k), np.abs(z + .10 * H) - .40 * H, .010 * k)
    lid = smax(smax(x - w - .013 * k, np.abs(y) - LL / 2 - .013 * k, .010 * k), np.abs(z - .40 * H) - .10 * H, .008 * k)
    d = np.minimum(d, lid)
    foot = smax(smax(x - w - .010 * k, np.abs(y) - LL / 2 - .010 * k, .010 * k), np.abs(z + .47 * H) - .05 * H, .006 * k)
    d = np.minimum(d, foot)
    top = np.abs(z - .52 * H) - .05 * H
    cross = np.minimum(np.maximum(x - .10 * W, np.abs(y + .02 * LL) - .33 * LL), np.maximum(x - .29 * W, np.abs(y + .17 * LL) - .045 * LL))
    return smin(d, smax(cross, top, .006 * k), .003) * .88


def coffin_paint(Q, LL, W, H, seed=1):
    x, y, z = np.abs(Q[:, 0]), Q[:, 1], Q[:, 2]
    w = coffin_w(y, LL, W)
    c = planks(Q, 0, W / 4.0, seed)
    c = blend(c, WOOD2, .55 * (z < .28 * H))
    cross = np.minimum(np.maximum(x - .11 * W, np.abs(y + .02 * LL) - .34 * LL), np.maximum(x - .30 * W, np.abs(y + .17 * LL) - .055 * LL))
    c = blend(c, (.700, .420, .140), .95 * sstep(.004, .0, cross) * (z > .49 * H))
    edge = np.maximum(x - w, np.abs(y) - LL / 2)
    c = blend(c, (.420, .180, .075), .85 * sstep(-.020, -.012, edge) * (z > .30 * H) * (cross > .004))
    return blend(c, GHOST, .85 * seam_of(z, H))


def seam_of(z, H):
    """The gap under the lid, where it shines through."""
    return sstep(.050 * H, .020 * H, np.abs(z - .285 * H))


AXLE = np.array([0, -.585, .160])
PIV = np.array([0, -.600, .660])
BAR = np.array([0, -.300, .500])            # where both hands push


def frame(P):
    A = S.absx(P)
    d = rbox(A, (.150, -.590, .235), (.026, .245, .030), .010)
    for y in (-.350, -.600, -.815):
        d = smin(d, rbox(A, (0, y, .235), (.170, .024, .024), .008), .006)
    d = smin(d, cap(A, (0, AXLE[1], AXLE[2]), (.262, AXLE[1], AXLE[2]), .026), .008)
    d = smin(d, cap(A, (.150, AXLE[1], .150), (.150, AXLE[1], .235), .030), .01)
    for y in (-.430, -.765):                                                  # two trestles
        d = smin(d, cap(A, (.150, y, .245), (.150, PIV[1], PIV[2]), .027, .025), .012)
    d = smin(d, rbox(A, (.150, PIV[1], PIV[2]), (.034, .050, .044), .014), .008)
    d = smin(d, cap(A, (0, PIV[1], PIV[2]), (.205, PIV[1], PIV[2]), .022), .006)
    d = smin(d, ball(A, (.205, PIV[1], PIV[2]), .032), .008)
    d = smin(d, tube(A, [(.150, -.365, .235), (.162, -.325, .330), (.165, BAR[1], BAR[2])], [.024, .022, .022]), .010)
    return smin(d, cap(A, (0, BAR[1], BAR[2]), (.215, BAR[1], BAR[2]), .021), .008)


def frame_colour(P):
    A = S.absx(P)
    c = planks(P, 2, .075, 2)
    m = np.maximum(sstep(.060, .054, S.ln((A - S.V(.150, PIV[1], PIV[2])) * S.V(.4, 1, 1))), sstep(.185, .190, A[:, 0]))
    m = np.maximum(m, sstep(.016, .012, np.abs(np.abs(P[:, 1] + .590) - .205)) * (A[:, 0] > .118) * (P[:, 2] < .275))
    c = blend(c, iron(P), m)
    return blend(c, PLUM, .9 * sstep(.050, .044, np.abs(A[:, 0] - .115)) * (P[:, 2] > .470) * (P[:, 1] > -.335))      # rags round the bar


def wheels(P):
    x = np.abs(np.abs(P[:, 0]) - .232)
    y, z = P[:, 1] - AXLE[1], P[:, 2] - AXLE[2]
    r, a = np.hypot(y, z), np.arctan2(y, z)
    d = smax(np.abs(r - .133) - .024, x - .024, .008)
    b = (a / (np.pi / 3)) % 1.0 - .5
    d = smin(d, smax(smax(np.abs(np.sin(b * np.pi / 3)) * r - .015, x - .014, .006), r - .135, .006), .006)
    return smin(d, smax(r - .042, x - .036, .010), .008) * .92


def wheels_colour(P):
    r = np.hypot(P[:, 1] - AXLE[1], P[:, 2] - AXLE[2])
    c = planks(P, 0, .5, 5)
    return blend(c, iron(P, 6), np.maximum(sstep(.144, .148, r), sstep(.034, .028, r)))


COF_C, COF_R = np.array([0, -.385, .765]), S.rot(-7, 0, 0)
COF = (.500, .240, .150)


def cof_loc(P):
    return S.local(P, COF_C, COF_R)


def arm(P):
    """The beam, and a cradle for the coffin at its long end."""
    d = tube(P, [(0, -.800, .650), (0, PIV[1], PIV[2]), (0, -.400, .650), (0, -.190, .672)], [.034, .038, .032, .026])
    d = smin(d, cap(S.absx(P), (0, PIV[1], PIV[2]), (.062, PIV[1], PIV[2]), .048), .01)
    A = S.absx(P)
    for y in (-.470, -.245):
        d = smin(d, tube(A, [(0, y, .665), (.075, y, .672), (.128, y, .705), (.138, y, .765)], [.020, .019, .017, .014]), .008)
    return smin(d, ball(P, (0, -.800, .650), .044), .01)


def arm_colour(P):
    c = planks(P, 0, .060, 8)
    m = np.maximum(sstep(.030, .036, np.abs(P[:, 0])) * (P[:, 1] > -.53), sstep(.060, .054, S.ln(P - S.V(0, -.800, .650))))
    c = blend(c, iron(P, 4), m)
    return blend(c, CLOTH, .9 * sstep(.034, .028, np.abs(P[:, 1] + .690)))


def weight(P):
    """A gravestone on a chain."""
    Q = S.local(P, (0, -.800, .480))
    x, z = Q[:, 0], Q[:, 2]
    top = np.where(z > .020, np.hypot(x, z - .020) - .098, np.maximum(np.abs(x) - .098, -.110 - z))
    d = smax(top, np.abs(Q[:, 1]) - .042, .012)
    d = smax(d, -smax(np.minimum(np.maximum(np.abs(x) - .013, np.abs(z - .015) - .062), np.maximum(np.abs(x) - .042, np.abs(z - .035) - .013)), .034 + Q[:, 1], .003), .003)
    return smin(d, tube(P, [(0, -.800, .590), (0, -.800, .640)], [.020, .020]), .008)


def weight_colour(P):
    c = col((.330, .330, .410), len(P)) * (1 + .22 * S.fbm(P, 11, 3, 5))[:, None]
    return blend(c, (.170, .240, .150), .55 * sstep(.0, .5, S.fbm(P, 9, 2, 14)) * sstep(.52, .42, P[:, 2]))


# ================================================================== stars
# 1-3 a dented bowler | 2-4 a second coffin on his back | 3 a cemetery gate over the cart | 4 a stovepipe hat with candles, two coffins slung beside the wheels | 5 the great coffin over his head
HAT_R = S.rot(-8, 5, 0)


def hat_loc(P):
    return S.local(hs(P), (.0, .022, .118), HAT_R)


def hat(P):
    L = hat_loc(P)
    r = np.hypot(L[:, 0] / 1.02, L[:, 1] / 1.10)
    z = L[:, 2] - .22 * L[:, 0] ** 2 * 10 * .35
    d = smax(ell(L, (0, 0, .020), (.112, .122, .112)), .004 - z, .008)
    d = smax(d, -ell(L, (.040, -.030, .140), (.060, .050, .030)), .016)
    d = smin(d, smax(r - .150, np.abs(z - .006 - .6 * np.maximum(r - .125, 0)) - .0095, .006), .008)
    return d * S.F(HS) * .9


def hat_colour(P):
    L = hat_loc(P)
    c = cloth(P, (.085, .070, .120), (.150, .125, .200), sstep(.0, .5, S.fbm(P, 8, 2, 4)), 6, .3)
    return blend(c, ROSE, sstep(.017, .013, np.abs(L[:, 2] - .034)))


def hat4_h(L):
    return .300 + .02 * L[:, 0]


CANDLES = [(1.57, .088), (2.75, .060), (.39, .066), (-1.0, .055), (-2.14, .078)]


def hat4(P):
    L = hat_loc(P)
    x, y, z = L[:, 0] - .16 * np.maximum(L[:, 2] - .10, 0) ** 2 * 6, L[:, 1], L[:, 2]
    r = np.hypot(x, y)
    R = .098 + .10 * np.maximum(z - .12, 0) + .006 * np.sin(z * 60)
    d = smax(r - R, np.maximum(-.004 - z, z - .300), .012)
    d = smin(d, smax(np.hypot(L[:, 0], L[:, 1] / 1.06) - .196, np.abs(z - .006) - .012, .006), .010)
    for a, h in CANDLES:
        c = (.158 * np.cos(a), .166 * np.sin(a))
        d = smin(d, cap(L, (*c, .010), (*c, .018 + h), .0190), .005)
        d = smin(d, tube(L, [(*c, .040 + h), (*c, .058 + h), (c[0] + .006, c[1], .092 + h)], [.0150, .0170, .0050]), .004)
    return d * S.F(HS) * .85


def flames(P):
    L = hat_loc(P)
    m = np.zeros(len(P), dtype=S.F)
    for a, h in CANDLES:
        c = S.V(.158 * np.cos(a), .166 * np.sin(a), .062 + h)
        m = np.maximum(m, sstep(1.0, .82, S.ln((L - c) / S.V(.028, .028, .036))))
    return m


def hat4_colour(P):
    L = hat_loc(P)
    r = np.hypot(L[:, 0], L[:, 1])
    c = cloth(P, (.085, .070, .120), (.150, .125, .200), sstep(.0, .5, S.fbm(P, 8, 2, 4)), 6, .3)
    c = blend(c, ROSE, sstep(.026, .022, np.abs(L[:, 2] - .050)) * (r < .125))
    c = blend(c, CLOTH, sstep(.128, .134, r) * (L[:, 2] > .022))
    return blend(c, (.75, .45, 1.0), flames(P))


def glow_ghost(f, k=.9):
    return lambda P: np.array(GHOST, dtype=S.F)[None] * (k * f(P))[:, None]


PK_C, PK_R, PK = np.array([.0, .222, .730]), S.rot(97, 0, 0) @ S.rot(0, 0, 9), (.700, .285, .150)


def pk_loc(P):
    return S.local(P, PK_C, PK_R)


def straps(P):
    return np.minimum(*[tube(P, [(s * .085, .200, .800), (s * .098, .080, .765), (s * .104, -.050, .705), (s * .108, -.112, .600)], [.019, .022, .022, .017]) for s in (1, -1)])


def pack2(P):
    return np.minimum(coffin_box(pk_loc(P), *PK, 1.2), straps(P))


def pack2_colour(P):
    return blend(coffin_paint(pk_loc(P), *PK, 3), (.330, .130, .070), (straps(P) < .003) * 1.0)


GY, GZ = -.800, 1.080


def gate3(P):
    """Cemetery gate: two spiked posts and an arch with a crescent."""
    A = S.absx(P)
    d = rbox(A, (.236, GY, .650), (.028, .028, .430), .008)
    d = smin(d, rbox(A, (.236, GY, .245), (.042, .040, .050), .010), .006)
    d = smin(d, rbox(A, (.236, GY, 1.075), (.042, .042, .022), .008), .006)
    d = smin(d, cap(A, (.236, GY, 1.085), (.236, GY, 1.215), .034, .007), .006)
    r = np.hypot(P[:, 0], (P[:, 2] - .985) * 1.02)
    band = smax(np.maximum(np.abs(r - .236) - .021, .985 - P[:, 2]), np.abs(P[:, 1] - GY) - .021, .006)
    d = smin(d, band, .006)
    d = smin(d, cap(A, (.236, GY, .985), (0, GY, .985), .017), .006)
    for a in (-52, -26, 26, 52):
        v = np.array([np.sin(np.radians(a)), 0, np.cos(np.radians(a))])
        c = np.array([0, GY, .985])
        d = smin(d, cap(P, c + v * .235, c + v * .315, .021, .006), .005)
    c = S.local(P, (0, GY, 1.285))
    cres = smax(smax(np.hypot(c[:, 0], c[:, 2]) - .078, .058 - np.hypot(c[:, 0], c[:, 2] - .040), .004), np.abs(c[:, 1]) - .020, .006)
    d = smin(d, cres, .005)
    return smin(d, cap(A, (.236, GY, .500), (.160, -.620, .640), .016), .006)


def gate3_colour(P):
    c = iron(P, 12)
    return blend(c, (.700, .420, .140), np.maximum(sstep(1.195, 1.205, P[:, 2]) * (np.abs(P[:, 0]) < .1), sstep(1.150, 1.170, P[:, 2]) * (np.abs(P[:, 0]) > .18)))


SD_C, SD_R, SD = np.array([.318, -.560, .400]), S.rot(-24, 0, 0) @ S.rot(0, 90, 0), (.520, .215, .110)


def sd_loc(P):
    return S.local(S.absx(P), SD_C, SD_R)


def sides4(P):
    A = S.absx(P)
    d = coffin_box(sd_loc(P), *SD)
    for y, z in ((-.470, .375), (-.680, .470)):
        d = smin(d, cap(A, (.150, y, .400), (.262, y, z), .017), .005)
    return d


def sides4_colour(P):
    return blend(coffin_paint(sd_loc(P), *SD, 7), iron(P, 7), (np.abs(P[:, 0]) < .256) * 1.0)


BG_C, BG_R, BG = np.array([0, -.215, 1.330]), S.rot(-9, 0, 0), (.860, .420, .250)


def bg_loc(P):
    return S.local(P, BG_C, BG_R)


def giant5(P):
    Q = bg_loc(P)
    d = coffin_box(Q, *BG, 1.7)
    A = S.absx(Q)
    for y in (-.19, .20):                                                   # iron bands with rings
        w = float(coffin_w(np.array([y]), BG[0], BG[1])[0])
        band = smax(rbox(A, (0, y, -.01), (w + .020, .024, .134), .016), np.abs(Q[:, 1] - y) - .024, .004)
        d = smin(d, band, .004)
        d = smin(d, S.torus(A, (w + .040, y, -.050), .036, .011, S.rot(0, 0, 0)), .004)
    return d


def giant5_colour(P):
    Q = bg_loc(P)
    band = np.minimum(np.abs(Q[:, 1] + .19), np.abs(Q[:, 1] - .20)) < .0255
    return blend(coffin_paint(Q, *BG, 11), iron(P, 5), band * 1.0)


def boom5(P):
    A = S.absx(P)
    d = tube(A, [(.0, -.800, .650), (.040, -.700, .655), (.085, PIV[1], .690), (.105, -.500, .850), (.105, -.420, 1.040), (.105, -.300, 1.178)], [.036, .036, .038, .034, .032, .030])
    d = smin(d, cap(A, (0, PIV[1], PIV[2]), (.110, PIV[1], PIV[2]), .044), .01)
    d = smin(d, cap(A, (0, -.440, .990), (.105, -.440, .990), .024), .008)
    d = smin(d, rbox(P, (0, -.215, 1.185), (.150, .300, .020), .010, BG_R), .008)
    for y, z in ((-.440, 1.150), (.010, 1.220)):
        d = smin(d, tube(A, [(.12, y, z), (.205, y, z + .020), (.232, y, z + .110)], [.022, .021, .016]), .008)
    return smin(d, ball(P, (0, -.800, .650), .050), .01)


def boom5_colour(P):
    return blend(planks(P, 0, .070, 9), iron(P, 8), np.maximum(sstep(.13, .14, np.abs(P[:, 0])), sstep(.070, .064, S.ln((P - PIV.astype(S.F)) * S.V(.3, 1, 1)))))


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


def rig():
    from zkit.anim import Rig
    L = RG.humanoid(B, H, HS)
    g = RG.gl
    L += [("belly", "spine", (0, -.02, .50)), ("hem.F", "hips", (0, -.13, .420)), ("hem.B", "hips", (0, .14, .420)), ("hem.L", "hips", (.14, .01, .420)), ("hem.R", "hips", (-.14, .01, .420)),
          ("cart", "root", (0, AXLE[1], 0)), ("wheel", "cart", tuple(AXLE)), ("arm", "cart", tuple(PIV)), ("coffin", "arm", (0, -.355, .690)), ("weight", "arm", (0, -.800, .650))]
    sp = []
    o = g(OFF)
    for k, q in (("hem.F", (0, -.19, .19)), ("hem.B", (0, .20, .19)), ("hem.L", (.20, .01, .19)), ("hem.R", (-.20, .01, .19))):
        sp.append(dict(bones=[k], tips=[g(q) + o], k=.30, damp=.72, limit=28))
    for s, n in ((1, "L"), (-1, "R")):
        b, w = J["elbow." + n], J["wrist." + n]
        L += [("cuff." + n, "foarm." + n, tuple(b + (w - b) * .30))]
        sp.append(dict(bones=["cuff." + n], tips=[g(b + (w - b) * .90) + o], k=.40, damp=.66, limit=14))
    L = [(n, p, tuple(np.asarray(x, float) + (OFF if p else 0))) for n, p, x in L]
    return Rig(L, B, sp)


def attach():
    g = lambda p: tuple(RG.gl(np.asarray(p, float) + OFF))
    return {"muzzle": ("coffin", g((0, -.36, .80))), "hand": ("hand.R", g(J["wrist.R"])), "head": ("head", g(O + np.array((0, .02, .24)) * HS)), "center": ("chest", g((0, -.02, .55))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import classic_catapult_anim as A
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


def ch_cof(loc):
    def f(P, N):
        M = N @ loc.astype(float)
        a = np.abs(M)
        return np.where(a[:, 2] > .6, (M[:, 2] > 0).astype(int), 2 + (M[:, 0] > 0))
    return f


def ch_sides(P, N):
    return 4 * (P[:, 0] > 0).astype(int) + ch_dir((1, 0, 0))(P, N)


def moved(p):
    """The same part, OFF further back."""
    o = OFF.astype(S.F)
    for k in ("f", "col", "W", "rough", "metal", "glow", "bump"):
        h = getattr(p, k)
        if callable(h):
            setattr(p, k, lambda P, h=h: h(P - o))
    if p.chart is not None:
        c = p.chart
        p.chart = lambda P, N: c(P - OFF, N)
    p.lo, p.hi = np.asarray(p.lo, float) + OFF, np.asarray(p.hi, float) + OFF
    return p


def parts():
    out = []
    add = lambda *a, **k: out.append(Part(*a, **k))
    lo, hi = hbox((0, -.010, .0), (.215, .235, .22))
    add("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2200, head_weights(O, HS, H), .58, chart=ch_head(O, HS, H), uvs={1: .6, 3: .6, 4: .45, 5: .45}, density=1.7, **sewn_kw(HEAD_SEAM))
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
    lo, hi = hbox((0, -.10, -.10), (.10, .09, .07))
    add("tooth", in_head(lambda Q: H.teeth(Q, [(-.036, -1, .026, .022, 5), (.030, -1, .024, .017, -6)])), flat(BONE, .25), lo, hi, 110, rigid("jaw"), .4, step=.0024, density=1.0)
    lo, hi = hbox((0, .035, -.04), (.21, .18, .15))
    add("hair", hair, hair_colour, lo, hi, 520, rigid("head"), .94, density=.8)
    add("gown", gown, sewn(gown_colour, GOWN_SEAM), (-.48, -.26, .14), (.48, .27, .83), 2300, w_gown, .90, chart=ch_gown, uvs={6: .3}, density=.95, **sewn_kw(GOWN_SEAM))
    add("belt", belt, flat(np.array(CLOTH) * .95, .2), (-.20, -.25, .22), (.20, .18, .53), 420, w_belt, .9, density=.7)
    add("legs", legs, lambda P: cloth(P, (.150, .115, .165), (.230, .180, .240), .8 * stripes(P[:, 0] / .040, .22), 5), (-.20, -.12, .05), (.20, .15, .44), 640, w_legs, .93, chart=ch_legs, density=.6)
    lo, hi = box((AX + .004, AY - .060, .070), (.09, .16, .10))
    add("slipper", slipper, slipper_colour, lo, hi, 560, w_foot(1), .92, chart=ch_sole, uvs={1: .4})
    lo, hi = box((-AX, AY - .05, .08), (.11, .17, .10))
    add("sock", sock, sock_colour, lo, hi, 440, w_foot(-1), .95, chart=ch_sole, uvs={1: .4})
    # ---- the machine
    tool = lambda *a, **k: out.append(Part(*a, mat="tool", **k))
    side = ch_dir((1, 0, 0))
    tool("frame", frame, frame_colour, (-.26, -.87, .10), (.26, -.25, .73), 1370, rigid("cart"), .82, chart=ch_sides, step=.0055, density=.75)
    tool("wheels", wheels, wheels_colour, (-.28, -.77, -.02), (.28, -.40, .34), 1050, rigid("wheel"), .80, chart=ch_sides, step=.0050, density=.75)
    tool("weight", weight, weight_colour, (-.12, -.87, .35), (.12, -.73, .67), 330, rigid("weight"), .9, chart=ch_dir((0, 1, 0)), step=.0045, density=.7)
    ghost = lambda loc, h: glow_ghost(lambda P: seam_of(loc(P)[:, 2], h))
    tool("arm", arm, arm_colour, (-.18, -.87, .58), (.18, -.14, .80), 520, rigid("arm"), .82, node="star1to4", chart=ch_dir((0, 0, 1)), step=.0050, density=.7)
    tool("coffin", lambda P: coffin_box(cof_loc(P), *COF), lambda P: coffin_paint(cof_loc(P), *COF, 1), (-.16, -.66, .64), (.16, -.06, .91), 560, rigid("coffin"), .74, glow=ghost(cof_loc, COF[2]), node="star1to4", chart=ch_cof(COF_R), step=.0050, density=1.15)
    # ---- stars
    lo, hi = hbox((.0, .02, .165), (.20, .21, .11))
    add("hat", hat, hat_colour, lo, hi, 440, rigid("head"), .90, node="star1to3", step=.0048, density=.75)
    tool("pack2", pack2, pack2_colour, (-.20, -.16, .34), (.20, .37, 1.13), 900, rigid("chest"), .76, glow=ghost(pk_loc, PK[2]), node="star2to4", chart=ch_cof(PK_R), step=.0055, density=.75)
    tool("gate3", gate3, gate3_colour, (-.30, -.86, .18), (.30, -.58, 1.39), 1400, rigid("cart"), .5, lambda P: np.full(len(P), .45), node="star3", chart=ch_dir((0, 1, 0)), step=.0055, density=.55)
    lo, hi = hbox((.02, .02, .28), (.25, .27, .22))
    tool("hat4", hat4, hat4_colour, lo, hi, 1000, rigid("head"), .88, glow=lambda P: np.array((.75, .35, 1.0), dtype=S.F)[None] * flames(P)[:, None], node="star4to4", step=.0048, density=.75)
    tool("sides4", sides4, sides4_colour, (-.40, -.88, .22), (.40, -.24, .62), 1100, rigid("cart"), .76, glow=ghost(sd_loc, SD[2]), node="star4", chart=ch_sides, step=.0055, density=.65)
    tool("giant5", giant5, giant5_colour, (-.33, -.74, 1.08), (.33, .30, 1.60), 1850, rigid("coffin"), .70, glow=ghost(bg_loc, BG[2]), node="star5", chart=ch_cof(BG_R), step=.0070, density=.95)
    tool("boom5", boom5, boom5_colour, (-.28, -.88, .58), (.28, .14, 1.42), 1100, rigid("arm"), .80, node="star5", chart=ch_dir((1, 0, 0)), step=.0060, density=.50)
    return [moved(p) for p in out]
