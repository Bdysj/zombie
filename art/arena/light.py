"""The light of native/crates/stage/src/look.rs, so that baked pictures and the game agree. Moon light."""
import numpy as np
U = lambda v: np.asarray(v, float)/np.linalg.norm(v)
MOON, MOON_C = U((-.52, .86, -.36)), np.array([.86, 1.02, 1.42]); FILL, FILL_C = U((.32, .42, .85)), np.array([.98, .78, .56]); SKY, EARTH = np.array([.30, .36, .54]), np.array([.24, .19, .20])
CLEAR = np.array([.012, .015, .026])
GROUND = SKY+MOON_C*MOON[1]+FILL_C*.5            # what ground.wesl multiplies the paint with where nothing casts a shadow
def Lstar(lin): y = np.asarray(lin) @ [.2126, .7152, .0722]; return np.where(y > .008856, 116*np.cbrt(np.maximum(y, 0))-16, 903.3*y)
def baked(albedo, n, ao, sun):
    """final colour of a standing thing, same formula as char.wesl without gloss"""
    m = np.clip(n @ MOON*.72+.28, 0, 1)*(.30+.70*sun); f = np.clip(n @ FILL*.6+.4, 0, 1); a = EARTH+(SKY-EARTH)*(n[:, 1:2]*.5+.5); return albedo*(a*ao[:, None]+MOON_C*m[:, None]+FILL_C*(f*(.6+.4*ao))[:, None])
