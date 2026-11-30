"""Pack battle actions from the existing Dolphin Rider and Dancing Zombie artwork."""

import hashlib
import json
import math

from PIL import Image

from prepare_classic_zombie_previews import CATALOG, OUTPUT, ROOT, SOURCE, read_clip


def pack(character, folder, actions):
    clips = []
    for action, filename in actions.items():
        source = SOURCE / folder / filename
        frames, durations, _ = read_clip(source)
        clips.append((action, source, [f.crop(f.getbbox()) if f.getbbox() else f for f in frames], durations))

    width = max(f.width for _, _, frames, _ in clips for f in frames)
    height = max(f.height for _, _, frames, _ in clips for f in frames)
    count = sum(len(frames) for _, _, frames, _ in clips)
    cols = math.ceil(math.sqrt(count))
    rows = math.ceil(count / cols)
    padding = 2
    tile_w, tile_h = width + padding * 2, height + padding * 2
    atlas = Image.new('RGBA', (cols * tile_w, rows * tile_h))
    target = OUTPUT / f'{character}-skill-atlas.png'
    entries, first = {}, 0
    for action, source, frames, durations in clips:
        for tile, frame in enumerate(frames, first):
            x = tile % cols * tile_w + padding + (width - frame.width) // 2
            y = tile // cols * tile_h + padding + height - frame.height
            atlas.alpha_composite(frame, (x, y))
        entries[f'{character}-{action}'] = dict(
            file=target.relative_to(CATALOG).as_posix(), cols=cols, rows=rows,
            width=width, height=height, cellWidth=tile_w, cellHeight=tile_h, padding=padding,
            firstFrame=first, frameCount=len(frames), durations=durations, totalMs=sum(durations),
            loop=action in ('mount-walk', 'mount-swim', 'moonwalk', 'show-dance'), origin='source',
            source=source.relative_to(ROOT).as_posix(), sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
        )
        first += len(frames)
    atlas.save(target, optimize=True)
    return entries


def pack_dolphin():
    parts = ROOT / 'assets/pvz1/raw/original/reanim'
    textures = {}
    for part in ('dolphinbody1', 'dolphinbody2', 'dolphinfin1'):
        with Image.open(parts / f'Zombie_dolphinrider_{part}.png') as source:
            textures[part] = source.convert('RGBA')
    pose = Image.new('RGBA', (128, 84))
    for part, position in [('dolphinbody2', (80, 16)), ('dolphinbody1', (0, 1)), ('dolphinfin1', (47, 46))]:
        pose.alpha_composite(textures[part], position)
    pose.crop(pose.getbbox()).save(OUTPUT / 'dolphin-water-phantom.png', optimize=True)


if __name__ == '__main__':
    path = CATALOG / 'atlases.json'
    atlas = json.loads(path.read_text(encoding='utf-8'))
    atlas.update(pack('classic-dolphin-rider', 'DolphinRiderZombie', {
        'mount-walk': 'Walk1.gif', 'mount-swim': 'Walk2.gif', 'mount-lift': 'Jump2.gif', 'mount-land': 'Jump3.gif',
    }))
    atlas.update(pack('classic-dancing-zombie', 'DancingZombie', {
        'moonwalk': 'DancingZombie.gif', 'show-dance': 'Dancing.gif', 'summon': 'Summon.gif',
    }))
    path.write_text(json.dumps(atlas, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    pack_dolphin()
    glove = ROOT / 'assets/pvz1/raw/original/reanim/Zombie_dancer_innerarm_hand.png'
    with Image.open(glove) as image:
        image.save(OUTPUT / 'dance-king-glove.png', optimize=True)
