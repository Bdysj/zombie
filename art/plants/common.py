"""Shared look of all plants: seed eyes, waxy leaves, colour-tinted occlusion."""
import os, sys, tempfile
import numpy as np
from artkit import paint as C


def tex_dir():
    """working textures live outside the repository; the .glb carries its own copy"""
    d = os.environ.get('ART_TMP') or os.path.join(tempfile.gettempdir(), 'zombie-art'); os.makedirs(d, exist_ok=True); return d


def tint_ao(col, ao, strength=1.0):
    """creases go darker, more saturated and slightly bluer instead of grey"""
    a = (1-(1-np.clip(ao, 0, 1))*strength*.85)[:, None]; return col*np.concatenate([a**1.25, a**.85, a**1.1], 1)


def shade(m, stops, x): return tint_ao(C.ramp(x, stops), m.ao)


def paint_leaf(c, pat, deep, mid, edge, n=4, glow='#dff58a', gold=0.0, long=False):
    """dark at the root, light and yellow towards the thin edge, raised pale veins that carry the glow. long=True: parallel veins from base to tip (lilies, grasses)"""
    m = c.sel(pat); s, t = m.s, m.t; v = (C.step(.10, .03, np.abs(np.abs(s)*n/2-np.round(np.abs(s)*n/2))/(n/2)*2.2)*C.step(.93, .80, np.abs(s))*C.step(.98, .85, t) if long else C.veins(s, t, n, width=.075))*np.where(m.side > .5, 1, .6 if long else 0); g = C.ramp(t, [(0, deep), (.45, mid), (1, C.mix(mid, edge, .55))]); rim = C.step(.62, 1.0, np.abs(s))*.55+C.step(.8, 1, t)*.35
    g = C.mix(g, edge if not isinstance(edge, str) else C.lin(edge), rim); g = C.mix(g, C.lin(edge), .5*v); g = C.mix(g, C.hsv(g, 1.05, .90), 1-m.side)
    m.col = tint_ao(g, m.ao); m.height = .0022*v-.0012*np.abs(s); m.rough = .40+.08*(1-m.side); m.glow = C.lin(glow)*(.6*C.step(.25, .9, v)*C.step(0, .12, t))[:, None]; m.put(); return m


def stroke(x, y, a, b, w0, w1=None):
    """soft brush stroke from a to b in face coordinates, half widths w0 -> w1; for eyebrows"""
    a, b = np.array(a, float), np.array(b, float); d = b-a; t = np.clip(((x-a[0])*d[0]+(y-a[1])*d[1])/(d @ d), 0, 1); w = w0+((w0 if w1 is None else w1)-w0)*t; return C.step(w, w*.55, np.hypot(x-a[0]-t*d[0], y-a[1]-t*d[1]))


def paint_seed_eyes(c, *names, warm='#ffcf7a', shape=None, skin=None, light=(-.28, .36, .27)):
    """whole dark glossy seed with ONE warm highlight; it is also in the glow map, so it survives any light.
    shape(out, y) -> positive inside: cuts the seed to another outline on the round ball (out = towards the ear, y up, both -1..1); the rest takes the skin colour.
    light = x, y, radius of the highlight. The four plants must not share one eye: change size, shape, distance, height and brows together."""
    for n in names:
        m = c.sel(n); p = m.polar*np.pi; x, y = m.lx, m.ly; front = p < np.pi/2; o = np.hypot(x, y); hi = C.step(light[2]*1.12, light[2]*.82, np.hypot(x-light[0], (y-light[1])/1.10))*front; bounce = C.step(.0, -.95, y)*C.step(.55, .95, o)*C.step(1.02, .9, o)
        ins = np.ones(m.n) if shape is None else C.step(-.05, .05, shape(x*(-1 if n.endswith('R') else 1), y))*front
        g = C.mix(C.lin('#1c1016'), C.lin('#5b3320'), .9*C.step(.1, -.9, y)*C.step(.2, .9, o)); g = C.mix(g, C.lin('#ffe6b4'), hi); m.col = g if shape is None else C.mix(C.lin(skin), g, ins); m.rough = .10 if shape is None else .52-.42*ins
        m.glow = (C.lin('#ffdf9e')*hi[:, None]*.80+C.lin(warm)*(.10*bounce*front)[:, None])*ins[:, None]; m.put()


def paint_bark(c, *names, glow=.45, line=None):
    """living wood: grain along the length, warm brown, pale sap lines that carry the glow. line(m) -> 0..1 says where they run; none by default"""
    m = c.sel(*names); P = m.P; n = C.fbm(P*[1, .4, 1], 15, 3, 5); az = C.fbm(P*[3.2, .5, 3.2], 9, 2, 11); rg = np.abs(np.sin(az*26)); vn = np.zeros(m.n) if line is None else line(m); up = np.clip(m.N[:, 1]*.5+.5, 0, 1)
    g = C.ramp(.30+.35*up+.5*(n-.5), [(0, '#4e3620'), (.45, '#7f5b32'), (1, '#b08a52')]); g = C.mix(g, C.lin('#3a2614'), .45*C.step(.35, .08, rg)); g = C.mix(g, C.lin('#cdb868'), .45*vn); m.col = tint_ao(g, m.ao); m.height = .004*rg; m.rough = .74; m.glow = C.lin('#ffd77a')*(glow*vn)[:, None]; m.put(); return m
