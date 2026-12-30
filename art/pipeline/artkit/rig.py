"""Joints, weights and animation without touching Blender's animation system.

Joint frames: local X = nod/hinge, Y = up, Z = the way the part points. So rx > 0 nods or droops, ry turns, rz tilts, for heads and leaves alike.

    J = [joint('root'), joint('chest', 'root', (0,.4,0)), joint('leaf1', 'chest', p, dir=d, tip=p+d*.3), ...]
    A = Anim(J, 26)                                       # frames
    A['chest.rx'] = [(0, 0), (8, -14), (10, 18, 'out'), (26, 0)]      # (frame, value, easing of the way INTO this key)
    A.ik(('armR1', 'armR2', 'handR'), 'pod', grip_world_pos, pole=(-1, -.3, -.2))
    A.spring('leaf*', hz=3, damp=.35)                     # follow-through: tips lag behind the animated pose
    clip = A.clip(hits=[10])
"""
import fnmatch
import numpy as np
from . import glb
from .glb import qmul, qinv, qnorm, qrot, qaxis, qfromto, qslerp, qfrommat


def joint(name, parent=None, pos=(0, 0, 0), dir=None, tip=None, up=(0, 1, 0)):
    pos = np.asarray(pos, float); rot = (0, 0, 0, 1)
    if dir is not None:
        z = np.asarray(dir, float); z = z/np.linalg.norm(z); x = np.cross(up, z)
        if np.linalg.norm(x) < .05: x = np.cross((0, 0, -1), z)
        x /= np.linalg.norm(x); y = np.cross(z, x); rot = tuple(qfrommat(np.stack([x, y, z], 1)))
        if tip is None: tip = pos+z*.2
    return glb.Joint(name, parent, tuple(pos), rot, None if tip is None else tuple(np.asarray(tip, float)))


# ---------------------------------------------------------------- weights
def smooth(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)


def along(shape, names, stops, blend=.12, coord='t'):
    """chain weights by a coordinate: names[i] takes over at stops[i]"""
    t = shape.a[coord] if isinstance(coord, str) else coord; w = [np.ones(len(t))]
    for s in stops[1:]: w.append(smooth(s-blend, s+blend, t))
    w.append(np.zeros(len(t)))
    for i, n in enumerate(names): shape.W[n] = shape.W.get(n, 0)+np.clip(w[i]-w[i+1], 0, 1)
    return shape


def segments(shape, segs, power=4, eps=.01, P=None):
    """segs: {joint: (a, b, radius)}; soft nearest-capsule weights for sculpted bodies"""
    P = shape.v if P is None else P; tot = 0; W = {}
    for n, (a, b, r) in segs.items():
        a = np.asarray(a, float); d = np.asarray(b, float)-a; h = np.clip(((P-a) @ d)/max(d @ d, 1e-12), 0, 1); q = np.maximum(np.linalg.norm(P-a-h[:, None]*d, axis=1)/r, eps); W[n] = 1/q**power; tot = tot+W[n]
    for n in W: shape.W[n] = W[n]/tot
    return shape


def rigid(shape, name): shape.W = {name: np.ones(len(shape.v))}; return shape


def parts(shapes, joints):
    """Shapes -> glb.Part list (same .part and .mat are merged into one draw)"""
    ix = {j.name: i for i, j in enumerate(joints)}; g = {}
    for s in shapes: g.setdefault((s.part, s.mat), []).append(s)
    out = []
    for (pn, m), ss in g.items():
        off = 0; T, W = [], []
        for s in ss:
            w = np.zeros((len(s.v), len(joints)))
            for n, x in s.W.items(): w[:, ix[n]] += x
            assert w.sum(1).min() > 1e-6, f'{s.name}: vertex without weight'
            W.append(w); T.append(s.t+off); off += len(s.v)
        W = np.concatenate(W); o = np.argsort(-W, 1)[:, :4]
        out.append(glb.Part(pn if len([k for k in g if k[0] == pn]) == 1 else f'{pn}_{m}', *(np.concatenate([getattr(s, k) for s in ss]) for k in ('v', 'n', 'uv')), np.concatenate(T), o, np.take_along_axis(W, o, 1), m, group=pn))
    return out


# ---------------------------------------------------------------- easing
def _ease(k, x):
    if k == 'lin': return x
    if k == 'in': return x*x*x*.6+x*x*.4
    if k == 'out': return 1-(1-x)**3
    if k == 'snap': return 1-(1-x)**5
    if k == 'hold': return np.where(x >= 1, 1., 0.)
    if k == 'back': c = 1.9; return 1+(c+1)*(x-1)**3+c*(x-1)**2
    if k == 'el': return np.where(x <= 0, 0, np.where(x >= 1, 1, 1-np.exp(-5.2*x)*np.cos(x*2*np.pi*1.6)*(1-x)))
    return x*x*(3-2*x)


def curve(keys, f):
    keys = [k if len(k) > 2 else (*k, 'io') for k in keys]; r = np.full(len(f), float(keys[0][1]))
    for (a, va, _), (b, vb, e) in zip(keys, keys[1:]):
        m = f >= a if b > a else f >= b
        if b > a: r[m] = va+(vb-va)*_ease(e, np.clip((f[m]-a)/(b-a), 0, 1))
        else: r[m] = vb
    return r


class Anim:
    def __init__(s, joints, frames, loop=False, stance=None, section=None, hold=None):
        s.hold = hold
        s.J = joints; s.nf = frames+1; s.f = np.arange(s.nf, dtype=float); s.loop = loop; s.section = section; s.ix = {j.name: i for i, j in enumerate(joints)}; s.par = [s.ix.get(j.parent, -1) for j in joints]
        s.LT, s.LR = glb.rest_local(joints); s.ch = {}; s._ik = []; s._sp = []; s._pl = []; s._hg = []; s.post = []; s.fixed = {}
        for k, v in (stance or {}).items(): s.add(k, [(0, v)])

    def names(s, pat):
        r = [n for p in ([pat] if isinstance(pat, str) else pat) for n in s.ix if fnmatch.fnmatchcase(n, p)]; assert r, f'no joint matches {pat}'; return r

    def __setitem__(s, key, keys): s.add(key, keys)

    def add(s, key, keys, delay=0, scale=1.0):
        """keys, constant or array; values add up. Scale channels (s sx sy sz) and sq (squash, keeps the volume) are offsets from 1. Names take wildcards; delay is frames per matched joint."""
        n, c = key.rsplit('.', 1); assert c in ('rx', 'ry', 'rz', 'tx', 'ty', 'tz', 's', 'sx', 'sy', 'sz', 'sq', 'w'), c
        if c == 'w': s.ch[(n, c)] = curve(keys, s.f); return
        for i, m in enumerate(s.names(n.split(','))):
            v = keys*np.ones(s.nf) if np.isscalar(keys) else keys(s.f-i*delay) if callable(keys) else np.asarray(keys) if isinstance(keys, np.ndarray) else curve([(k[0]+i*delay, *k[1:]) for k in keys], s.f)
            s.ch[(m, c)] = s.ch.get((m, c), 0)+v*scale

    def wave(s, key, amp, cycles=1, phase=0.0, step=0.0, bias=0.0, sharp=1.0):
        """seamless sine on loops: cycles per clip, phase in turns, step = phase added per matched joint"""
        n, c = key.rsplit('.', 1)
        for i, m in enumerate(s.names(n.split(','))):
            x = np.sin(2*np.pi*(cycles*s.f/(s.nf-1)+phase+i*step)); s.add(f'{m}.{c}', np.sign(x)*np.abs(x)**sharp*amp+bias)

    def ik(s, chain, target, pos, pole, keep=False, w=None):
        """two-bone reach: the end joint of chain follows the point pos (world, rest pose; or one point per frame to slide the grip) of joint target.
        w=[(frame, 0..1)] blends it (or the channel '<end joint>.w'); several reaches of one hand are applied in order, so a hand can move from one hold to another. keep=True also keeps the end joint's orientation relative to the target."""
        s._ik.append((chain, target, np.asarray(pos, float), np.asarray(pole, float), keep, None if w is None else curve(w, s.f)))

    def place(s, name, keys, w, rx=None, ry=None, rz=None):
        """moves a joint on a path in WORLD space, for things that come loose: keys [(frame, (x,y,z), ease)], w [(frame, 0..1)]. Orientation stays with the parent plus the joint's own r channels, unless rx/ry/rz keys give it in world space too."""
        k = [(*q, 'io')[:3] for q in keys]; s._pl.append((name, np.stack([curve([(a, p[i], e) for a, p, e in k], s.f) for i in range(3)], 1), curve(w, s.f), None if rx is None and ry is None and rz is None else [curve(q or [(0, 0)], s.f) for q in (rx, ry, rz)]))

    def hang(s, name, w=1.0):
        """gravity for things on a string: the joint keeps its rest direction in the world whatever its parents do, plus its own r channels. w: 0..1 or keys"""
        s._hg += [(m, w*np.ones(s.nf) if np.isscalar(w) else curve(w, s.f)) for m in s.names(name.split(','))]

    def spring(s, pat, hz=3.0, damp=.35, amount=1.0, limit=55, sag=0.0): s._sp += [(n, hz, damp, amount, limit, sag) for n in s.names(pat.split(','))]

    # ---- evaluation
    def _local(s):
        n = len(s.J); T = np.repeat(s.LT[None], s.nf, 0); R = np.repeat(s.LR[None], s.nf, 0); S = np.ones((s.nf, n, 3)); g = lambda m, c: s.ch.get((m, c), 0)*np.ones(s.nf)
        for j, i in s.ix.items():
            if any((j, c) in s.ch for c in ('rx', 'ry', 'rz')):
                x, y, z = (np.radians(g(j, c))/2 for c in ('rx', 'ry', 'rz')); o = np.zeros(s.nf); q = qmul(np.stack([o, np.sin(y), o, np.cos(y)], -1), qmul(np.stack([np.sin(x), o, o, np.cos(x)], -1), np.stack([o, o, np.sin(z), np.cos(z)], -1))); R[:, i] = qmul(R[:, i], q)
            T[:, i] += qrot(R[:, i]*0+s.LR[i], np.stack([g(j, 'tx'), g(j, 'ty'), g(j, 'tz')], -1)) if any((j, c) in s.ch for c in ('tx', 'ty', 'tz')) else 0
            q = g(j, 'sq'); S[:, i] = (1+np.stack([g(j, 'sx'), g(j, 'sy'), g(j, 'sz')], -1))*(1+g(j, 's'))[:, None]*np.stack([1/np.sqrt(1+q), 1+q, 1/np.sqrt(1+q)], -1)
        return T, R, S

    def _world(s, T, R, upto=None):
        P = np.empty_like(T); Q = np.empty_like(R)
        for i, p in enumerate(s.par):
            if p < 0: P[:, i], Q[:, i] = T[:, i], R[:, i]
            else: P[:, i] = P[:, p]+qrot(Q[:, p], T[:, i]); Q[:, i] = qmul(Q[:, p], R[:, i])
        return P, Q

    def solve(s):
        for fn in s.post: fn(s)                                          # e.g. face.attach
        s.post = []
        T, R, S = s._local(); rest = {j.name: (np.array(j.pos, float), qnorm(j.rot)) for j in s.J}
        for name, pw, w, rot in s._pl:                              # loose things first, so hands can follow them
            i = s.ix[name]; p = s.par[i]; P, Q = s._world(T, R); t = P[:, i]*(1-w[:, None])+pw*w[:, None]; T[:, i] = qrot(qinv(Q[:, p]), t-P[:, p])
            if rot is not None:
                q = np.stack([qmul(glb.qeuler(*(r[f] for r in rot)), rest[name][1]) for f in range(s.nf)]); R[:, i] = qmul(qinv(Q[:, p]), np.stack([qslerp(Q[f, i], q[f], w[f]) for f in range(s.nf)]))
        for name, w in sorted(s._hg, key=lambda x: s.ix[x[0]]):
            i = s.ix[name]; p = s.par[i]; P, Q = s._world(T, R); own = qmul(qinv(s.LR[i]), R[:, i]); q = qmul(rest[name][1], own); R[:, i] = np.stack([qslerp(R[f, i], qmul(qinv(Q[f, p]), q[f]), w[f]) for f in range(s.nf)])
        for chain, tg, pos, pole, keep, wk in s._ik:
            P, Q = s._world(T, R); a, b, c = (s.ix[x] for x in chain); k = s.ix[tg]; rp, rq = rest[tg]; w = s.ch.get((chain[2], 'w'), np.ones(s.nf)) if wk is None else wk; goal = P[:, k]+qrot(Q[:, k], qrot(qinv(rq), pos-rp)); goal = P[:, c]+(goal-P[:, c])*w[:, None]
            l1 = np.linalg.norm(rest[chain[1]][0]-rest[chain[0]][0]); l2 = np.linalg.norm(rest[chain[2]][0]-rest[chain[1]][0]); pp = s.par[a]
            for f in range(s.nf):
                if w[f] <= 0: continue
                d = goal[f]-P[f, a]; L = np.linalg.norm(d); Lc = np.clip(L, abs(l1-l2)+1e-3, (l1+l2)*.9995); d = d/max(L, 1e-9); po = qrot(Q[f, pp], pole); po = po-d*(po @ d); po /= max(np.linalg.norm(po), 1e-9)
                x = (l1*l1-l2*l2+Lc*Lc)/(2*Lc); h = np.sqrt(max(l1*l1-x*x, 0)); el = P[f, a]+d*x+po*h; en = P[f, a]+d*Lc
                q1 = qmul(qfromto(P[f, b]-P[f, a], el-P[f, a]), Q[f, a]); r1 = qmul(qinv(Q[f, pp]), q1); b0 = el+0; dc = qrot(q1, qrot(qinv(Q[f, a]), P[f, c]-P[f, b])); q2 = qmul(qfromto(dc, en-b0), qmul(q1, R[f, b])); r2 = qmul(qinv(q1), q2)
                R[f, a], R[f, b] = r1, r2
                if keep:
                    q3 = qmul(qmul(Q[f, k], qinv(rq)), rest[chain[2]][1]); R[f, c] = qslerp(R[f, c], qmul(qinv(q2), qmul(q3, qmul(qinv(s.LR[c]), R[f, c]))), w[f])
        if s._sp: R = s._springs(T, R)
        return T, R, S

    def _springs(s, T, R):
        n = s.nf-1
        if s.section and not s.hold: a, b = s.section; seq = [*range(0, b), *range(a, b), *range(a, b), *range(a, b), *range(b, n+1)]; mark = len(range(0, b))+2*(b-a)
        elif s.loop: seq = [*range(0, n)]*4+[n]; mark = 3*n
        else: seq = [*range(n+1)]; mark = 0
        seq = np.array(seq); T2, R2 = T[seq].copy(), R[seq].copy(); sub = 4; dt = 1/glb.FPS/sub
        order = sorted(s._sp, key=lambda x: s.ix[x[0]]); P, Q = s._world(T2, R2)
        for name, hz, damp, amount, limit, sag in order:
            i = s.ix[name]; p = s.par[i]; P, Q = s._world(T2, R2); J = s.J[i]; tip = np.subtract(J.tip, J.pos) if J.tip else qrot(qnorm(J.rot), (0, 0, .2)); lt = qrot(qinv(qnorm(J.rot)), tip); D = qrot(Q[:, i], lt); goal = P[:, i]+D; L = np.linalg.norm(lt); w = 2*np.pi*hz
            x = goal[0].copy(); v = np.zeros(3); C = np.zeros((len(seq), 4)); C[0] = (0, 0, 0, 1)
            for f in range(1, len(seq)):
                for k in range(sub):
                    g = goal[f-1]+(goal[f]-goal[f-1])*((k+1)/sub); v = v+dt*(w*w*(g-x)-2*damp*w*v+np.array([0, -9.8*sag, 0])); x = x+dt*v
                    c = P[f-1, i]+(P[f, i]-P[f-1, i])*((k+1)/sub); e = x-c; x = c+e/max(np.linalg.norm(e), 1e-9)*L
                q = qfromto(D[f], x-P[f, i]); an = 2*np.degrees(np.arccos(np.clip(abs(q[3]), 0, 1)))*amount
                C[f] = qslerp((0, 0, 0, 1), q, min(1, amount*min(1, limit/max(an, 1e-6))))
            R2[:, i] = qmul(qinv(Q[:, p]), qmul(C, Q[:, i])) if p >= 0 else qmul(C, Q[:, i])
        out = R.copy(); idx = [s.ix[x[0]] for x in order]
        if s.section and not s.hold:
            a, b = s.section; out[:a] = R2[:a]; out[a:b] = R2[mark:mark+b-a]; out[b] = out[a]; out[b+1:] = R2[mark+b-a+1:]; early = R2[a]
            for i in idx:                                            # settle the wind-up into the steady loop
                for f in range(max(0, a-8), a): out[f, i] = qslerp(out[f, i], qmul(out[a, i], qmul(qinv(early[i]), out[f, i])), smooth(a-9, a, f))
        elif s.loop: out[:n] = R2[mark:mark+n]; out[n] = out[0]
        else: out = R2
        if s.hold:                                                   # waiting and pressing both start and end in exactly the same settled pose
            pins = (s.hold[0], *s.section); w = np.max([1-smooth(0, 6, np.abs(s.f-p)) for p in pins], 0)
            for i in idx:
                for f in np.nonzero(w)[0]: out[f, i] = qslerp(out[f, i], R[f, i], w[f])
        return out

    def clip(s, hits=()):
        T, R, S = s.solve()
        if s.loop:
            for a in (T, R, S): a[-1] = a[0]
        if s.section:
            a, b = s.section
            for x in (T, R, S):
                if np.abs(x[a]-x[b]).max() > .02: i = int(np.abs(x[a]-x[b]).max(-1).argmax()); print(f'[anim] warning: section ends differ at {s.J[i].name}')
        return glb.Clip((s.nf-1)/glb.FPS, s.loop, list(hits), {j.name: dict(T=T[:, i], R=R[:, i], S=S[:, i]) for i, j in enumerate(s.J)}, s.section, s.hold)
