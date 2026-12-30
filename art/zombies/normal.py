"""normal: the sleepwalker. Mis-buttoned striped pyjamas, nightcap, one rabbit slipper, one bare foot."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid, stitch
from zkit import rig as RG

ID = "normal"
AO_ALONE = ("nightcap", "nightcap5", "pillow.L", "pillow.R", "board", "shade", "chain", "club.L", "club.R", "bed", "canopy")

B = Body(
    hips=(0, .018, .415), spine=(0, .014, .490), chest=(0, .018, .585), neck=(0, .012, .690), head=(0, -.015, .745),
    head_o=(0, -.060, .895), clav=(.045, .012, .668), shoulder=(.124, .020, .655), elbow=(.252, .050, .505), wrist=(.364, .000, .356),
    hip=(.070, .020, .375), knee=(.090, -.010, .215), ankle=(.096, .030, .080), toe=(.108, -.085, .026),
    arm_r=(.042, .037, .040, .038), leg_r=(.060, .048, .047, .037), hand_s=2.12, foot_s=1.32, finger_fan=.24)
J = B.J
O = B.head_o
HS = 1.20
H = Head(neck_to=(0, .055, -.165), neck_r=.052, mouth_h=.021, mouth_sag=.011, mouth_skew=-.009, lip=.0085)

# palette, linear RGB
SKIN = (.440, .395, .560)
SKIN_WARM = (.540, .345, .470)
SKIN_DARK = (.290, .235, .400)
CLOTH = (.700, .610, .455)
ROSE = (.480, .135, .205)
PLUM = (.135, .052, .125)
INK = (.040, .062, .130)
FLUFF = (.105, .130, .215)
BONE = (.560, .470, .320)
AMBER = (.950, .420, .060)


def col(c, n):
    return np.tile(np.array(c, dtype=S.F), (n, 1))


def blend(c, d, m):
    return c + (np.asarray(d, dtype=S.F) - c) * np.clip(m, 0, 1)[:, None]


# ------------------------------------------------------------------ skin
def skin_colour(P, c=None):
    n = len(P)
    c = col(SKIN, n)
    c = blend(c, SKIN_WARM, .45 * sstep(-.1, .7, S.fbm(P, 9, 3, 3)))
    c = blend(c, SKIN_DARK, .22 * sstep(.15, .75, S.fbm(P, 16, 3, 9)))
    return c


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def head_skin(P):
    return H.skin(hs(P)) * S.F(HS)


def head_colour(P):
    Q = hs(P)
    A = S.absx(Q)
    c = skin_colour(P)
    e = H.p["eye_c"]
    c = blend(c, (.130, .050, .135), .80 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .006), (.044, .05, .040))))
    tip = np.array(H.p["nose"][-1])
    c = blend(c, (.430, .170, .235), .75 * sstep(.050, .010, S.ln(Q - tip.astype(S.F))))
    c = blend(c, (.430, .190, .260), .55 * sstep(.030, -.030, ell(A, (.136, .03, .0), (.030, .05, .065))))
    c = blend(c, (.420, .190, .260), .35 * sstep(.045, .0, ell(A, (.085, -.07, -.045), (.03, .04, .03))))
    lip = np.abs(H.mouth_d(Q)) 
    c = blend(c, (.330, .130, .205), .75 * sstep(.012, .003, lip) * (Q[:, 1] < -.06))
    c = blend(c, (.060, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))
    return c


def arm_skin(s):
    def f(P):
        Q = B.side(P, s)
        d = smin(B.arm(Q), B.hand(Q), .016)
        # only what the sleeve can reveal
        a = J["elbow.L"] + (J["wrist.L"] - J["elbow.L"]) * (.30 if s > 0 else .02)
        n = J["wrist.L"] - J["elbow.L"]
        return smax(d, -S.half(Q, a, n), .004)
    return f


def arm_colour(s):
    def f(P):
        Q = B.side(P, s)
        c = skin_colour(P)
        kn = np.zeros(len(P), dtype=S.F)
        for nme in B.digits:
            kn = np.maximum(kn, sstep(.020, .006, S.ln(Q - J[nme + "2.L"].astype(S.F))))
            kn = np.maximum(kn, .8 * sstep(.022, .006, S.ln(Q - J[nme + "1.L"].astype(S.F))))
        c = blend(c, (.400, .185, .270), .55 * kn)
        return blend(c, (.110, .070, .100), .85 * B.nails(Q))
    return f


def foot_skin(P):
    Q = S.mirror(P)
    d = smin(B.leg(Q), B.foot(Q), .012)
    return smax(d, Q[:, 2] - .225, .004)


def foot_colour(P):
    Q = S.mirror(P)
    c = skin_colour(P)
    c = blend(c, (.110, .075, .070), .6 * sstep(.030, .0, P[:, 2] + .008 * S.fbm(P, 40, 2)))
    return blend(c, (.130, .085, .110), .85 * B.toenails(Q))


# ------------------------------------------------------------------ pyjamas
def crease(phase, sharp=2.2):
    """0 on the billow, 1 in the pinch; wide soft pillows between narrow folds."""
    return np.exp(-(np.sin(phase * .5) * sharp) ** 2)


def sleeve(Q, s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
    end = b + (w - b) * (1.10 if s > 0 else .52)
    d = tube(Q, [a - (.05, 0, -.004), a, (a + b) / 2 + (.004, 0, -.006), b + (.004, .012, -.010), (b + end) / 2 + (0, .004, -.012), end],
             [.060, .066, .062, .062, .064, .073 if s > 0 else .070], sub=5)
    ang, t = tube_frame(Q, a, w)
    L = float(np.linalg.norm(w - a))
    # a few big folds wrap the inside of the elbow and stack above the cuff
    u = t / L
    wrap = .35 + .65 * sstep(-.5, .8, np.sin(ang * (1 if s > 0 else -1) + .9 + 5 * u))
    amp = .0125 * np.exp(-((u - .47) / .17) ** 2) * wrap + (.0110 if s > 0 else .0070) * np.exp(-((u - (.90 if s > 0 else .62)) / .11) ** 2) * (1.25 - wrap)
    d = d + amp * crease(t * 118 + 1.5 * np.sin(ang + s) + 2.6 * S.noise(Q, 9, 5 + s)) - amp * .30
    ax = (end - b) / np.linalg.norm(end - b)
    rag = .006 * S.noise(Q, 55, 8) if s < 0 else .0015 * S.noise(Q, 30, 8)
    d = smax(d, S.half(Q, end, ax) + rag, .004)
    inner = cap(Q, end - ax * .050, end + ax * .04, .046, .063)
    d = smax(d, -inner, .004)
    if s > 0:   # rolled seam
        ang2, t2 = tube_frame(Q, end - ax * .013, end)
        d = d - .0050 * np.exp(-((t2 - .004) / .010) ** 2)
    return d


def placket(P):
    """x of the front opening; crooked because it is buttoned one hole off."""
    z = P[:, 2]
    return .002 + .040 * (z - .52) / .15 + .007 * np.sin(z * 34)


def torso_vol(P):
    d = ell(P, (0, .026, .615), (.130, .100, .105))
    d = smin(d, ell(P, (0, -.022, .490), (.158, .150, .112)), .055)
    d = smin(d, ell(P, (0, .008, .405), (.160, .138, .080)), .055)
    return smin(d, tube(P, [(-.110, .022, .662), (0, .042, .690), (.110, .022, .662)], [.050, .066, .050]), .035)


def jacket(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = torso_vol(P)
    th = np.arctan2(x, -(y - .01))
    low = sstep(.50, .37, z)
    front = sstep(-.02, -.09, y)
    px = placket(P)
    # hem hangs in a few heavy pleats; the wrong buttons drag folds across the belly
    d = d + low * .0135 * crease(th * 7 + 1.6 * S.noise(P, (7, 7, 3), 2) + .6, 1.9) - low * .004
    drag = crease((z - .52) * 82 + (x - px) * 62 * np.sign(x - px) + 1.6 * S.noise(P, 8, 7), 2.4)
    d = d + .0080 * front * drag * np.exp(-((x - px) / .070) ** 2) * sstep(.655, .60, z) * sstep(.40, .44, z)
    back = sstep(.02, .08, y)
    d = d + .0090 * back * crease(z * 78 + 3.2 * np.abs(x) * 9 + 1.5 * S.noise(P, 7, 4), 2.2) * sstep(.66, .60, z) * sstep(.40, .46, z)
    for s in (1, -1):
        Q = B.side(P, s)
        d = smin(d, S.culled(Q, (.04, -.10, .30), (.42, .14, .75), .05, lambda K, s=s: sleeve(K, s)), .024)
        # armpit pinch
        d = d + .0070 * np.exp(-(S.ln(Q - S.V(.128, -.045, .600)) / .030) ** 2) * crease((Q[:, 0] + Q[:, 2]) * 130, 1.8)
    step = sstep(-.004, .004, x - px) * front
    d = d - .0075 * step + .0060 * front * np.exp(-((x - px) / .0050) ** 2)
    hem = .352 + .040 * sstep(-.02, .02, x - px) * front - .012 * np.sin(th * 2 + .6) + .005 * np.sin(th * 7 + 1)
    gap = front * sstep(.445, .365, z) * .034
    d = smax(d, gap - np.abs(x - px + .010), .007)
    d = smax(d, hem - z, .005)
    d = d - .0050 * np.exp(-((z - hem - .014) / .0095) ** 2)
    # hollow under the hem and at the neck
    d = smax(d, -smax(torso_vol(P) + .012, z - .410, .02), .005)
    d = smax(d, -ell(P, (0, -.014, .712), (.076, .082, .056)), .010)
    # collar: two thick leaves, one flipped up
    for s in (1, -1):
        lift = .022 if s < 0 else .0
        leaf = tube(P, [(s * .018, -.108, .618), (s * .066, -.098, .660 + lift * .6), (s * .104, -.030, .700 + lift), (s * .086, .056, .728), (0, .098, .734)], [.014, .023, .026, .026, .025])
        d = smin(d, leaf + .003 * S.noise(P, 26, 3), .007)
    pk = rbox(P, (.086, -.108, .548), (.036, .026, .037), .008, S.rot(12, 10, 32))
    return smin(d, smax(pk, torso_vol(P) - .013, .004), .004)


def cloth_colour(P, stripe, a=CLOTH, b=ROSE, w=.42, seed=1):
    c = col(a, len(P))
    f = np.abs((stripe + .06 * S.noise(P, 12, seed)) % 1.0 - .5) * 2
    c = blend(c, b, sstep(w + .07, w - .07, f) * (.88 + .12 * S.noise(P, 60, 4)))
    c = c * (1 + .12 * S.fbm(P, 6, 2, 11))[:, None]
    return blend(c, (.170, .110, .095), .15 * sstep(.35, .85, S.fbm(P, 9, 2, 21)))


def jacket_colour(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    th = np.arctan2(x, -(y - .01))
    st = th * 11 / (2 * np.pi) + .5 * (x > placket(P)) * (y < 0)
    body = torso_vol(P)
    for s in (1, -1):
        Q = B.side(P, s)
        ang, t = tube_frame(Q, J["shoulder.L"], J["wrist.L"])
        arm = (cap(Q, J["shoulder.L"], J["elbow.L"], .058) < body) | (cap(Q, J["elbow.L"], J["wrist.L"], .058) < body)
        st = np.where(arm, ang * 5 / (2 * np.pi) + .2, st)
    c = cloth_colour(P, st)
    hem = sstep(.400, .360, z)
    c = blend(c, (.120, .085, .080), .22 * hem * sstep(-.3, .5, S.fbm(P, 18, 2, 5)))
    nk = np.minimum(*[tube(P, [(s * .018, -.108, .618), (s * .066, -.098, .660 + (.013 if s < 0 else 0)), (s * .104, -.030, .700 + (.022 if s < 0 else 0)), (s * .086, .056, .728), (0, .098, .734)], [.014, .023, .026, .026, .025]) for s in (1, -1)])
    return blend(c, np.array(ROSE) * .92, sstep(.007, .002, nk))


def buttons(P):
    d = np.full(len(P), 1., dtype=S.F)
    for i, z in enumerate((.592, .530, .466, .408)):
        z = np.float32(z)
        x = float(placket(np.array([[0, 0, z]], dtype=S.F))[0]) + .024
        ys = np.linspace(-.20, 0, 201)
        q = np.column_stack([np.full(201, x), ys, np.full(201, z)]).astype(S.F)
        y = float(ys[np.argmax(torso_vol(q) < .007)])
        R = S.rot(-18 + 14 * i, 0, 8)
        L = S.local(P, (x, y - .003, z), R)
        r = np.hypot(L[:, 0], L[:, 2])
        b = smax(r - .0210, np.abs(L[:, 1]) - .0075, .005)
        b = smax(b, -(np.hypot(r - .0095, L[:, 1] + .0085) - .0050), .003)
        d = np.minimum(d, b)
    return d


def trousers(P):
    z = P[:, 2]
    d = ell(P, (0, .018, .385), (.134, .112, .075))
    for s in (1, -1):
        Q = B.side(P, s)
        h, k, a = J["hip.L"], J["knee.L"], J["ankle.L"]
        if s > 0:   # long leg, sagging on the slipper
            pts = [h + (0, 0, .02), (h + k) / 2, k + (.002, -.006, 0), (k + a) / 2 + (.004, 0, 0), a + (.004, -.004, .010)]
            r = [.084, .080, .076, .080, .090]
        else:       # torn below the knee
            pts = [h + (0, 0, .02), (h + k) / 2, k + (.002, -.006, 0), k + (.004, 0, -.050)]
            r = [.084, .080, .076, .082]
        g = tube(Q, pts, r, sub=5)
        th = np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1]))
        amp = .0100 * np.exp(-((z - .225) / .045) ** 2) + (.0165 * sstep(.175, .085, z) if s > 0 else 0)
        g = g + amp * crease(z * 112 + 1.5 * np.sin(th + s) + 2.4 * S.noise(Q, 8, 12 + s)) - amp * .35
        if s > 0:
            cut = .056 + .012 * np.sin(th + 2.2) - z
            inner = cap(Q, a + (.002, 0, -.05), a + (.002, 0, .035), .076, .060)
        else:
            cut = .160 + .020 * np.sin(th * 3 + .7) + .012 * S.noise(Q, 26, 6) - z
            inner = cap(Q, k + (.004, 0, -.12), k + (.004, 0, -.015), .072, .058)
        g = smax(smax(g, cut, .005), -inner, .005)
        d = smin(d, g, .020)
    return smax(d, z - .425, .01)


def trousers_colour(P):
    st = np.zeros(len(P), dtype=S.F)
    for s in (1, -1):
        Q = B.side(P, s)
        th = np.arctan2(Q[:, 0] - .085, -(Q[:, 1] - .005))
        st = np.where(Q[:, 0] > 0, th * 6 / (2 * np.pi) + .25, st)
    c = cloth_colour(P, st, seed=3)
    return blend(c, (.100, .070, .065), .35 * sstep(.11, .05, P[:, 2] + .03 * S.fbm(P, 20, 2, 2)))


# ------------------------------------------------------------------ slipper with one tired rabbit
SX, SY = J["ankle.L"][0], J["ankle.L"][1]


def slip(P):
    return (P - S.V(SX, SY, 0)) / S.F(1.34) + S.V(SX, SY, 0)


def slipper(P):
    P = slip(P)
    c = np.array([SX + .004, SY - .058, .044])
    d = ell(P, c, (.062, .100, .044))
    d = smin(d, ell(P, c + (.002, -.052, .010), (.058, .054, .046)), .02)
    d = smin(d, ball(P, c + (0, -.104, .006), .018), .012)
    # ears: one stands, one is bent
    d = smin(d, tube(P, [c + (-.026, -.046, .036), c + (-.036, -.044, .084), c + (-.040, -.030, .138)], [.020, .029, .018]), .008)
    d = smin(d, tube(P, [c + (.028, -.046, .036), c + (.046, -.046, .080), c + (.076, -.058, .098), c + (.100, -.080, .066)], [.020, .027, .027, .017]), .008)
    d = smin(d, tube(S.absx(P - (c * (1, 0, 0)).astype(S.F)), [(.0, c[1] - .098, c[2] - .004), (.020, c[1] - .094, c[2] - .012)], [.016, .017]), .006)   # cheeks
    fur = .0030 * S.fbm(P, 34, 2, 6)
    d = d - fur
    d = smax(d, -cap(P, (SX, SY - .004, .060), (SX, SY + .0, .15), .040, .048), .010)
    return smax(d, .001 - P[:, 2], .008) * S.F(1.34)


def slipper_colour(P):
    P = slip(P)
    c = col(FLUFF, len(P)) * (1.25 + .22 * S.fbm(P, 30, 2, 6))[:, None]
    k = np.array([SX + .004, SY - .058, .044])
    c = blend(c, (.420, .190, .220), sstep(.022, .012, S.ln(P - (k + (0, -.106, .008)).astype(S.F))))
    c = blend(c, (.340, .150, .180), .8 * sstep(.012, .004, tube(P, [k + (-.036, -.072, .064), k + (-.041, -.058, .118)], [.009, .006])))
    return blend(c, (.070, .055, .055), .7 * sstep(.022, .004, P[:, 2]))


def slipper_eyes(P):
    P = slip(P)
    k = np.array([SX + .004, SY - .058, .044])
    a = ball(P, k + (-.026, -.086, .032), .0125)
    b = ball(P, k + (.028, -.084, .032), .0125)
    return np.minimum(a, b) * S.F(1.34)


# ------------------------------------------------------------------ nightcap
# the tail hangs on his left, the side the battle camera sees
CAP = [(0, .020, .120), (-.004, .036, .185), (.030, .046, .240), (.092, .050, .262), (.152, .046, .222), (.184, .036, .155), (.194, .026, .092)]
CAP_R = [.112, .098, .076, .056, .042, .031, .020]
POM = np.array([.197, .020, .058])


def cap_plane(Q):
    return Q[:, 2] - .098 + .34 * (Q[:, 1] - .02) + .10 * Q[:, 0]


def nightcap(P):
    Q = hs(P)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    h = cap_plane(Q)
    body, t = tube(Q, CAP, CAP_R, sub=5, want_t=True)
    d = smin(sk - .010, body, .03)
    folds = np.sin(t * 46 + 2.0 * S.noise(Q, 12, 3)) * sstep(.10, .30, t) * sstep(1.0, .8, t)
    d = d - .0050 * folds - .0022 * S.fbm(Q, 22, 2, 9)
    d = smax(d, -h, .004)
    brim = smax(sk - .024 - .0025 * S.noise(Q, 26, 2), np.abs(h - .004) - .022, .016)
    d = smin(d, brim, .005)
    return smax(d, -(sk - .004), .003) * S.F(HS)


def nightcap_colour(P):
    Q = hs(P)
    _, t = tube(Q, CAP, CAP_R, sub=5, want_t=True)
    c = cloth_colour(P, t * 5.0 + .1, a=ROSE, b=PLUM, w=.38, seed=5)
    brim = sstep(.030, .022, cap_plane(Q))
    return blend(c, np.array(INK) * 1.9, brim * (.9 + .1 * S.noise(P, 40, 3)))


def pompom(P):
    Q = hs(P) - POM.astype(S.F)
    n = Q / np.maximum(S.ln(Q), 1e-6)[:, None]
    return (S.ln(Q) - .043 - .0065 * S.fbm(n, 4.5, 2, 4) - .0015 * S.noise(n, 14, 5)) * S.F(HS)


# ------------------------------------------------------------------ face pieces
TEETH = [(-.026, 1, .019, .015, 4), (.030, 1, .016, .011, -7), (.004, 1, .017, .009, 2)]


def flat(c, amp=.10, fr=30):
    return lambda P: col(c, len(P)) * (1 + amp * S.fbm(P, fr, 2, 2))[:, None]


def eye_colour(s):
    def f(P):
        Q = hs(P) - H.eye[s]
        n = Q / np.maximum(S.ln(Q), 1e-6)[:, None]
        look = S.V(-.05 * s, -1, -.10)
        a = np.arccos(np.clip(n @ (look / np.linalg.norm(look)), -1, 1))
        ray = .5 + .5 * S.noise(np.column_stack([np.arctan2(n[:, 0], n[:, 2]) * 5, a * 2, a * 0]), 1.6, 3)
        c = col(AMBER, len(P)) * (.55 + .55 * ray)[:, None]
        c = blend(c, (1.0, .72, .20), .7 * sstep(.62, .25, a))
        c = blend(c, (.230, .050, .020), sstep(.62, 1.05, a))
        return blend(c, (.020, .006, .012), sstep(.30, .24, a))
    return f


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def lid_pose(s, deg, upper=True):
    c = H.eye[s]
    R = S.rot(deg, 0, 0)
    return lambda P: H.lid((hs(P) - c) @ R + c, s, upper) * S.F(HS)


def box(c, r):
    c = np.asarray(c, dtype=float)
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return c - r, c + r


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


# ================================================================== star parts (ART.md section 5): he brings the whole bed, piece by piece.
# 2 a pillow over the left hand like a mitten (the side the battle camera sees) | 3 headboard on the back | 4 second pillow, lit lampshade | 5 bedposts for fists, wears the four-poster
def fist_loc(P, s):
    return S.local(B.side(P, s), J["wrist.L"], B.hand_R)              # thumb side, palm normal, finger direction


def pillow_out(L):
    """Outline seen from above: a square with ears."""
    u, w = np.abs(L[:, 0]) / .186, np.abs(L[:, 2] - .205) / .240
    return ((u ** 3.4 + w ** 3.4) ** (1 / 3.4) - 1) * .19 - .030 * np.clip(u * w - .62, 0, 1)


def pillow(s):
    def f(P):
        L = fist_loc(P, s)
        e = pillow_out(L)
        th = .026 + .104 * np.sqrt(np.clip(-e / .19, 0, 1))
        ang = np.arctan2(L[:, 0], L[:, 2] - .205)
        n = L[:, 1] - .012
        d = smax(np.abs(n) - th + .0100 * crease(ang * 11 + 2.2 * S.noise(P, 8, 5 + s), 1.8) * sstep(-.13, -.02, e), e, .020)
        d = smin(d, np.hypot(e + .004, n) - .0145, .006)                                  # piping
        neck = tube(L, [(0, .010, .020), (0, .004, -.030), (0, 0, -.066)], [.110, .078, .088])      # ruffled mouth of the case
        neck = neck + .0090 * np.sin(np.arctan2(L[:, 0], L[:, 1]) * 9) * sstep(-.030, -.060, L[:, 2])
        neck = smax(neck, -.066 - L[:, 2], .006)
        d = smin(d, neck, .030)
        return smax(d, -cap(L, (0, 0, -.12), (0, 0, -.030), .062, .050), .006)
    return f


def pillow_colour(s):
    def f(P):
        L = fist_loc(P, s)
        e = pillow_out(L)
        if s > 0:         # mattress ticking
            m = np.maximum(sstep(.30, .22, np.abs((L[:, 0] / .062) % 1 - .5) * 2), .8 * sstep(.10, .05, np.abs((L[:, 0] / .062 + .30) % 1 - .5) * 2))
            c = cloth_colour(P, P[:, 0] * 0, a=np.array(CLOTH) * 1.08, b=CLOTH, seed=7)
            c = blend(c, np.array(INK) * 2.0, .92 * m)
        else:             # rose with a sleepy moon
            c = cloth_colour(P, P[:, 0] * 0, a=np.array(ROSE) * 1.15, b=np.array(ROSE) * 1.15, seed=9)
            q = np.maximum(np.hypot(L[:, 0], L[:, 2] - .22) - .088, .076 - np.hypot(L[:, 0] - .046, L[:, 2] - .245))
            c = blend(c, np.array(CLOTH) * 1.1, sstep(.004, -.004, q))
        c = blend(c, np.array(ROSE) * .95 if s > 0 else np.array(PLUM) * 1.6, sstep(.0165, .0135, np.hypot(e + .004, L[:, 1] - .012)))
        return blend(c, np.array(ROSE) * .95 if s > 0 else np.array(CLOTH), sstep(-.018, -.026, L[:, 2]))
    return f


def w_pillow(s):
    n = "L" if s > 0 else "R"

    def f(P):
        z = fist_loc(P, s)[:, 2]
        a, b = sstep(-.040, .010, z), sstep(.10, .24, z)
        return {"foarm." + n: 1 - a, "hand." + n: a - np.minimum(a, b), "pil." + n: np.minimum(a, b)}
    return f


# ---- headboard, strapped on crooked so that it also shows from the side
HB_C, HB_R = np.array([.030, .205, .760]), S.rot(-7, 5, 36)


def board_loc(P):
    return S.local(P, HB_C, HB_R)


SASH = [(.158 * np.cos(a), .020 + .150 * np.sin(a), .545 + .030 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 15)]


def sash(P):
    """A knotted sheet round the ribs holds the board; the knot sits on his chest."""
    d = tube(P, SASH, [.0225] * 15, sub=3) + .0035 * np.sin(np.arctan2(P[:, 0], P[:, 1]) * 24 + P[:, 2] * 120)
    d = smin(d, ell(P, (.030, -.150, .520), (.036, .028, .030)), .008)
    d = smin(d, tube(P, [(.040, -.160, .515), (.075, -.178, .470), (.082, -.178, .415)], [.020, .024, .014]), .008)
    return smin(d, tube(P, [(.022, -.160, .512), (.000, -.182, .465), (.012, -.184, .420)], [.020, .023, .014]), .008)


def board(P):
    L = board_loc(P)
    x, y, z = np.abs(L[:, 0]), L[:, 1], L[:, 2]
    top = .235 + .130 * np.sqrt(np.clip(1 - (L[:, 0] / .245) ** 2, 0, 1))
    e = np.maximum(np.maximum(x - .235, -.350 - z), z - top)
    d = smax(e, np.abs(y) - .0230, .008)
    q = np.maximum(np.hypot(L[:, 0] + .010, z - .135) - .108, .094 - np.hypot(L[:, 0] - .044, z - .165))
    d = smax(d, -q, .006)                                                       # carved moon, cut right through
    d = smin(d, smax(np.abs(e + .020) - .022, np.abs(y) - .034, .008), .005)
    A = np.stack([x, y, z], 1)
    post = tube(A, [(.250, 0, -.420), (.250, 0, -.20), (.250, 0, .05), (.250, 0, .300)], [.030, .036, .030, .034])
    d = smin(d, post, .006)
    d = np.minimum(d, ball(A, (.250, 0, .372), .066))
    return np.minimum(d, sash(P))


def board_colour(P):
    L = board_loc(P)
    x, y, z = np.abs(L[:, 0]), L[:, 1], L[:, 2]
    g = .5 + .5 * np.sin(z * 60 + 2.6 * S.noise(P, (4, 14, 14), 2))
    c = col((.400, .185, .125), len(P)) * (.95 + .32 * g + .18 * S.fbm(P, 6, 2, 5))[:, None]
    c = blend(c, (.620, .400, .260), .55 * sstep(.05, .30, z) * sstep(.028, .034, np.abs(y)))
    c = blend(c, (.850, .520, .180), sstep(.072, .067, S.ln(np.stack([x - .250, y, z - .372], 1))))          # brass balls
    return blend(c, np.array(INK) * 2.1, sstep(.006, .001, sash(P)))


# ---- lampshade
SH_R = S.rot(-9, 7, 0)


def shade_loc(P):
    L = S.local(hs(P), (.004, .030, .120), SH_R)
    return L, np.hypot(L[:, 0], L[:, 1]), np.arctan2(L[:, 0], -L[:, 1])


def shade(P):
    L, r, th = shade_loc(P)
    z = L[:, 2]
    prof = .218 - .108 * np.clip(z / .235, -.1, 1.1) ** .85 if False else .218 - .46 * np.clip(z, -.02, .26)
    d = smax((r - prof + .0055 * np.cos(th * 16)) * .9, np.maximum(-z, z - .235), .006)
    for z0 in (.004, .232):
        d = smin(d, np.hypot(r - (.218 - .46 * z0), z - z0) - .0135, .004)
    d = smin(d, cap(L, (0, 0, .235), (0, 0, .262), .014), .006)
    d = np.minimum(d, ball(L, (0, 0, .282), .028))
    sk = ell(hs(P), H.p["cranium_c"], H.p["cranium"])
    return smax(d, -(sk - .004), .003) * S.F(HS)


def shade_colour(P):
    L, r, th = shade_loc(P)
    z = L[:, 2]
    c = blend(col((1.0, .640, .300), len(P)), (.900, .400, .190), sstep(.35, 1.0, np.abs(z - .10) / .13))
    c = blend(c, c * .72, .5 + .5 * np.cos(th * 16))
    q = np.hypot((th / (2 * np.pi) * 5) % 1 - .5, (z - .115) * 3.4)
    c = blend(c, (.760, .200, .230), .85 * sstep(.135, .105, q))
    trim = np.maximum(sstep(.018, .012, np.abs(z - .004)), sstep(.018, .012, np.abs(z - .232)))
    c = blend(c, np.array(ROSE) * .95, trim)
    return blend(c, (.850, .520, .180), sstep(.243, .248, z))


def shade_glow(P):
    L, r, th = shade_loc(P)
    z = L[:, 2]
    return shade_colour(P) * (.85 * sstep(.018, .040, z) * sstep(.222, .190, z) * (.62 + .38 * np.exp(-((z - .09) / .075) ** 2)))[:, None]


def chain_(P):
    Q = hs(P)
    d = np.full(len(P), 1., dtype=S.F)
    for k in range(5):
        d = smin(d, ball(Q, POM + (.004, .004, .050 + .0205 * k), .0125), .003)
    return d * S.F(HS)


# ---- bedposts lashed under the forearms: the open palm rests on the wood, the fist swings the brass ball
CLUB = [(0, .052, -.225), (0, .056, -.090), (0, .056, .070), (0, .050, .190), (0, .046, .275)]
BALL_C = np.array([0, .046, .365])


def club(s):
    def f(P):
        L = fist_loc(P, s)
        z = L[:, 2]
        d, t = tube(L, CLUB, [.036, .044, .040, .052, .040], sub=6, want_t=True)
        d = d + .0090 * np.exp(-((z - .255) / .016) ** 2) - .0170 * np.exp(-((z - .215) / .017) ** 2) - .0130 * np.exp(-((z + .185) / .015) ** 2) - .0150 * np.exp(-((z - .290) / .014) ** 2)
        d = smin(d, ball(L, BALL_C, .090), .012)
        for z0, a, b in ((-.105, .062, .064), (.060, .106, .066)):                # sheet strips round arm and wood
            q = np.hypot(L[:, 0] / a, (L[:, 1] - .018) / b)
            d = smin(d, smax(np.abs(q - 1) * min(a, b) - .0095, np.abs(z - z0 + .10 * L[:, 0]) - .026, .006), .004)
        return d
    return f


def club_colour(s):
    def f(P):
        L = fist_loc(P, s)
        z = L[:, 2]
        g = .5 + .5 * np.sin(np.arctan2(L[:, 0], L[:, 1] - .05) * 6 + 2.4 * S.noise(P, 14, 2))
        c = col((.400, .185, .125), len(P)) * (1.0 + .30 * g)[:, None]
        c = blend(c, (.640, .400, .250), .7 * np.maximum(np.exp(-((z - .215) / .020) ** 2), np.exp(-((z + .185) / .018) ** 2)))
        c = blend(c, (.850, .520, .180), sstep(.095, .091, S.ln(L - BALL_C.astype(S.F))))
        w = np.zeros(len(P), dtype=S.F)
        for z0, a, b in ((-.105, .062, .064), (.060, .106, .066)):
            q = np.hypot(L[:, 0] / a, (L[:, 1] - .018) / b)
            w = np.maximum(w, sstep(.032, .026, np.abs(z - z0 + .10 * L[:, 0])) * (np.abs(q - 1) * min(a, b) < .016))
        return blend(c, np.array(CLOTH) * .95, w)
    return f


# ---- the four-poster, worn like a hobby horse: he stands in a hole in the mattress
# No roof any more (2026-12-26): the canopy boxed him in and the 5 star silhouette read as a block.
# The posts stop at his shoulders, so head and lampshade rise out of the bed; only the tied curtains stay.
BX, BY, BC = .288, .292, .010                    # half sizes to the posts, centre in y
MZ, CZ = .470, 1.350                             # mattress height; CZ only marks the old valance in the colour code
PZ = 1.020                                       # top of the posts


def bed_loc(P):
    return np.stack([np.abs(P[:, 0]), np.abs(P[:, 1] - BC), P[:, 2]], 1)


def bed(P):
    A = bed_loc(P)
    x, y, z = P[:, 0], P[:, 1] - BC, P[:, 2]
    puff = .012 * np.cos(x * 34) * np.cos(y * 34)
    m = rbox(P, (0, BC, MZ), (BX - .004, BY - .004, .058), .045) - puff * (z > MZ)
    # quilt hanging over both sides and the foot end
    out = np.maximum(A[:, 0] - BX, A[:, 1] - BY)
    hem = .315 + .018 * np.sin(x * 31 + 1) + .018 * np.sin(y * 27 + 2) + .010 * S.noise(P, 14, 3)
    th = np.arctan2(y, x)
    q = smax(np.abs(out - .016 + .0110 * crease(th * 26 + 1.6 * S.noise(P, 6, 5), 1.6) * sstep(MZ, .36, z)) - .0130, np.maximum(z - MZ - .040, hem - z), .008)
    d = smin(m, q, .022)
    hole = np.hypot(x / .205, (y + .012) / .192) - 1
    d = smax(d, -hole * .19, .020)
    # four turned posts with feet and brass knobs
    post = cap(A, (BX, BY, .235), (BX, BY, PZ + .040), .0275)
    for z0, h in ((.560, .015), (.760, .012), (.900, .014), (.275, .014)):
        post = post - h * np.exp(-((z - z0) / .020) ** 2)
    d = smin(d, post, .006)
    d = np.minimum(d, ball(A, (BX, BY, PZ + .092), .052))
    # headboard behind him
    top = .860 + .120 * np.sqrt(np.clip(1 - (x / BX) ** 2, 0, 1))
    hb = smax(np.maximum(np.abs(x) - BX, np.maximum(.46 - z, z - top)), np.abs(y - BY) - .020, .008)
    hb = smax(hb, -np.maximum(np.hypot(x + .010, z - .765) - .090, .078 - np.hypot(x - .036, z - .790)), .006)
    return smin(d, hb, .006)


def bed_colour(P):
    A = bed_loc(P)
    x, y, z = P[:, 0], P[:, 1] - BC, P[:, 2]
    g = .5 + .5 * np.sin(z * 60 + 2.6 * S.noise(P, (14, 14, 4), 2))
    wood = col((.400, .185, .125), len(P)) * (.95 + .32 * g)[:, None]
    wood = blend(wood, (.850, .520, .180), sstep(PZ + .036, PZ + .042, z) * (np.hypot(A[:, 0] - BX, A[:, 1] - BY) < .060))
    # patchwork quilt
    along = np.where(A[:, 0] - BX > A[:, 1] - BY, y, x)
    i, k = np.floor(along / .110 + 50), np.floor(np.where(z > MZ + .035, np.minimum(A[:, 0], A[:, 1]), z) / .100 + 50)
    pick = (S._hash(i.astype(np.int64), k.astype(np.int64), (x > 0).astype(np.int64), 3) * .5 + .5) * 3.999
    pal = np.array([np.array(CLOTH) * 1.0, np.array(ROSE) * 1.05, np.array(INK) * 2.2, (.420, .330, .520)], dtype=S.F)
    quilt = pal[pick.astype(int)] * (1 + .12 * S.fbm(P, 7, 2, 4))[:, None]
    seam = np.minimum(np.abs((along / .110) % 1 - .5), 1)
    quilt = blend(quilt, np.array(PLUM), .55 * sstep(.44, .49, seam))
    is_wood = (np.hypot(A[:, 0] - BX, A[:, 1] - BY) < .050) | ((np.abs(y - BY) < .030) & (z > MZ + .050))
    return np.where(is_wood[:, None], wood, quilt)


def canopy(P):
    z = P[:, 2]
    d = np.full(len(P), 1., dtype=S.F)
    # curtains only: gathered at the rear posts under the knobs, tied once, the ends fly
    for s in (1, -1):
        Q = B.side(P, s)
        c = [(BX + .010, BC + BY - .020, PZ + .010), (BX + .022, BC + BY - .010, .960), (BX + .010, BC + BY + .010, .860), (BX + .030, BC + BY + .030, .720), (BX + .020, BC + BY + .045, .560)]
        t = tube(Q, c, [.040, .060, .032, .068, .090], sub=6)
        a = np.arctan2(Q[:, 0] - BX - .02, Q[:, 1] - BC - BY)
        t = t + .0140 * crease(a * 7 + z * 8 + 1.6 * S.noise(P, 6, 8 + s), 1.6)
        t = smax(t, .575 + .030 * np.sin(a * 3) - z, .008)
        d = smin(d, t, .010)
    return d


def canopy_colour(P):
    A = bed_loc(P)
    x, y, z = P[:, 0], P[:, 1] - BC, P[:, 2]
    along = np.where(A[:, 0] - BX > A[:, 1] - BY, y, x)
    c = cloth_colour(P, np.where(z > CZ - .14, along / .110 + .5, np.arctan2(A[:, 0] - BX - .02, y - BY) * 5 / (2 * np.pi)), a=np.array(CLOTH) * 1.02, b=np.array(ROSE) * 1.05, w=.50, seed=11)
    c = blend(c, np.array(INK) * 2.2, .9 * sstep(CZ - .095, CZ - .105, z + .034 * np.abs(np.cos(along * np.pi / .110))) * (z > CZ - .16) * (np.maximum(A[:, 0] - BX, A[:, 1] - BY) > .0))
    return blend(c, np.array(INK) * 2.2, sstep(.030, .022, np.abs(z - .860)))


def w_canopy(P):
    m = .92 * sstep(.98, .72, P[:, 2])
    l = P[:, 0] > 0
    return {"bed": 1 - m, "curt.L": m * l, "curt.R": m * ~l}


def ch_half(c, axis, n0=0.0):
    return lambda P, N: (N[:, axis] > n0).astype(int)


def ch_pillow(s):
    return lambda P, N: ((N * (s, 1, 1)) @ B.hand_R[:, 1] > 0).astype(int)


def ch_bed(P, N):
    k = np.abs(N[:, 0]) > np.abs(N[:, 1])
    side = np.where(k, (N[:, 0] > 0).astype(int), 2 + (N[:, 1] > 0))
    return np.where(N[:, 2] > .72, 4, np.where(N[:, 2] < -.72, 5, side))


# ------------------------------------------------------------------ stitches: the only glowing lines on him
THREAD = (.330, .235, .420)
_memo = {}


def seams(tag, f, lines):
    """Memoised stitch masks for all curves of one part. Curves are seated on the surface first."""
    def run(P):
        key = (tag, len(P), float(P[0, 0]), float(P[-1, 2]), float(P[len(P) // 2, 1]))
        if _memo.get("key") != key:
            N = np.zeros_like(P)
            g = np.zeros(len(P), dtype=S.F)
            h = np.zeros(len(P), dtype=S.F)
            for pts in lines:
                c = S.project(f, S.spline(np.asarray(pts, float), 6).astype(S.F), 8, limit=.03)
                near = np.all((P > c.min(0) - .04) & (P < c.max(0) + .04), axis=1)
                if not near.any():
                    continue
                N[near] = S.normals(f, P[near], .004)
                a, b = stitch(P, N, c, sub=2)
                g, h = np.maximum(g, a), np.maximum(h, b)
            _memo.update(key=key, val=(g, h))
        return _memo["val"]
    return run


HEAD_SEAM = seams("head", head_skin, [
    [O + np.array(q) * HS for q in ((.112, -.070, -.030), (.130, -.030, -.050), (.142, .020, -.082), (.118, .075, -.100))],
    [O + np.array(q) * HS for q in ((-.020, -.115, .100), (-.050, -.104, .092), (-.084, -.082, .078))]])
W0, W1 = J["elbow.R"], J["wrist.R"]
_ax = (W1 - W0) / np.linalg.norm(W1 - W0)
_u = np.cross(_ax, (0, 1, 0)); _u /= np.linalg.norm(_u)
_w = np.cross(_ax, _u)
ARM_SEAM = seams("armR", arm_skin(-1), [[W0 + (W1 - W0) * .80 + .042 * (np.cos(a) * _u + np.sin(a) * _w) for a in np.linspace(-.3, 2 * np.pi - .5, 10)]])
JACKET_SEAM = seams("jacket", jacket, [
    [(.058, -.180, .585), (.062, -.180, .520), (.094, -.170, .505), (.122, -.140, .520), (.128, -.120, .580)],
    [(-.150, .070, .560), (-.168, .060, .480), (-.172, .050, .400)]])
KNEE = J["knee.R"]
TROUSER_SEAM = seams("trousers", trousers, [[KNEE + np.array(q) for q in ((-.045, -.09, .060), (.040, -.09, .066), (.050, -.09, .005), (-.038, -.09, -.004), (-.047, -.09, .050))]])


def sewn(colour, seam, patch=None):
    def f(P):
        g, h = seam(P)
        c = colour(P)
        if patch is not None:
            c = blend(c, patch[1](P), patch[0](P))
        c = blend(c, (.060, .030, .060), .75 * g)
        return blend(c, THREAD, h)
    return f


def sewn_bump(seam):
    def f(P):
        g, h = seam(P)
        return .0026 * h - .0022 * g
    return f


def sewn_glow(seam):
    return lambda P: np.array(THREAD, dtype=S.F)[None] * (.9 * seam(P)[1])[:, None]


def knee_patch(P):
    Q = P - KNEE.astype(S.F)
    m = np.maximum(np.abs(Q[:, 0] + .001) - .046, np.abs(Q[:, 2] - .031 - .05 * Q[:, 0]) - .034)
    return sstep(.003, -.003, m) * (Q[:, 1] < 0)


def knee_cloth(P):
    dots = np.hypot((P[:, 0] * 38) % 1 - .5, (P[:, 2] * 38) % 1 - .5)
    return blend(col(np.array(INK) * 1.7, len(P)), CLOTH, sstep(.24, .16, dots))


def GRADIENT(P):
    """Bright cap, dark feet: about 16 L* from top to bottom."""
    return mix(.80, 1.12, sstep(.02, .95, P[:, 2]))


# ------------------------------------------------------------------ skeleton weights (Blender axes)
def w_head(P):
    Q = hs(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    u = np.abs(x) / H.p["mouth_w"]
    wd = .004 + .046 * sstep(.72, 1.45, u)
    jaw = sstep(-1, 1, (H.lipline(x) - z) / wd) * sstep(.045, -.045, y)
    zz = z + 1.25 * np.maximum(-y, 0)
    nk = sstep(-.085, -.150, zz)
    ch = sstep(-.150, -.215, zz) * .7
    jaw = jaw * (1 - nk)
    return {"jaw": jaw, "neck": nk * (1 - ch), "chest": nk * ch, "head": (1 - jaw) * (1 - nk)}


def w_arm(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        k = B.p["hand_s"]
        K = S.local(Q, J["wrist.L"], B.hand_R)
        out = chain(K[:, 2], [("foarm." + n, -9), ("hand." + n, .004)], .024)
        best = np.full(len(P), 9., dtype=S.F)
        who = np.full(len(P), -1)
        for i, d in enumerate(RG.DIGITS):
            a, b, c = B.digits[d]
            e = np.minimum(cap(K, a, b, .010 * k), cap(K, b, c, .010 * k))
            m = e < best
            best, who = np.where(m, e, best), np.where(m, i, who)
        for i, d in enumerate(RG.DIGITS):
            a, b, c = (np.asarray(q) for q in B.digits[d])
            m = (who == i)
            da, db = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
            w1 = sstep(-.008 * k, .009 * k, (K - a.astype(S.F)) @ da.astype(S.F)) * sstep(.010 * k, .003 * k, best) * m
            w2 = sstep(-.0065 * k, .0065 * k, (K - b.astype(S.F)) @ ((da + db) / 2).astype(S.F)) * w1
            for key in list(out):
                if key.startswith(("hand", "foarm")):
                    out[key] = out[key] * (1 - w1)
            out[d + "1." + n] = w1 - w2
            out[d + "2." + n] = w2
        return out
    return f


def w_torso(P):
    z = P[:, 2]
    out = chain(z, [("hips", -9), ("spine", .455), ("chest", .565)], [.05, .05, .05])
    nk = .55 * sstep(.690, .735, z) * sstep(.13, .08, np.hypot(P[:, 0], P[:, 1] - .01))
    out = {k: v * (1 - nk) for k, v in out.items()}
    out["neck"] = nk
    be = .75 * sstep(.030, -.050, ell(P, (0, -.065, .485), (.135, .115, .105)))
    out = {k: v * (1 - be) for k, v in out.items()}
    out["belly"] = be
    # the hem swings on four bones
    low = .85 * sstep(.430, .355, z)
    th = np.arctan2(P[:, 0], -(P[:, 1] - .01))
    q = {"hem.F": np.maximum(np.cos(th), 0) ** 2, "hem.B": np.maximum(-np.cos(th), 0) ** 2, "hem.L": np.maximum(np.sin(th), 0) ** 2, "hem.R": np.maximum(-np.sin(th), 0) ** 2}
    out = {k: v * (1 - low) for k, v in out.items()}
    out.update({k: v * low for k, v in q.items()})
    return out


def w_jacket(P):
    out = w_torso(P)
    for s, n in ((1, "L"), (-1, "R")):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        da = np.minimum(cap(Q, a, b, .060), cap(Q, b, w, .060))
        m = sstep(-.034, .030, torso_vol(Q) - da) * sstep(.060, .115, Q[:, 0] + .25 * (Q[:, 2] - .655))
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.034, .034, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        sh = sstep(-.030, .050, (Q - a.astype(S.F)) @ d1.astype(S.F))
        end = b + (w - b) * (1.10 if s > 0 else .52)
        cu = .75 * sstep(-.070, .004, (Q - end.astype(S.F)) @ d2.astype(S.F)) * el
        arm = {"clav." + n: (1 - sh), "uparm." + n: sh * (1 - el), "foarm." + n: sh * el * (1 - cu), "cuff." + n: sh * el * cu}
        out = blendw(out, arm, m)
    return out


BUTTON_Z = (.592, .530, .466, .408)


def w_buttons(P):
    # every button moves as one piece with the cloth under it
    i = np.argmin(np.abs(P[:, 2][:, None] - np.array(BUTTON_Z)[None]), 1)
    c = np.array([[float(placket(np.array([[0, 0, z]], dtype=S.F))[0]) + .024, -.17, z] for z in BUTTON_Z], dtype=S.F)
    return w_jacket(c[i])


def w_leg(P):
    out = {"hips": np.zeros(len(P), dtype=S.F)}
    lr = sstep(-.030, .030, P[:, 0])
    for s, n in ((1, "L"), (-1, "R")):
        side = lr if s > 0 else 1 - lr
        z = P[:, 2]
        w = chain(-z, [("hips", -9), ("thigh." + n, -.355), ("shin." + n, -.215)], [.05, .05, .042])
        for k, v in w.items():
            out[k] = out.get(k, 0) + v * side
    return out


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        z, y = Q[:, 2], Q[:, 1]
        sh = sstep(.075, .125, z)
        toe = sstep(-.066, -.108, y) * (1 - sh)
        out = {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - toe), "toe." + n: toe}
        if s < 0:
            up = sstep(.215 - .04, .215 + .04, z)
            out["thigh.R"] = out["shin.R"] * up
            out["shin.R"] = out["shin.R"] * (1 - up)
        return out
    return f


CAPJ = [np.array(CAP[i]) for i in (1, 3, 5)]


def w_cap(P):
    Q = hs(P)
    _, u = tube(Q, CAP, CAP_R, sub=5, want_t=True)
    return chain(u, [("head", -9), ("cap1", .22), ("cap2", .50), ("cap3", .80)], [.1, .13, .10, .09])


def w_tongue(P):
    m = sstep(-.098, -.122, hs(P)[:, 1])
    return {"jaw": 1 - m, "tongue": m}


def rig():
    from zkit.anim import Rig
    L = RG.humanoid(B, H, HS)
    h = lambda q: O + np.asarray(q, float) * HS
    tg = H.tongue_pts(out=.014, side=.018, drop=.016)
    L += [("belly", "spine", (0, -.02, .485)),
          ("cap1", "head", h(CAP[1])), ("cap2", "cap1", h(CAP[3])), ("cap3", "cap2", h(CAP[5])), ("tongue", "jaw", h(tg[2])),
          ("hem.F", "hips", (0, -.13, .435)), ("hem.B", "hips", (0, .11, .435)), ("hem.L", "hips", (.13, .01, .435)), ("hem.R", "hips", (-.13, .01, .435))]
    for s, n in ((1, "L"), (-1, "R")):
        a, b, w = J["shoulder." + n], J["elbow." + n], J["wrist." + n]
        L.append(("cuff." + n, "foarm." + n, b + (w - b) * (.62 if s > 0 else .12)))
        L.append(("pil." + n, "hand." + n, w + (B.hand_R @ np.array([0, .012, .150])) * (s, 1, 1)))
    L += [("bed", "hips", (0, BC, MZ)), ("curt.L", "bed", (BX + .02, BC + BY - .02, PZ)), ("curt.R", "bed", (-BX - .02, BC + BY - .02, PZ))]
    g = RG.gl
    sp = [dict(bones=["cap1", "cap2", "cap3"], tips=[g(h(CAP[3])), g(h(CAP[5])), g(h(POM))], k=.38, damp=.66, g=(0, -.0045, 0), limit=26),
          dict(bones=["tongue"], tips=[g(h(np.array(tg[3]) + (0, 0, -.02)))], k=.30, damp=.74, limit=40)]
    for k, q in (("hem.F", (0, -.15, .345)), ("hem.B", (0, .13, .345)), ("hem.L", (.155, .01, .345)), ("hem.R", (-.155, .01, .345))):
        sp.append(dict(bones=[k], tips=[g(q)], k=.34, damp=.70, limit=26))
    for s, n in ((1, "L"), (-1, "R")):
        b, w = J["elbow." + n], J["wrist." + n]
        sp.append(dict(bones=["pil." + n], tips=[g(w + (B.hand_R @ np.array([0, .012, .430])) * (s, 1, 1))], k=.34, damp=.72, limit=15))
        sp.append(dict(bones=["curt." + n], tips=[g((s * (BX + .02), BC + BY + .06, .60))], k=.12, damp=.86, limit=48))
        sp.append(dict(bones=["cuff." + n], tips=[g(b + (w - b) * (1.10 if s > 0 else .52))], k=.40, damp=.66, limit=18))
    return Rig(L, B, sp)


def attach():
    g = RG.gl
    return {"muzzle": ("head", tuple(g(O + np.array((0, -.16, -.08)) * HS))), "hand": ("hand.R", tuple(g(J["wrist.R"] + B.hand_R[:, 2] * (-1, 1, 1) * .12))),
            "head": ("head", tuple(g(O + np.array((0, .02, .26)) * HS))), "center": ("chest", tuple(g((0, -.02, .53)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import normal_anim
    return normal_anim.clips(R)


def ch_head(P, N):
    Q = hs(P)
    lab = np.where(Q[:, 1] < .005 + .25 * np.abs(Q[:, 0]), 0, 1)
    lab = np.where(np.abs(Q[:, 0]) > .118, np.where((Q[:, 1] > -.03) & (Q[:, 2] > -.075) & (Q[:, 2] < .08), 2 + (N[:, 1] > .1), lab), lab)
    return np.where((H.mouth_d(Q, .0005) < .0012) & (Q[:, 1] > H.p["mouth_y"] - .008), 4 + (Q[:, 2] < H.lipline(Q[:, 0])), lab)


def ch_hand(s):
    def f(P, N):
        M = N * (1, 1, 1) if s > 0 else N * (-1, 1, 1)
        return (M @ B.hand_R[:, 1] > .0).astype(int)
    return f


def ch_shell(c):
    return lambda P, N: (np.einsum("ij,ij->i", P - np.asarray(c), N) > 0).astype(int)


def ch_jacket(P, N):
    lab = (N[:, 1] > 0).astype(int)
    inner = torso_vol(P) < -.004
    for i, s in enumerate((1, -1)):
        Q = B.side(P, s)
        d = np.minimum(cap(Q, J["shoulder.L"], J["elbow.L"], .060), cap(Q, J["elbow.L"], J["wrist.L"], .060))
        arm = (d < torso_vol(P) - .012) & (Q[:, 0] > .10)
        lab = np.where(arm, 2 + 2 * i + (N[:, 1] > 0), lab)
    return np.where(inner & (P[:, 2] < .45), 6, lab)


def ch_sole(P, N):
    return (N[:, 2] < -.45).astype(int)


def ch_trousers(P, N):
    return (N[:, 1] > 0).astype(int) + 2 * (P[:, 0] > 0)


def parts():
    out = []
    lo, hi = hbox((0, -.005, .0), (.21, .22, .22))
    out.append(Part("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2900, w_head, .58, chart=ch_head, uvs={1: .6, 3: .6, 4: .45, 5: .45}, bump=sewn_bump(HEAD_SEAM), glow=sewn_glow(HEAD_SEAM), density=1.7))
    for s, n in ((1, "L"), (-1, "R")):
        w = J["wrist." + n]
        lo, hi = box(w + (s * .05, -.01, -.06), (.24, .23, .31))
        kw = dict(bump=sewn_bump(ARM_SEAM), glow=sewn_glow(ARM_SEAM)) if s < 0 else {}
        out.append(Part("arm." + n, arm_skin(s), sewn(arm_colour(s), ARM_SEAM) if s < 0 else arm_colour(s), lo, hi, 1100, w_arm(s), .58, chart=ch_hand(s), density=1.1, **kw))
        lo, hi = hbox(H.eye[s], .045)
        out.append(Part("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), eye_colour(s), lo, hi, 170, rigid("eye." + n), .22, uvs={1: .15}, mat="eyes", glow=lambda P, s=s: eye_colour(s)(P) ** 1.15, density=2.6, cavity=0))
        lo, hi = hbox(H.eye[s], .055)
        out.append(Part("lid." + n, lid_pose(s, 0), flat((.215, .110, .225)), lo, hi, 210, rigid("lid." + n), .58, step=.0030, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3}, density=.9))
        lo, hi = hbox((0, -.10, .08), (.16, .10, .06))
        out.append(Part("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.0165)), flat((.060, .040, .075)), lo, hi, 150, rigid("brow." + n), .9, step=.003, density=1.2))
    lo, hi = hbox((0, -.10, -.09), (.10, .09, .06))
    out.append(Part("teeth", in_head(lambda Q: H.teeth(Q, TEETH)), flat(BONE, .25), lo, hi, 130, rigid("head"), .4, step=.0024, density=1.2))
    lo, hi = hbox((0, -.07, -.11), (.08, .11, .06))
    out.append(Part("tongue", in_head(lambda Q: H.tongue(Q, out=.014, side=.018, drop=.016)), flat((.330, .075, .150)), lo, hi, 190, w_tongue, .42, step=.003, density=1.0))
    lo, hi = box(J["ankle.R"] + (0, -.06, .06), (.13, .20, .16))
    out.append(Part("foot", foot_skin, foot_colour, lo, hi, 560, w_foot(-1), .6, chart=ch_sole, uvs={1: .5}))
    out.append(Part("jacket", jacket, sewn(jacket_colour, JACKET_SEAM), (-.46, -.21, .30), (.46, .20, .80), 2450, w_jacket, .92, chart=ch_jacket, uvs={6: .3}, bump=sewn_bump(JACKET_SEAM), glow=sewn_glow(JACKET_SEAM)))
    out.append(Part("buttons", buttons, flat(np.array(INK) * 2.4), (-.07, -.22, .37), (.12, .0, .64), 260, w_buttons, .5, step=.003))
    out.append(Part("trousers", trousers, sewn(trousers_colour, TROUSER_SEAM, (knee_patch, knee_cloth)), (-.23, -.16, .02), (.23, .17, .45), 1150, w_leg, .92, chart=ch_trousers, bump=sewn_bump(TROUSER_SEAM), glow=sewn_glow(TROUSER_SEAM), density=.9))
    lo, hi = box((SX + .02, SY - .08, .13), (.18, .20, .15))
    out.append(Part("slipper", slipper, slipper_colour, lo, hi, 1150, w_foot(1), .95, chart=ch_sole, uvs={1: .4}))
    lo, hi = box((SX + .006, SY - .195, .102), (.08, .05, .05))
    out.append(Part("slipper_eyes", slipper_eyes, flat((.02, .015, .02)), lo, hi, 100, w_foot(1), .25, step=.003))
    lo, hi = hbox((.05, .03, .15), (.22, .20, .20))
    out.append(Part("nightcap", nightcap, nightcap_colour, lo, hi, 1200, w_cap, .92, density=.9, node="star1to3"))
    # five stars: the lamp stays at home, the cap is back and sticks out of the bed; its brim shines like the bed knobs
    out.append(Part("nightcap5", nightcap, nightcap_colour, lo, hi, 1200, w_cap, .92, density=.8, node="star5", glow=lambda P: np.array(AMBER, dtype=S.F)[None] * (.55 * sstep(.016, .008, np.abs(cap_plane(hs(P)) - .004)))[:, None]))
    lo, hi = hbox(POM, .062)
    out.append(Part("pompom", pompom, flat(np.array(FLUFF) * 1.6, .5, 60), lo, hi, 300, rigid("cap3"), .95, step=.003))
    # ---- stars
    st = lambda *a, **k: out.append(Part(*a, mat="tool", **k))
    for s, n, node in ((1, "L", "star2to4"), (-1, "R", "star4to4")):
        c = J["wrist." + n] + (B.hand_R @ np.array([0, .01, .19])) * (s, 1, 1)
        st("pillow." + n, pillow(s), pillow_colour(s), c - .33, c + .33, 640, w_pillow(s), .93, node=node, chart=ch_pillow(s), step=.0060)
        c = J["wrist." + n] + (B.hand_R @ np.array([0, .05, .14])) * (s, 1, 1)
        wc = lambda P, n=n, s=s: {"foarm." + n: 1 - sstep(-.045, .035, fist_loc(P, s)[:, 2]), "hand." + n: sstep(-.045, .035, fist_loc(P, s)[:, 2])}
        st("club." + n, club(s), club_colour(s), c - .40, c + .40, 460, wc, .55, lambda P, s=s: .6 * sstep(.095, .091, S.ln(fist_loc(P, s) - BALL_C.astype(S.F))), node="star5", chart=ch_pillow(s), step=.0055)
    lo, hi = np.minimum(HB_C - (.36, .30, .50), (-.21, -.22, .38)), HB_C + (.36, .30, .50)
    st("board", board, board_colour, lo, hi, 900, rigid("chest"), .72, node="star3to4", chart=lambda P, N: ((N @ HB_R)[:, 1] > 0).astype(int), step=.0060)
    lo, hi = hbox((.004, .04, .25), (.26, .26, .20))
    st("shade", shade, shade_colour, lo, hi, 560, rigid("head"), .80, node="star4to4", glow=shade_glow, step=.0050, cavity=.3)
    lo, hi = hbox(POM + (.004, .004, .092), (.03, .03, .075))
    st("chain", chain_, flat((.850, .520, .180), .1), lo, hi, 90, rigid("cap3"), .4, .5, node="star4to4", step=.0028)
    st("bed", bed, bed_colour, (-.40, -.42, .20), (.40, .46, 1.22), 1750, rigid("bed"), .88, node="star5", chart=ch_bed, uvs={5: .3}, step=.0085, density=.62)
    st("canopy", canopy, canopy_colour, (-.42, -.42, .52), (.42, .48, 1.10), 800, w_canopy, .93, node="star5", chart=ch_bed, uvs={5: .3}, step=.0070, density=.62)
    return out
