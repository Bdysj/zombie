# art/pipeline: shared character kit (both teams)

Everything inside the kit uses glTF axes: Y up, +Z = where the character faces, metres, feet at y = 0.

| file | what | runs in |
|---|---|---|
| artkit/glb.py | write a skinned .glb + sidecar json; read one back and pose it | any Python with numpy |
| artkit/rig.py | poses, eased keys, spring overlap, loop helpers -> per-frame tracks | any |
| artkit/geo.py | SDF sculpting -> smooth low mesh, leaves/petals/tubes with thickness, UV packing, AO | Blender |
| artkit/face.py | eyes and eyelids that fit and really shut (upper lid, lower lid, lash line), shared by both teams | Blender |
| artkit/sketch.py, pitch.py | colour blockout as .glb and one approval picture (views, 100 px silhouettes next to team mates, key poses) before any painting | Blender / normal Python |
| artkit/paint.py | paint base/normal/ORM/emissive per texel from position, normal, leaf coordinates, AO | any |
| artkit/blender.py | Blender armature / objects / actions -> glb.py data | Blender |
| artkit/render.py, sheet.py | contact sheets straight from the finished .glb, same light and camera for both teams | normal Python |
| closeup.py, lineup.py | faces and poses large; all characters side by side at game size | normal Python |
| validate.mjs | Khronos glTF validator + the rules of CONTRACT.md | node |

## Minimal use
```python
import sys; sys.path.insert(0, r'<repo>/art/pipeline')
from artkit import glb
joints = [glb.Joint('root', None, (0,0,0)), glb.Joint('hips', 'root', (0,.4,0)), ...]      # rest position in WORLD space; optional rot = world rest quaternion
parts  = [glb.Part('body', verts, normals, uvs, tris, joint_idx, weights, material=0), glb.Part('bucket', ...)]   # one mesh node each, one skin
mats   = [glb.Material('skin', base='x_base.png', normal='x_normal.png', orm='x_orm.png'), ...]                  # max 3
clips  = {'attack': glb.Clip(0.8, loop=False, hits=[10], tracks={'hips': dict(T=(n,3), R=(n,4), S=(n,3))})}    # n = length*30+1, LOCAL values, any of T/R/S
attach = {'muzzle': ('head', (0,.9,.3)), ...}                                              # joint, world rest position
glb.write('art/out/zombies/normal.glb', joints, parts, mats, clips, attach)               # writes normal.cues.json too
```
`hits` are FRAME numbers (30 fps). The ultimate also needs `section=(first, last)`: the frames that repeat; both frames must have the same pose. Both go to `<id>.cues.json`.
UVs: v = 0 is the top row of the image. Tangents are computed when you do not pass them. Normal maps: OpenGL style (green = up in the image).

## Joints with a fixed meaning
| joint | meaning |
|---|---|
| `aim` | child of the root, everything that turns towards a target hangs below it; feet, roots and ground leaves do not. No clip animates it. The engine may multiply its rest rotation with a turn about Y of up to +-80 degrees, in any clip. |

## Order of work for a new character
1. Shapes and joints only, then `sketch.save()` and three clips: idle, attack, ultimate. `pitch.py` makes the approval picture. Stop there until it is approved.
2. `closeup.py` on the face, then paint, then the other clips. Plants: ready parts in art/plants/parts.py, motion templates in art/plants/moves_kit.py.
3. `sheet.py`, `lineup.py`, `validate.mjs`.
`A.hang('cord')` in rig.py keeps something on a string upright whatever its parents do; add `A.spring` for the swing.

## Ultimates: two kinds
**Rhythm** (pea, nut, sunflower): `section=(first, last)` repeats by itself, hits lie anywhere inside.

**Press** (frost; later melon-pult and others where the player taps targets): nothing happens on its own beat, every tap plays one short piece.
```
0 ....... h0 ======== a ---x------------ b ........ end
  wind-up    hold       press (hit x)       finish
Anim(J, n, section=(a, b), hold=(h0, a))        cues: "ultimate": {"hold":[h0,a], "loop":[a,b], "hits":[x]}
```
- Frames h0, a and b have the same pose: tense, ready to go. The hold is a loop with a small tremble; no wind-up inside the press, the tension is the wind-up.
- The hit x is at most 3 frames after a, and the body already moves on frame a+1. The rest up to b is the rebound, about 15 frames in total.
- Playback: after the wind-up repeat h0..a until a tap. Tap: go to a at once, whatever is playing, blending 1 to 2 frames. At b go back to the hold. A tap during the rebound restarts at a.
- When time is up or no taps are left, let the current press reach b (or blend from the hold) and play b..end.

## Look and check
```
python art/pipeline/sheet.py art/out/plants/pea.glb --out <scratch> --tag r1            # turntable + clay + silhouette + 120 px game view, and all clips
python art/pipeline/sheet.py ... --only clips --clips attack,death --big --frames 18    # one large strip per clip
python art/pipeline/closeup.py art/out/plants/pea.glb --out x.png --at=0,.78,0 --height .5 --views=-45,-90 --pose=lidR=10,0,5   # big pictures, try a pose without a rebuild
python art/pipeline/lineup.py art/out/plants/*.glb --out x.png     # everybody from the game camera at 100 px: moon, tower light, back light, grey, silhouette
node   art/pipeline/validate.mjs art/out/plants/*.glb
```
