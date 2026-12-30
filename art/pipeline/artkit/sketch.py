"""Quick colour blockouts: judge silhouette, proportions and key poses before unwrapping, AO and painting.

    from artkit import sketch
    sketch.save(out, shapes, {'bell': ('#fff8e2', '#8FE9FF'), 'leaf*': '#5aa546', '*': '#cccccc'}, joints, clips)
Every shape gets one colour, or a gradient (top, bottom) over its own height. First matching pattern wins. The result is a normal .glb:
sheet.py, closeup.py and lineup.py work on it. It has no normal map and no attach nodes, so validate.mjs will complain; that is fine for a sketch.
"""
import fnmatch, os, tempfile
import numpy as np
from . import glb, rig as K, paint as C


def save(out, shapes, colors, joints, clips=None, rough=.55, attach=None):
    n = len(shapes); im = np.zeros((64, n*8, 3))
    for i, s in enumerate(shapes):
        c = next((v for k, v in colors.items() if fnmatch.fnmatchcase(s.name, k)), '#b0b0b0'); a, b = (c, c) if isinstance(c, str) else c
        im[:, i*8:i*8+8] = C.srgb(C.ramp(np.linspace(0, 1, 64), [(0, a), (1, b)]))[:, None]; y = s.v[:, 1]; t = (y.max()-y)/max(np.ptp(y), 1e-6); s.uv = np.stack([np.full(len(y), (i+.5)/n), .02+.96*t], 1); s.mat = 0
    p = os.path.join(os.environ.get('ART_TMP') or tempfile.gettempdir(), os.path.basename(out)[:-4]+'_palette.png'); C.png(p, im)
    clips = clips or {'idle': glb.Clip(1.0, True)}
    return glb.write(out, joints, K.parts(shapes, joints), [glb.Material('sketch', p, rough=rough, metal=0.)], clips, attach or {})
