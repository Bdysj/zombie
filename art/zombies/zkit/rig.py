"""Skeleton shared by every humanoid. Positions come from Body/Head, so proportions carry over for free.
Character files work in Blender axes; joints are converted to glTF axes (y up, +z front) here."""
import numpy as np

DIGITS = ("index", "middle", "ring", "thumb")


def gl(p):
    p = np.asarray(p, dtype=np.float64)
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def humanoid(B, H, hs=1.0):
    """[(name, parent, position in Blender axes)]"""
    J, O = B.J, B.head_o
    out = [("root", None, (0, 0, 0)), ("hips", "root", J["hips"]), ("spine", "hips", J["spine"]), ("chest", "spine", J["chest"]),
           ("neck", "chest", J["neck"]), ("head", "neck", J["head"]), ("jaw", "head", O + H.hinge * hs)]
    for s, n in ((1, "L"), (-1, "R")):
        e = O + H.eye[s] * hs
        out += [("eye." + n, "head", e), ("lid." + n, "head", e), ("brow." + n, "head", e + np.array([0, -.03, .05]) * hs)]
    for n in ("L", "R"):
        out += [("clav." + n, "chest", J["clav." + n]), ("uparm." + n, "clav." + n, J["shoulder." + n]),
                ("foarm." + n, "uparm." + n, J["elbow." + n]), ("hand." + n, "foarm." + n, J["wrist." + n])]
        for d in DIGITS:
            out += [(d + "1." + n, "hand." + n, J[d + "1." + n]), (d + "2." + n, d + "1." + n, J[d + "2." + n])]
        out += [("thigh." + n, "hips", J["hip." + n]), ("shin." + n, "thigh." + n, J["knee." + n]),
                ("foot." + n, "shin." + n, J["ankle." + n]), ("toe." + n, "foot." + n, J["toe." + n])]
    return out
