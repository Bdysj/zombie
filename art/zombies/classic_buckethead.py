"""classic-buckethead: a shy bather who never leaves his boiler. Copper tub with torn arm holes (removable),
shower cap, union suit with hearts, one rubber boot and one sock with the big toe out."""
import numpy as np
from zkit import sdf as S
from zkit.sdf import smin, smax, ell, cap, tube, ball, rbox, torus, sstep, mix
from zkit.head import Head
from zkit.body import Body, tube_frame
from zkit.spec import Part, chain, blendw, rigid
from zkit import rig as RG
from zkit.common import *

ID = "classic-buckethead"
AO_ALONE = ("tub", "bail", "lid2", "stack3", "horns4", "teeth4", "boiler5", "stacks5", "valve5")            # removable: must not leave its shadow on the body
B = Body(
    hips=(0, .022, .405), spine=(0, .018, .485), chest=(0, .020, .590), neck=(0, .006, .705), head=(0, -.030, .775),
    head_o=(0, -.092, .962), clav=(.050, .012, .680), shoulder=(.146, .018, .655), elbow=(.292, .030, .572), wrist=(.398, -.018, .470),
    hip=(.084, .020, .365), knee=(.104, -.012, .212), ankle=(.112, .030, .080), toe=(.126, -.085, .026),
    arm_r=(.046, .040, .044, .038), leg_r=(.064, .052, .050, .040), hand_s=1.86, foot_s=1.40, finger_fan=.22)
J, O = B.J, B.head_o
HS = 1.20
# a wide toad face: eyes far apart, flat nose that rests on the rim, one single eyebrow
H = Head(cranium=(.132, .120, .108), cranium_c=(0, .022, .060), face=(.140, .106, .088), face_c=(0, -.016, -.022),
         jowl=(.078, .084, .062), jowl_c=(.078, -.022, -.084), chin=(.104, .064, .040), chin_c=(0, -.066, -.112),
         eye_c=(.070, -.094, .030), eye_r=.0430, socket=.052, brow_z=.086, brow_out=.018,
         nose=[(0, -.112, .026), (0, -.134, .004), (0, -.152, -.018)], nose_r=[.017, .027, .036], nostril=.0105,
         mouth_z=-.088, mouth_w=.094, mouth_h=.013, mouth_sag=-.012, mouth_y=-.098, mouth_deep=.095, mouth_skew=-.007, lip=.0092,
         ear=(.018, .040, .046), ear_c=(.150, .026, -.004), ear_yaw=38, ear_tilt=-20, ear_notch=False,
         neck_r=.060, neck_to=(0, .070, -.170))
SKIN_B = (.390, .300, .455)
HEART = (.460, .085, .150)


def hs(P):
    return (P - O.astype(S.F)) / S.F(HS)


def in_head(f):
    return lambda P: f(hs(P)) * S.F(HS)


def hbox(c, r):
    r = np.asarray(r, dtype=float) if np.ndim(r) else np.full(3, r)
    return box(O + np.asarray(c, dtype=float) * HS, r * HS)


def head_colour(P):
    Q = hs(P)
    A = S.absx(Q)
    c = skin_colour(P, SKIN_B)
    e = H.p["eye_c"]
    c = blend(c, (.130, .050, .135), .80 * sstep(.030, -.010, ell(A, (e[0], e[1] - .01, e[2] - .004), (.048, .05, .042))))
    tip = np.array(H.p["nose"][-1])
    c = blend(c, (.450, .165, .215), .80 * sstep(.056, .012, S.ln(Q - tip.astype(S.F))))
    c = blend(c, (.440, .180, .240), .50 * sstep(.045, .0, ell(A, (.100, -.062, -.040), (.034, .04, .032))))
    c = blend(c, (.430, .190, .260), .55 * sstep(.030, -.030, ell(A, (.150, .03, .0), (.030, .05, .055))))
    c = blend(c, (.190, .070, .140), .85 * sstep(.014, .004, np.abs(H.mouth_d(Q))) * (Q[:, 1] < -.06))
    return blend(c, (.060, .012, .035), sstep(.001, -.004, H.mouth_d(Q, .001)))


def arm_skin(s):
    def f(P):
        Q = B.side(P, s)
        a, w = J["elbow.L"], J["wrist.L"]
        return smax(smin(B.arm(Q), B.hand(Q), .016), -S.half(Q, a + (w - a) * .42, w - a), .004)
    return f


# ------------------------------------------------------------------ union suit
def suit_vol(P):
    d = ell(P, (0, .026, .630), (.146, .108, .105))
    d = smin(d, ell(P, (0, -.018, .505), (.176, .150, .118)), .055)
    d = smin(d, ell(P, (0, .016, .405), (.158, .134, .090)), .050)
    return smin(d, tube(P, [(-.120, .020, .668), (0, .040, .700), (.120, .020, .668)], [.052, .068, .052]), .035)


def suit_limbs(Q, s):
    a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
    d1 = tube(Q, [a - (.05, 0, -.004), a, (a + b) / 2, b, (b + w) / 2, b + (w - b) * .78, b + (w - b) * .97], [.060, .066, .060, .060, .058, .052, .050], sub=5)
    ang, t = tube_frame(Q, a, w)
    u = t / float(np.linalg.norm(w - a))
    amp = .0095 * np.exp(-((u - .52) / .15) ** 2) + .0070 * np.exp(-((u - .80) / .07) ** 2)
    d1 = d1 + amp * crease(t * 125 + 1.4 * np.sin(ang + s) + 2.4 * S.noise(Q, 9, 5 + s)) - amp * .3
    d1 = d1 - .0030 * np.sin(ang * 14) * sstep(.86, .90, u)            # ribbed cuff
    h, k, c = J["hip.L"], J["knee.L"], J["ankle.L"]
    d2 = tube(Q, [h + (0, 0, .02), (h + k) / 2, k + (0, -.006, 0), (k + c) / 2, c + (0, 0, .036)], [.090, .084, .076, .070, .058], sub=5)
    th = np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1]))
    z = Q[:, 2]
    amp = .0095 * np.exp(-((z - .215) / .05) ** 2) + .0085 * np.exp(-((z - .140) / .022) ** 2)
    return d1, d2 + amp * crease(z * 118 + 1.4 * np.sin(th + s) + 2.2 * S.noise(Q, 8, 12 + s)) - amp * .3


def flap(P):
    """The seat flap: buttoned on one side, hanging open on the other."""
    c = np.array([.006, .150, .415])
    L = S.local(P, c, S.rot(10, 8, 0))
    y = L[:, 1] + 3.4 * L[:, 0] ** 2 - .030 * sstep(-.02, .10, L[:, 0]) * sstep(.02, .06, L[:, 2])
    return S.rbox(np.stack([L[:, 0], y, L[:, 2]], 1), (0, 0, 0), (.108, .011, .062), .010)


def suit(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    d = suit_vol(P)
    front = sstep(-.02, -.09, y)
    d = d + .0075 * front * crease((z - .5) * 78 + np.abs(x) * 34 + 1.6 * S.noise(P, 7, 7), 2.3) * np.exp(-(x / .085) ** 2) * sstep(.68, .62, z) * sstep(.38, .42, z)
    d = d + .0070 * sstep(.02, .08, y) * crease(z * 76 + 26 * np.abs(x) + 1.5 * S.noise(P, 7, 4), 2.2) * sstep(.69, .64, z)
    for s in (1, -1):
        Q = B.side(P, s)
        d1, d2 = suit_limbs(Q, s)
        d = smin(d, d1, .026)
        d = smin(d, d2, .022)
    # button strip
    d = d - .0042 * front * sstep(.026, .020, np.abs(x - .004)) * (z < .70) * sstep(.38, .40, z)
    d = smax(d, -ell(P, (0, -.034, .752), (.086, .092, .066)), .010)
    neck = tube(P, [(0, -.104, .672), (.074, -.074, .698), (.100, .0, .728), (.066, .072, .748), (0, .094, .754), (-.066, .072, .748), (-.100, .0, .728), (-.074, -.074, .698), (0, -.104, .672)], [.017] * 9, sub=3)
    d = smin(d, neck, .006)
    return smin(d, flap(P), .004)


def suit_colour(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    th = np.arctan2(x, -(y - .01))
    u, v = th * 10 / (2 * np.pi), z / .078
    body = suit_vol(P)
    cuff = np.zeros(len(P), dtype=S.F)
    for s in (1, -1):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        ang, t = tube_frame(Q, a, w)
        arm = np.minimum(cap(Q, a, b, .060), cap(Q, b, w, .056)) < body
        u, v = np.where(arm, ang * 5 / (2 * np.pi), u), np.where(arm, t / .078, v)
        cuff = np.maximum(cuff, arm * sstep(.86, .89, t / float(np.linalg.norm(w - a))))
        k = J["knee.L"]
        leg = (Q[:, 0] > 0) & (z < .335)
        u = np.where(leg, np.arctan2(Q[:, 0] - k[0], -(Q[:, 1] - k[1])) * 6 / (2 * np.pi), u)
    c = cloth(P, CLOTH, HEART, hearts(u, v), 2)
    fl = flap(P) < .004
    trim = np.maximum(cuff, sstep(.030, .024, np.abs(x - .004)) * (y < -.03) * sstep(.37, .39, z) * (z < .70))
    trim = np.maximum(trim, sstep(.690, .700, z + .35 * (np.abs(y) - .09) * (y < 0)) * (np.hypot(x, y) < .135) * (z > .665))
    c = blend(c, ROSE, .92 * trim)
    c = blend(c, np.array(ROSE) * 1.05, .9 * fl)
    return blend(c, (.100, .070, .065), .25 * sstep(.15, .08, z))


BTN = [(.004, z) for z in (.635, .560, .485, .410)]


def buttons(P):
    d = np.full(len(P), 1., dtype=S.F)
    for i, (x, z) in enumerate(BTN):
        ys = np.linspace(-.24, 0, 241)
        q = np.column_stack([np.full(241, x), ys, np.full(241, z)]).astype(S.F)
        y = float(ys[np.argmax(suit_vol(q) < .006)])
        L = S.local(P, (x, y - .003, z), S.rot(-16 + 11 * i, 0, 0))
        r = np.hypot(L[:, 0], L[:, 2])
        b = smax(smax(r - .0200, np.abs(L[:, 1]) - .0075, .005), -(np.hypot(r - .009, L[:, 1] + .0085) - .005), .003)
        d = np.minimum(d, b)
    return np.minimum(d, ball(P, (-.078, .166, .458), .017))


# ------------------------------------------------------------------ feet: boot left, sock right
AX, AY = J["ankle.L"][0], J["ankle.L"][1]


def boot(P):
    d = tube(P, [(AX, AY, .165), (AX, AY, .110), (AX, AY + .002, .060)], [.066, .060, .056])
    d = smin(d, ell(P, (AX + .004, AY - .040, .042), (.062, .098, .046)), .030)
    d = smin(d, ell(P, (AX + .010, AY - .108, .046), (.066, .060, .050)), .026)
    d = d + .0050 * crease(P[:, 2] * 150 + 1.5 * S.noise(P, 12, 3)) * sstep(.085, .105, P[:, 2]) * sstep(.150, .135, P[:, 2])
    d = smin(d, torus(P, (AX, AY, .160), .062, .0125), .006)
    sole = smax(np.abs(P[:, 2] - .012) - .012, d - .008, .006)
    d = smin(d, sole, .004)
    d = smax(d, P[:, 2] - .170, .010)
    return smax(d, .001 - P[:, 2], .006)


def boot_colour(P):
    c = col(np.array(INK) * 1.75, len(P)) * (1 + .10 * S.fbm(P, 9, 2, 3))[:, None]
    c = blend(c, np.array(ROSE) * .85, sstep(.147, .151, P[:, 2]))
    c = blend(c, (.250, .190, .130), sstep(.026, .022, P[:, 2]))
    return blend(c, (.120, .085, .070), .55 * sstep(.075, .03, P[:, 2] + .02 * S.fbm(P, 24, 2, 4)))


def sock(P):
    Q = S.mirror(P)
    d = smin(B.foot(Q, toes=False) - .008, tube(Q, [(AX, AY, .070), (AX, AY, .165)], [.054, .060]), .02)
    d = d + .0055 * crease(P[:, 2] * 170 + 1.8 * S.noise(P, 12, 5)) * sstep(.075, .095, P[:, 2]) * sstep(.160, .145, P[:, 2])
    t = J["toe.L"]
    d = smin(d, tube(Q, [(t[0] - .026, t[1] - .010, .036), (t[0] + .034, t[1] + .004, .032)], [.034, .030]), .02)
    d = smax(d, P[:, 2] - .166, .012)
    return smax(d, .001 - P[:, 2], .006)


def sock_colour(P):
    c = cloth(P, CLOTH, ROSE, stripes((P[:, 2] * .55 - P[:, 1] * .75) / .062, .5), 4)
    return blend(c, (.110, .080, .070), .6 * sstep(.045, .01, P[:, 2]))


def toe(P):
    t = J["toe.R"]
    return smin(ball(P, (t[0] + .030, t[1] - .060, .040), .031), cap(P, (t[0] + .028, t[1] - .010, .038), (t[0] + .030, t[1] - .050, .040), .026), .012)


def toe_colour(P):
    t = J["toe.R"]
    c = blend(skin_colour(P, SKIN_B), (.430, .180, .240), .5 * sstep(-.05, -.09, P[:, 1] - t[1]))
    return blend(c, (.130, .085, .110), sstep(.003, -.003, ell(P, (t[0] + .030, t[1] - .076, .064), (.021, .022, .013))))


# ------------------------------------------------------------------ shower cap
def bonnet(P):
    Q = hs(P)
    sk = ell(Q, H.p["cranium_c"], H.p["cranium"])
    h = Q[:, 2] - .100 + .34 * (Q[:, 1] - .02)
    th = np.arctan2(Q[:, 0], -(Q[:, 1] - .02))
    puff = ell(Q, (-.012, .040, .135), (.158, .150, .092))
    puff = smin(puff, ell(Q, (-.050, .080, .185), (.085, .080, .060)), .06)
    gather = sstep(.13, .02, h)
    puff = puff + .0120 * gather * crease(th * 13 + 1.5 * S.noise(Q, 9, 2), 1.7) + .0045 * S.fbm(Q, 10, 2, 6)
    d = smax(puff, -h - .002, .006)
    elastic = smax(sk - .013, np.abs(h - .004) - .010, .008)
    frill = smax(np.abs(sk - .024 - .010 * np.sin(th * 13) * sstep(.0, -.03, h)) - .0065, np.abs(h + .017) - .021, .006)
    d = smin(smin(d, elastic, .006), frill, .006)
    return smax(d, -(sk - .003), .003) * S.F(HS)


def bonnet_colour(P):
    Q = hs(P)
    h = Q[:, 2] - .100 + .34 * (Q[:, 1] - .02)
    th = np.arctan2(Q[:, 0], -(Q[:, 1] - .02))
    r = np.hypot(Q[:, 0], Q[:, 1] - .03)
    u, v = th * 7 / (2 * np.pi), (h + .0) / .062
    f = np.hypot((u + .5 * (np.floor(v) % 2)) % 1 - .5, v % 1 - .5)
    c = cloth(P, np.array(ROSE) * 1.08, CLOTH, sstep(.25, .19, f) * (h > .01) * (r > .04), 6, .25)
    return blend(c, np.array(CLOTH) * .95, sstep(-.004, -.010, h))


# ------------------------------------------------------------------ the boiler
TUB_C = np.array([0, .000, 0])
TUB_R = S.rot(3.0, -3.5, 0)
Z0, Z1 = .226, .888
HOLE = np.array([.262, .022, .590])
DENTS = [((.19, -.20, .50), .085, .046), ((-.17, -.21, .70), .075, .036), ((-.10, .25, .56), .10, .040), ((.24, .12, .36), .07, .028), ((.06, -.28, .80), .05, .018)]
HOOPS = (.350, .735)


def tub_local(P):
    return (P - S.V(0, 0, .55)) @ TUB_R + S.V(0, 0, .55)


def tub_radius(z):
    u = (z - Z0) / (Z1 - Z0)
    return .243 + .062 * u + .012 * np.sin(np.pi * np.clip(u, 0, 1))


def tub_polar(P):
    Q = tub_local(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    rr = np.hypot(x, (y - .004) * 1.04)
    dent = np.zeros(len(P), dtype=S.F)
    for c, w, a in DENTS:
        dent = dent + a * np.exp(-(S.ln(Q - np.asarray(c, dtype=S.F)) / w) ** 2)
    return Q, np.arctan2(x, -y), z, rr - tub_radius(z) + dent


def tub(P):
    Q, th, z, r = tub_polar(P)
    d = np.abs(r) - .0085
    for h in HOOPS:                                   # flat iron hoops
        d = smin(d, smax(np.abs(r - .012) - .007, np.abs(z - h - .006 * np.sin(th * 2)) - .021, .005), .004)
    pl = smax(np.abs(r - .010) - .0065, np.maximum(np.abs(th - .75) * .27 - .066, np.abs(z - .515 - .10 * (th - .75)) - .060), .006)
    d = smin(d, pl, .003)                             # riveted repair plate
    d = smax(d, z - Z1, .004)
    d = smax(d, Z0 + .012 * np.sin(th * 3 + 1) - z, .004)
    # torn arm holes with curled edges
    A = S.absx(Q)
    e = np.hypot(A[:, 1] - HOLE[1], (A[:, 2] - HOLE[2]) * .94) - .092 - .012 * np.sin(4 * np.arctan2(A[:, 1] - HOLE[1], A[:, 2] - HOLE[2]) + Q[:, 0] * 6) 
    out = A[:, 0] > .10
    lip = np.hypot(e, r - .009) - .0135
    d = np.where(out, smin(smax(d, -e, .004), lip, .006), d)
    # rolled rim and foot ring
    d = smin(d, np.hypot(r, z - Z1) - .0215, .006)
    return smin(d, np.hypot(r, z - Z0 - .012 * np.sin(th * 3 + 1)) - .0140, .005)


def rivets(P):
    """Dome height for the rivet rows, about 3 cm apart."""
    Q, th, z, r = tub_polar(P)
    out = r > .004
    m = np.zeros(len(P), dtype=S.F)
    for h in HOOPS:
        R = float(tub_radius(np.float32(h)))
        n = round(2 * np.pi * R / .098)
        a = (np.abs((th * n / (2 * np.pi)) % 1 - .5)) * 2 * np.pi * R / n
        m = np.maximum(m, sstep(.0165, .0120, np.hypot(a, z - h - .006 * np.sin(th * 2))))
    for sx in (-1, 1):
        for sz in (-1, 0, 1):
            m = np.maximum(m, sstep(.0135, .0095, np.hypot((th - .75) * .27 - sx * .054, z - .515 - .10 * (th - .75) - sz * .046)))
    seam = np.abs(((z - Z0) / .072) % 1 - .5) * .072
    m = np.maximum(m, sstep(.0125, .0085, np.hypot((np.abs(np.abs(th) - 2.55)) * .28, seam)) * (np.abs(z - HOOPS[0]) > .04) * (np.abs(z - HOOPS[1]) > .04))
    return m * out


def tub_bump(P):
    Q, th, z, r = tub_polar(P)
    m = rivets(P)
    groove = np.exp(-(((np.abs(np.abs(th) - 2.45)) * .28) / .004) ** 2) * (r > .003)
    return .0075 * np.sqrt(np.clip(m, 0, 1)) - .003 * groove + .0022 * S.fbm(P, 15, 1, 8)


def tub_colour(P):
    Q, th, z, r = tub_polar(P)
    c = col((.285, .098, .052), len(P)) * (1.0 + .16 * S.fbm(P, 4, 2, 3))[:, None]
    # hammered copper: darker towards the bottom, tarnish creeps out from under bands, rivets and dents
    c = blend(c, (.160, .054, .050), .60 * sstep(.62, .22, z + .10 * S.fbm(P, 5, 2, 12)))
    near = np.zeros(len(P), dtype=S.F)
    for h in HOOPS:
        near = np.maximum(near, np.exp(-(np.maximum(h - z, 0) / .075) ** 2) * (z < h + .03))
    near = np.maximum(near, .9 * np.exp(-((z - Z0) / .05) ** 2))
    c = blend(c, (.140, .330, .265), .85 * near * sstep(-.10, .32, S.fbm(P, (7, 7, 4), 3, 30)))
    c = blend(c, (.170, .360, .290), .55 * sstep(.38, .62, S.fbm(P, 5.5, 2, 44)))
    iron = np.zeros(len(P), dtype=S.F)
    for h in HOOPS:
        iron = np.maximum(iron, sstep(.024, .020, np.abs(z - h - .006 * np.sin(th * 2))) * (r > .009))
    c = blend(c, (.225, .080, .052), .90 * iron)
    c = blend(c, (.430, .180, .090), .45 * iron * sstep(.55, .95, np.abs(np.sin((z - .35) * 74.8))))
    pl = np.maximum(np.abs(th - .75) * .27 - .066, np.abs(z - .515 - .10 * (th - .75)) - .060)
    c = blend(c, (.330, .320, .400), .92 * sstep(.002, -.002, pl) * (r > .006))
    m = rivets(P)
    c = blend(c, (.520, .245, .125), .80 * sstep(.35, .95, m))
    c = blend(c, (.110, .040, .035), .55 * sstep(.02, .30, m) * sstep(.75, .35, m))
    # bright worn edges: rim, foot ring, hole lips
    A = S.absx(Q)
    e = np.hypot(A[:, 1] - HOLE[1], (A[:, 2] - HOLE[2]) * .94) - .092
    worn = np.maximum(sstep(.026, .012, np.abs(z - Z1 - .012)), .8 * sstep(.020, .006, np.abs(e)) * (A[:, 0] > .10))
    worn = np.maximum(worn, .6 * sstep(.016, .004, np.abs(z - Z0)))
    c = blend(c, (.540, .240, .118), .85 * worn * (.55 + .45 * S.fbm(P, 18, 2, 7)))
    return blend(c, (.060, .035, .050), .80 * sstep(.0, -.006, r))                                       # sooty inside


def tub_rough(P):
    Q, th, z, r = tub_polar(P)
    return np.clip(.43 + .14 * S.fbm(P, 8, 2, 12) - .14 * sstep(.35, .95, rivets(P)) + .25 * (r < -.004), .34, .9)


def tub_metal(P):
    Q, th, z, r = tub_polar(P)
    g = tub_colour(P)
    return np.clip(.62 - 1.8 * np.maximum(g[:, 1] - g[:, 0] * .55, 0) - .4 * (r < -.004), .05, .7)


# carrying handle, tipped back behind the head; hinges on two ears of the rim
BAIL_H = np.array([0, .006, Z1 - .010])
BAIL = [(-.322, .006, .885), (-.300, .150, .935), (-.180, .285, .985), (0, .330, 1.000), (.180, .285, .985), (.300, .150, .935), (.322, .006, .885)]


def bail(P):
    Q = tub_local(P)
    d = tube(Q, BAIL, [.0135] * 7, sub=6)
    grip = tube(Q, [(-.105, .316, .995), (0, .331, 1.000), (.105, .316, .995)], [.024, .030, .024], sub=4)
    d = smin(d, grip, .004)
    A = S.absx(Q)
    ear = rbox(A, (.318, .004, .876), (.015, .034, .036), .013)
    return smin(d, ear, .006)


def bail_colour(P):
    Q = tub_local(P)
    c = col((.150, .130, .160), len(P)) * (1 + .2 * S.fbm(P, 14, 2, 3))[:, None]
    wood = sstep(.118, .108, np.abs(Q[:, 0])) * (Q[:, 1] > .2)
    return blend(c, np.array((.330, .165, .085)) * 1.0, wood * (.85 + .15 * np.sin(Q[:, 0] * 160)))


# ================================================================== star parts (ART.md section 5): from a tub to a steam boiler.
# 2 round lid as a shield | 3 tall chimney behind | 4 two pipes curved like horns, iron teeth round the rim | 5 boiler round the lower half, two taller funnels, valve
# Everything hangs on the tub, so it leaves with it; the lid covers the arm hole when he pulls his arms in.
IRON, BRASS, HOT, RED = (.135, .118, .155), (.640, .345, .095), (1.0, .40, .06), (.480, .050, .040)


def iron_colour(P, rust=.5, k=1.35):
    o = col(np.array(IRON) * k, len(P)) * (1 + .20 * S.fbm(P, 9, 2, 3))[:, None]
    return blend(o, (.260, .092, .050), rust * sstep(.0, .40, S.fbm(P, 7, 3, 12)))


def star_metal(f, k=.70):
    def m(P):
        g = f(P)
        return np.clip(k - 2.4 * np.abs(g[:, 0] - g[:, 2]), .10, .75)
    return m


def glow_of(f):
    return lambda P: np.array(HOT, dtype=S.F)[None] * f(P)[:, None]


LID_O = np.array([.448, -.115, .575])
LID_N = np.array([.93, -.27, .25]) / np.linalg.norm([.93, -.27, .25])
LID_V = np.array([0, 0, 1.0]) - LID_N * LID_N[2]
LID_V /= np.linalg.norm(LID_V)
LID_U = np.cross(LID_V, LID_N)
LID_R = .212


def lid_loc(P):
    D = P - LID_O.astype(S.F)
    u, v, n = (D @ a.astype(S.F) for a in (LID_U, LID_V, LID_N))
    r = np.hypot(u, v)
    return u, v, n + 1.1 * r * r, r


def lid2(P):
    u, v, n, r = lid_loc(P)
    d = smax(r - LID_R, np.abs(n) - .015, .006)
    d = smin(d, smax(np.abs(r - LID_R + .012) - .026, np.abs(n) - .025, .008), .004)            # iron tyre
    d = smin(d, S.rbox(np.stack([u, v, n], 1), (0, 0, .020), (.165, .028, .012), .006), .004)     # batten
    Q = np.stack([u, v, n], 1)
    d = smin(d, cap(Q, (0, 0, .02), (0, 0, .055), .026, .022), .008)
    d = smin(d, ball(Q, (0, 0, .070), .034), .008)
    return smin(d, cap(P, LID_O - LID_N * .03, (.285, .030, .640), .024), .010)


def lid2_colour(P):
    u, v, n, r = lid_loc(P)
    g = .5 + .5 * np.sin(v * 110 + 2.4 * S.noise(P, (6, 6, 14), 2))
    plank = np.floor(v / .085 + .5)
    o = col((.300, .165, .088), len(P)) * (1.0 + .30 * g + .22 * np.sin(plank * 2.7))[:, None]
    o = blend(o, (.070, .035, .030), .85 * sstep(.006, .002, np.abs((v / .085) % 1 - .5) * .085))
    ir = np.maximum(sstep(LID_R - .040, LID_R - .036, r), sstep(.017, .021, n) * (r < .19))
    o = blend(o, iron_colour(P, .4, 1.9), ir)
    return blend(o, BRASS, sstep(.050, .058, n) * (r < .06))


STACK3 = [(0, .270, .420), (0, .390, .450), (0, .425, .580), (0, .425, .900), (0, .425, 1.300)]


def pipe_top(Q, x, y, z, r, R, h):
    """Funnel on a pipe: spreads from r to R over h and is open at the top."""
    a = np.hypot(Q[:, 0] - x, Q[:, 1] - y)
    u = np.clip((Q[:, 2] - z) / h, 0, 1)
    prof = r + (R - r) * u * u * (3 - 2 * u)
    d = smax(a - prof, np.abs(Q[:, 2] - z - h / 2) - h / 2, .010)
    d = smin(d, np.hypot(a - R + .004, Q[:, 2] - z - h) - .017, .006)
    return smax(d, -smax(a - prof + .024, z + h * .45 - Q[:, 2], .010), .006)


def bands(d, Q, x, y, zs, r):
    a = np.hypot(Q[:, 0] - x, Q[:, 1] - y)
    for z in zs:
        d = smin(d, smax(a - r - .015, np.abs(Q[:, 2] - z) - .024, .006), .004)
    return d


def stack3(P):
    Q = tub_local(P)
    d = tube(Q, STACK3, [.050, .052, .052, .050, .050], sub=5)
    d = smin(d, pipe_top(Q, 0, .425, 1.270, .050, .086, .110), .006)
    d = bands(d, Q, 0, .425, (.700, 1.050), .050)
    return smin(d, cap(Q, (0, .290, .700), (0, .425, .700), .018), .008)


def stack3_colour(P):
    Q = tub_local(P)
    o = iron_colour(P, .75, 1.5)
    for z in (.700, 1.050):
        o = blend(o, BRASS, .9 * sstep(.027, .023, np.abs(Q[:, 2] - z)) * (Q[:, 1] > .33))
    return blend(o, (.030, .024, .034), .85 * sstep(1.330, 1.390, Q[:, 2] + .02 * S.fbm(P, 18, 2, 5)))


HORN = [(.245, .170, .450), (.350, .195, .465), (.440, .170, .600), (.470, .120, .820), (.440, .100, 1.050), (.395, .070, 1.180)]
HORN_T = np.array([-.35, -.27, .90]) / np.linalg.norm([-.35, -.27, .90])
HORN_E = np.array(HORN[-1])


def horn_mouth(A):
    D = A - HORN_E.astype(S.F)
    h = D @ HORN_T.astype(S.F)
    return h, S.ln(D - h[:, None] * HORN_T.astype(S.F))


def horns4(P):
    A = S.absx(tub_local(P))
    d, t = tube(A, HORN, [.054, .056, .056, .052, .046, .046], sub=6, want_t=True)
    for t0 in (.20, .46, .74):                          # flanges where the pieces are bolted together
        d = smin(d, smax(d - .018, np.abs(t - t0) - .020, .005), .004)
    h, a = horn_mouth(A)
    prof = .046 + .046 * np.clip((h + .03) / .13, 0, 1) ** 1.6
    m = smax(a - prof, np.abs(h - .035) - .065, .008)
    d = smin(d, smin(m, np.hypot(a - .090, h - .098) - .014, .005), .010)
    return smax(d, -smax(a - prof + .020, .010 - h, .008), .005)


def horn_heat(P):
    h, a = horn_mouth(S.absx(tub_local(P)))
    return sstep(.080, .035, h) * (h > -.01) * sstep(.066, .058, a)


def horns4_colour(P):
    A = S.absx(tub_local(P))
    _, t = tube(A, HORN, [.054, .056, .056, .052, .046, .046], sub=6, want_t=True)
    h, a = horn_mouth(A)
    o = blend(col((.330, .115, .060), len(P)) * (1 + .22 * S.fbm(P, 6, 2, 4))[:, None], (.150, .340, .275), .55 * sstep(.1, .45, S.fbm(P, 8, 3, 21)))
    fl = np.zeros(len(P), dtype=S.F)
    for t0 in (.20, .46, .74):
        fl = np.maximum(fl, sstep(.024, .020, np.abs(t - t0)))
    o = blend(o, iron_colour(P, .3, 1.8), fl)
    o = blend(o, BRASS, sstep(-.010, .010, h) * (a < .13))
    return blend(o, HOT, horn_heat(P))


TEETH = 14


def teeth4(P):
    Q, th, z, r = tub_polar(P)
    k = np.floor(th * TEETH / (2 * np.pi))
    w = ((th * TEETH / (2 * np.pi)) % 1 - .5) * 2 * np.pi / TEETH * .305
    front = np.abs((k + .5) * 2 * np.pi / TEETH) < 1.0                   # low in front of the face
    h = np.where(front, .070, np.where(k % 2 == 0, .190, .130))
    u = np.clip((z - Z1 + .02) / (h + .02), 0, 1)
    lean = .016 + .060 * u
    d = smax(np.abs(r - lean) - .017 * (1 - .75 * u), np.maximum(np.abs(w) - .054 * (1 - u), z - Z1 - h), .006)
    d = smax(d, Z1 - .05 - z, .004) * .8
    return smin(d, smax(np.abs(r - .016) - .013, np.abs(z - Z1 + .022) - .034, .006), .006)


def teeth4_colour(P):
    Q, th, z, r = tub_polar(P)
    return blend(iron_colour(P, .4, 1.7), (.640, .610, .690), .85 * sstep(Z1 + .025, Z1 + .085, z + .35 * (r - .03)))


BO_Z, BO_H, BO_R = .345, .150, .402
DOOR_TH, DOOR_R = 2.22, .098


def boiler_loc(P):
    Q, th, z, r = tub_polar(P)
    rr = np.hypot(Q[:, 0], (Q[:, 1] - .004) * 1.04)
    R = BO_R - 1.5 * (z - BO_Z) ** 2
    dr = np.hypot((th - DOOR_TH) * BO_R, z - BO_Z)
    return th, z, r, rr - R, dr


def boiler_heat(P):
    th, z, r, o, dr = boiler_loc(P)
    slit = np.abs(((z - BO_Z) / .040) % 1 - .5) * .040
    door = sstep(DOOR_R - .030, DOOR_R - .034, dr) * sstep(.0135, .0105, slit)
    n = 18
    w = np.abs((th * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi / n * BO_R
    vent = sstep(.034, .030, w) * sstep(.017, .013, np.abs(z - .262)) * (dr > DOOR_R + .03)
    return np.maximum(door, vent) * (o > -.03)


def boiler5(P):
    th, z, r, o, dr = boiler_loc(P)
    d = smax(o, np.abs(z - BO_Z) - BO_H, .045)
    for z0 in (.220, .455):
        d = smin(d, smax(np.abs(o - .010) - .012, np.abs(z - z0) - .022, .006), .004)
    d = smin(d, smax(np.abs(o - .010) - .020, dr - DOOR_R, .010), .005)
    d = smin(d, np.hypot(dr - DOOR_R + .006, o - .028) - .015, .005)
    d = d + .012 * boiler_heat(P)
    return smax(d, .012 - r, .006)


def boiler5_colour(P):
    th, z, r, o, dr = boiler_loc(P)
    c = iron_colour(P, .55, 1.25)
    away = dr > DOOR_R + .012
    for z0 in (.220, .455):
        c = blend(c, BRASS, .92 * sstep(.025, .021, np.abs(z - z0)) * (o > .006) * away)
    n = 26
    w = np.abs((th * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi / n * BO_R
    for z0 in (.220, .455):
        c = blend(c, (.170, .085, .045), .8 * sstep(.013, .009, np.hypot(w, z - z0)) * (o > .006) * away)
    c = blend(c, BRASS, sstep(.022, .016, np.abs(dr - DOOR_R + .006)) * (o > .008))
    return blend(c, HOT, boiler_heat(P))


FUNNELS = ((.185, .385, 1.420), (-.185, .385, 1.270))


def stacks5(P):
    Q = tub_local(P)
    d = np.full(len(P), 1., dtype=S.F)
    for x, y, z in FUNNELS:
        g = tube(Q, [(x * .9, .300, .360), (x, .385, .400), (x, y, .520), (x, y, z)], [.060, .062, .060, .056], sub=5)
        g = smin(g, pipe_top(Q, x, y, z - .02, .056, .122, .190), .006)
        d = np.minimum(d, bands(g, Q, x, y, (.600, .980), .056))
    return smin(d, cap(Q, (-.185, .385, .980), (.185, .385, .980), .016), .006)


def funnel_heat(P):
    Q = tub_local(P)
    m = np.zeros(len(P), dtype=S.F)
    for x, y, z in FUNNELS:
        a = np.hypot(Q[:, 0] - x, Q[:, 1] - y)
        m = np.maximum(m, sstep(z + .125, z + .080, Q[:, 2]) * (Q[:, 2] > z + .04) * sstep(.066, .056, a))
    return m


def stacks5_colour(P):
    Q = tub_local(P)
    o = iron_colour(P, .45, 1.35)
    for z in (.600, .980):
        o = blend(o, BRASS, .92 * sstep(.027, .023, np.abs(Q[:, 2] - z)))
    for x, y, z in FUNNELS:
        near = (np.hypot(Q[:, 0] - x, Q[:, 1] - y) < .16)
        o = blend(o, BRASS, .9 * sstep(z + .150, z + .158, Q[:, 2]) * near)
    return blend(o, HOT, funnel_heat(P))


VALVE = np.array([.050, -.468, .400])
VALVE_A = np.array([.42, -.88, .22]) / np.linalg.norm([.42, -.88, .22])
VALVE_U = np.cross((0, 0, 1.0), VALVE_A) / np.linalg.norm(np.cross((0, 0, 1.0), VALVE_A))
VALVE_V = np.cross(VALVE_A, VALVE_U)


def valve_loc(P):
    D = tub_local(P) - VALVE.astype(S.F)
    return D @ VALVE_U.astype(S.F), D @ VALVE_V.astype(S.F), D @ VALVE_A.astype(S.F)


def valve5(P):
    u, v, h = valve_loc(P)
    a = np.hypot(u, v)
    n = 5
    t = ((np.arctan2(u, v) * n / (2 * np.pi)) % 1 - .5) * 2 * np.pi / n
    d = np.hypot(a - .118 - .006 * np.cos(np.arctan2(u, v) * n), h) - .0190
    d = smin(d, smax(np.hypot(a * np.sin(t), h) - .0125, a - .118, .004), .006)
    d = smin(d, smax(a - .034, np.abs(h) - .026, .010), .006)
    Q = tub_local(P)
    d = smin(d, cap(Q, VALVE, (.020, -.380, .365), .022, .036), .008)
    return smin(d, smax(S.ln(Q - S.V(.018, -.402, .362)) - .068, -Q[:, 1] - .425, .010), .010)


def valve5_colour(P):
    u, v, h = valve_loc(P)
    o = iron_colour(P, .3, 1.7)
    o = blend(o, col(RED, len(P)) * (1.15 + .25 * S.fbm(P, 12, 2, 4))[:, None], (np.abs(h) < .030) * 1.0)
    return blend(o, BRASS, (np.hypot(u, v) < .036) * (h > -.03))


def ch_lid(P, N):
    return (N @ LID_N.astype(N.dtype) > 0).astype(int)


# ------------------------------------------------------------------ stitches
def head_skin(P):
    return H.skin(hs(P)) * S.F(HS)


HEAD_SEAM = seams("bhead", head_skin, [[O + np.array(q) * HS for q in ((-.030, -.112, .074), (-.040, -.108, .046), (-.032, -.112, .018))],
                                       [O + np.array(q) * HS for q in ((-.140, -.040, -.050), (-.118, -.080, -.070), (-.092, -.105, -.066))]])
ARM_SEAM = seams("barm", arm_skin(1), [[J["wrist.L"] + B.hand_R @ (np.array(q) * 1.86) for q in ((-.026, -.03, .020), (-.004, -.03, .034), (.022, -.03, .048))]])
SUIT_SEAM = seams("suit", suit, [[(-.060, -.19, .600), (-.110, -.17, .560), (-.150, -.12, .520)], [(.158, .06, .580), (.176, .05, .500), (.164, .05, .420)],
                                 [(-.098, .20, .470), (-.100, .20, .415), (-.090, .20, .362), (0, .20, .352), (.092, .20, .362)]])


def GRADIENT(P):
    return mix(.82, 1.12, sstep(.02, .95, P[:, 2]))


# ------------------------------------------------------------------ weights
def w_suit(P):
    z = P[:, 2]
    out = chain(z, [("hips", -9), ("spine", .450), ("chest", .570)], [.05, .05, .05])
    be = .75 * sstep(.030, -.050, ell(P, (0, -.065, .495), (.150, .115, .105)))
    out = {k: v * (1 - be) for k, v in out.items()}
    out["belly"] = be
    nk = .5 * sstep(.700, .745, z) * sstep(.14, .09, np.hypot(P[:, 0], P[:, 1]))
    out = {k: v * (1 - nk) for k, v in out.items()}
    out["neck"] = nk
    lr = sstep(-.030, .030, P[:, 0])
    leg = {}
    for s, n in ((1, "L"), (-1, "R")):
        for k, v in chain(-z, [("hips", -9), ("thigh." + n, -.345), ("shin." + n, -.212)], [.05, .05, .042]).items():
            leg[k] = leg.get(k, 0) + v * (lr if s > 0 else 1 - lr)
    fl = sstep(.010, .0, flap(P))
    out = blendw(out, leg, sstep(.415, .345, z) * (1 - fl))
    for s, n in ((1, "L"), (-1, "R")):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        da = np.minimum(cap(Q, a, b, .062), cap(Q, b, w, .058))
        m = sstep(-.034, .030, suit_vol(Q) - da) * sstep(.075, .130, Q[:, 0] + .25 * (Q[:, 2] - .655))
        d1, d2 = (b - a) / np.linalg.norm(b - a), (w - b) / np.linalg.norm(w - b)
        el = sstep(-.034, .034, (Q - b.astype(S.F)) @ ((d1 + d2) / np.linalg.norm(d1 + d2)).astype(S.F))
        sh = sstep(-.030, .050, (Q - a.astype(S.F)) @ d1.astype(S.F))
        out = blendw(out, {"clav." + n: 1 - sh, "uparm." + n: sh * (1 - el), "foarm." + n: sh * el}, m)
    fw = fl * .9 * sstep(.475, .400, z)
    out = {k: v * (1 - fw) for k, v in out.items()}
    out["flap"] = fw
    return out


def w_buttons(P):
    c = np.array([[x, -.17, z] for x, z in BTN] + [[-.078, .160, .455]], dtype=S.F)
    i = np.argmin(np.linalg.norm((P[:, None] - c[None]) * (1, .3, 1), axis=2), 1)
    return w_suit(c[i])


def w_foot(s):
    n = "L" if s > 0 else "R"

    def f(P):
        Q = B.side(P, s)
        sh = .8 * sstep(.080, .150, Q[:, 2])
        t = sstep(-.066, -.108, Q[:, 1]) * (1 - sh)
        return {"shin." + n: sh, "foot." + n: (1 - sh) * (1 - t), "toe." + n: t}
    return f


def w_bonnet(P):
    m = .85 * sstep(.12, .25, hs(P)[:, 2])
    return {"head": 1 - m, "cap1": m}


def rig():
    from zkit.anim import Rig
    L = RG.humanoid(B, H, HS)
    h = lambda q: O + np.asarray(q, float) * HS
    g = RG.gl
    back = lambda p: S.V(0, 0, .55) + TUB_R @ (np.asarray(p, dtype=S.F) - S.V(0, 0, .55))
    L += [("belly", "spine", (0, -.02, .50)), ("cap1", "head", h((0, .03, .10))), ("flap", "hips", (0, .15, .474)),
          ("armor", "chest", (0, 0, .55)), ("armor.bail", "armor", tuple(back(BAIL_H)))]
    sp = [dict(bones=["cap1"], tips=[g(h((-.02, .06, .24)))], k=.26, damp=.80, limit=26),
          dict(bones=["flap"], tips=[g((.02, .17, .36))], k=.22, damp=.80, limit=48),
          dict(bones=["armor.bail"], tips=[g(back((0, .330, 1.0)))], k=.14, damp=.86, g=(0, -.003, 0), limit=38)]
    return Rig(L, B, sp)


def attach():
    g = RG.gl
    return {"muzzle": ("head", tuple(g(O + np.array((0, -.15, -.09)) * HS))), "hand": ("hand.R", tuple(g(J["wrist.R"] + B.hand_R[:, 2] * (-1, 1, 1) * .13))),
            "head": ("head", tuple(g(O + np.array((0, .03, .27)) * HS))), "center": ("chest", tuple(g((0, -.02, .55)))), "ground": ("root", (0., 0., 0.))}


def clips(R):
    import classic_buckethead_anim as A
    return A.clips(R)


def ch_suit(P, N):
    lab = (N[:, 1] > 0).astype(int)
    for i, s in enumerate((1, -1)):
        Q = B.side(P, s)
        a, b, w = J["shoulder.L"], J["elbow.L"], J["wrist.L"]
        arm = (np.minimum(cap(Q, a, b, .062), cap(Q, b, w, .058)) < suit_vol(P) - .012) & (Q[:, 0] > .12)
        lab = np.where(arm, 2 + 2 * i + (N[:, 1] > 0), lab)
        lab = np.where((P[:, 2] < .34) & (Q[:, 0] > 0) & ~arm, 6 + 2 * i + (N[:, 1] > 0), lab)
    return lab


def ch_tub(P, N):
    Q, th, z, r = tub_polar(P)
    rad = np.stack([np.sin(th), -np.cos(th)], 1)
    out = np.einsum("ij,ij->i", N[:, :2], rad) > -.15
    k = np.where(np.abs(th) < np.pi / 2, 0, 1)
    return np.where(out, k, 2 + k)


def parts():
    out = []
    lo, hi = hbox((0, -.005, .0), (.23, .22, .21))
    out.append(Part("head", head_skin, sewn(head_colour, HEAD_SEAM), lo, hi, 2300, head_weights(O, HS, H), .58, chart=ch_head(O, HS, H), uvs={1: .6, 3: .6, 4: .45, 5: .45}, density=1.7, **sewn_kw(HEAD_SEAM)))
    for s, n in ((1, "L"), (-1, "R")):
        lo, hi = box(J["wrist." + n] + (s * .06, -.02, -.06), (.23, .22, .27))
        kw = sewn_kw(ARM_SEAM) if s > 0 else {}
        c = hand_colour(B, s, SKIN_B)
        out.append(Part("arm." + n, arm_skin(s), sewn(c, ARM_SEAM) if s > 0 else c, lo, hi, 950, hand_weights(B, s), .58, chart=ch_hand(B, s), density=1.1, **kw))
        lo, hi = hbox(H.eye[s], .054)
        ec = amber(O + H.eye[s] * HS, s)
        out.append(Part("eye." + n, in_head(lambda Q, s=s: H.eyeball(Q, s)), ec, lo, hi, 170, rigid("eye." + n), .22, mat="eyes", glow=lambda P, ec=ec: ec(P) ** 1.15, density=2.6, uvs={1: .15}, cavity=0))
        lo, hi = hbox(H.eye[s], .064)
        out.append(Part("lid." + n, in_head(lambda Q, s=s: H.lid(Q, s, True)), flat((.225, .105, .215)), lo, hi, 210, rigid("lid." + n), .58, step=.0030, density=.9, chart=ch_shell(O + H.eye[s] * HS), uvs={0: .3}))
        lo, hi = hbox((s * .070, -.10, .10), (.085, .08, .05))
        out.append(Part("brow." + n, in_head(lambda Q, s=s: H.brow(Q, s, r=.0175, length=.060)), flat((.060, .040, .075)), lo, hi, 150, rigid("brow." + n), .9, step=.003, density=1.1))
    teeth = [(-.020, 1, .024, .015, 3), (.052, -1, .018, .013, -6)]
    lo, hi = hbox((0, -.09, -.09), (.10, .09, .06))
    out.append(Part("tooth.U", in_head(lambda Q: H.teeth(Q, teeth[:1])), flat(BONE, .25), lo, hi, 60, rigid("head"), .4, step=.0024, density=1.1))
    out.append(Part("tooth.L", in_head(lambda Q: H.teeth(Q, teeth[1:])), flat(BONE, .25), lo, hi, 60, rigid("jaw"), .4, step=.0024, density=1.1))
    lo, hi = hbox((0, .03, .13), (.21, .21, .15))
    out.append(Part("bonnet", bonnet, bonnet_colour, lo, hi, 1280, w_bonnet, .62, density=.9))
    out.append(Part("suit", suit, sewn(suit_colour, SUIT_SEAM), (-.47, -.22, .09), (.47, .23, .81), 2650, w_suit, .92, chart=ch_suit, density=.95, **sewn_kw(SUIT_SEAM)))
    out.append(Part("buttons", buttons, flat(np.array(INK) * 2.4), (-.12, -.22, .37), (.05, .20, .68), 240, w_buttons, .5, step=.003))
    lo, hi = box((AX, AY - .05, .09), (.09, .17, .10))
    out.append(Part("boot", boot, boot_colour, lo, hi, 560, w_foot(1), .38, chart=ch_sole, uvs={1: .4}))
    lo, hi = box((-AX, AY - .05, .09), (.11, .17, .10))
    out.append(Part("sock", sock, sock_colour, lo, hi, 480, w_foot(-1), .95, chart=ch_sole, uvs={1: .4}))
    t = J["toe.R"]
    lo, hi = box((t[0] + .03, t[1] - .045, .042), (.05, .07, .05))
    out.append(Part("toe", toe, toe_colour, lo, hi, 130, w_foot(-1), .58, step=.003))
    out.append(Part("tub", tub, tub_colour, (-.40, -.38, .13), (.40, .38, .96), 2620, rigid("armor"), tub_rough, tub_metal, bump=tub_bump, node="armor", mat="armor", chart=ch_tub, uvs={2: .35, 3: .35}))
    out.append(Part("bail", bail, bail_colour, (-.39, -.08, .78), (.39, .42, 1.09), 620, rigid("armor.bail"), .5, lambda P: np.clip(.75 - (P[:, 1] > .25) * (np.abs(P[:, 0]) < .12), 0, 1), node="armor", mat="armor"))
    # ---- stars
    add = lambda *a, **k: out.append(Part(*a, mat="armor", **k))
    on = rigid("armor")
    add("lid2", lid2, lid2_colour, (.24, -.34, .32), (.62, .18, .83), 540, on, .60, star_metal(lid2_colour, .5), node="star2", chart=ch_lid, density=.75)
    add("stack3", stack3, stack3_colour, (-.13, .20, .33), (.13, .60, 1.48), 420, on, .50, star_metal(stack3_colour), node="star3to4", step=.0050, density=.62)
    add("horns4", horns4, horns4_colour, (-.66, -.20, .34), (.66, .30, 1.40), 640, on, .42, star_metal(horns4_colour, .8), glow=glow_of(horn_heat), node="star4", step=.0055, density=.62)
    add("teeth4", teeth4, teeth4_colour, (-.46, -.46, .78), (.46, .46, 1.14), 520, on, .40, star_metal(teeth4_colour), node="star4", step=.0050, density=.60)
    add("boiler5", boiler5, boiler5_colour, (-.50, -.50, .14), (.50, .50, .56), 1000, on, .46, star_metal(boiler5_colour), glow=glow_of(boiler_heat), node="star5", chart=ch_tub, uvs={2: .3, 3: .3}, step=.0060, density=.62)
    add("stacks5", stacks5, stacks5_colour, (-.36, .22, .26), (.36, .64, 1.68), 680, on, .48, star_metal(stacks5_colour), glow=glow_of(funnel_heat), node="star5", step=.0060, density=.55)
    add("valve5", valve5, valve5_colour, (-.14, -.62, .22), (.24, -.33, .58), 380, on, .42, star_metal(valve5_colour, .4), node="star5", step=.0042, density=.60)
    return out
