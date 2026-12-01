"""Render existing Reanim tracks and package audited menu previews with Pillow."""

import json
import math
import sys
import xml.etree.ElementTree as ET
from functools import cache
from statistics import median

from PIL import Image

from prepare_classic_plant_previews import write_atlas
from prepare_classic_zombie_previews import CATALOG, ROOT, read_clip


PVZ = ROOT / 'assets/pvz1'
ORIGINAL = PVZ / 'raw/original/reanim'
CLASSIC = PVZ / 'raw/web-classic/663/images'
OUTPUT = CATALOG / 'reanim-previews'
DEFAULTS = dict(x=0, y=0, kx=0, ky=0, sx=1, sy=1, f=0, a=1)

PLANTS = (
    ('classic-cherry-bomb', '樱桃炸弹', 'CherryBomb', 'CherryBomb', '引爆', 'explode', 'Boom.gif'),
    ('classic-jalapeno', '火爆辣椒', 'Jalapeno', 'Jalapeno', '点燃', 'explode', 'JalapenoAttack.gif'),
    ('classic-tangle-kelp', '缠绕水草', 'TangleKlep', 'Tanglekelp', '抓取', 'grab', 'splash.reanim'),
)

ZOMBIES = (
    ('classic-buckethead', '铁桶僵尸', 'BucketheadZombie', 'BucketheadZombie.gif', 'BucketheadZombieAttack.gif', 'death'),
    ('classic-conehead', '路障僵尸', 'ConeheadZombie', 'ConeheadZombie.gif', 'ConeheadZombieAttack.gif', 'death'),
    ('classic-cone-ducky', '路障救生圈僵尸', 'DuckyTubeZombie2', 'Walk2.gif', 'Attack.gif', 'waterdeath'),
    ('classic-bucket-ducky', '铁桶救生圈僵尸', 'DuckyTubeZombie3', 'Walk2.gif', 'Attack.gif', 'waterdeath'),
    ('classic-flag-zombie', '旗帜僵尸', 'FlagZombie', 'FlagZombie.gif', 'FlagZombieAttack.gif', 'death'),
    ('shield', '护盾僵尸', 'ScreenDoorZombie', 'ScreenDoorZombie.gif', 'ScreenDoorZombieAttack.gif', 'death'),
)


@cache
def resources():
    return json.loads((PVZ / 'catalog/resource-map.json').read_text(encoding='utf-8'))


@cache
def texture(image_id):
    path = resources()[image_id.upper()]['path']
    with Image.open(ROOT / path) as image:
        return image.convert('RGBA')


@cache
def timeline(path):
    doc = ET.fromstring('<reanim>' + path.read_text(encoding='utf-8-sig') + '</reanim>')
    tracks = []
    for track in doc.findall('track'):
        state = DEFAULTS.copy()
        frames = []
        for frame in track.findall('t'):
            for part in frame:
                if part.tag == 'i' and part.text:
                    state['i'] = part.text
                elif part.tag in DEFAULTS:
                    state[part.tag] = float(part.text)
            frames.append(state.copy())
        tracks.append((track.findtext('name'), frames))
    return float(doc.findtext('fps', '12')), tracks


def affine_layer(frame):
    image = texture(frame['i'])
    x, y = frame['x'], frame['y']
    kx, ky = map(math.radians, (frame['kx'], frame['ky']))
    a, b = math.cos(kx) * frame['sx'], -math.sin(ky) * frame['sy']
    c, d = math.sin(kx) * frame['sx'], math.cos(ky) * frame['sy']
    det = a * d - b * c
    if abs(det) < 1e-8:
        return None

    corners = [(x + a * u + b * v, y + c * u + d * v)
               for u in (0, image.width) for v in (0, image.height)]
    left = math.floor(min(p[0] for p in corners))
    top = math.floor(min(p[1] for p in corners))
    right = math.ceil(max(p[0] for p in corners))
    bottom = math.ceil(max(p[1] for p in corners))
    dx, dy = left - x, top - y
    inverse = (d / det, -b / det, (d * dx - b * dy) / det,
               -c / det, a / det, (a * dy - c * dx) / det)
    layer = image.transform((right - left, bottom - top), Image.Transform.AFFINE, inverse,
                            resample=Image.Resampling.BICUBIC)
    if frame['a'] < 1:
        layer.putalpha(layer.getchannel('A').point(lambda value: round(value * frame['a'])))
    return layer, left, top


def render_clip(path, marker, *, omit_tracks=()):
    fps, tracks = timeline(path)
    if marker:
        marker_frames = next(frames for name, frames in tracks if name.casefold() == marker.casefold())
        indices = [i for i, frame in enumerate(marker_frames) if frame['f'] >= 0]
    else:
        indices = list(range(max(len(frames) for _, frames in tracks)))
    if len(indices) < 2 or indices != list(range(indices[0], indices[-1] + 1)):
        raise ValueError(f'Expected one contiguous multiframe clip in {path.name}: {marker}')

    frames = []
    bounds = []
    for index in indices:
        layers = []
        for name, track in tracks:
            if name in omit_tracks or index >= len(track):
                continue
            frame = track[index]
            if not frame.get('i') or frame['f'] < 0 or frame['a'] <= 0:
                continue
            if frame['f'] != 0:
                raise ValueError(f'Unsupported image cel in {path.name}:{index}')
            tile = affine_layer(frame)
            if tile is not None:
                layers.append(tile)
                layer, x, y = tile
                box = layer.getbbox()
                if box:
                    bounds.append((x + box[0], y + box[1], x + box[2], y + box[3]))
        frames.append(layers)
    if not bounds:
        raise ValueError(f'No visible frames in {path.name}: {marker}')
    left = min(box[0] for box in bounds)
    top = min(box[1] for box in bounds)
    size = (max(box[2] for box in bounds) - left, max(box[3] for box in bounds) - top)
    images = []
    for layers in frames:
        image = Image.new('RGBA', size)
        for layer, x, y in layers:
            image.alpha_composite(layer, (x - left, y - top))
        images.append(image)
    durations = [round((i + 1) * 1000 / fps) - round(i * 1000 / fps) for i in range(len(images))]
    return (images, durations, (0, 0, *size)), indices


def add_atlas(atlases, character, action, path, marker=None, *, key=None, **playback):
    key = key or f'reanim-{character["id"]}-{action}'
    character['clips'][action] = key
    if key in atlases:
        return
    if path.suffix == '.reanim':
        clip, indices = render_clip(path, marker)
        provenance = dict(sourceFrameStart=indices[0], sourceFrameEnd=indices[-1] + 1,
                          reanimTrack=marker)
    else:
        clip, provenance = read_clip(path), {}
    meta = write_atlas(key, path, clip, output_dir=OUTPUT)
    meta.update(provenance, **playback)
    atlases[key] = meta


def card(character_id, name, folder, category, source, *, output_dir=OUTPUT):
    portrait = output_dir / f'{character_id}.png'
    with Image.open(folder / '0.gif') as image:
        rgba = image.convert('RGBA')
        rgba.crop(rgba.getbbox()).save(portrait, optimize=True)
    return dict(id=character_id, name=name, category=category, pixelArt=False,
                facing='left' if category == 'zombie' else 'right', clips={},
                source=source.relative_to(ROOT).as_posix(), portrait=portrait.relative_to(CATALOG).as_posix())


DUCK_IDS = {'classic-cone-ducky', 'classic-bucket-ducky'}
DUCK_CANVAS = (140, 136)
DUCK_WATERLINE = 124


def duck_clip(path, idle=False):
    frames, durations, _ = read_clip(path)
    cleaned, anchors = [], []
    for frame in frames:
        pixels = list(frame.getdata())
        width, height = frame.size
        ring = []
        for i, (red, green, blue, alpha) in enumerate(pixels):
            if green > 175 and red < 84 and blue < 84 and green > (red + blue) * 2:
                pixels[i] = (0, 0, 0, 0)
            x, y = i % width, i // width
            if y >= height * .62 and alpha > 127 and red > 160 and 125 < green < red * 1.14 and blue < green * .65:
                ring.append((x, y))
        frame.putdata(pixels)
        left, right = min(x for x, _ in ring), max(x for x, _ in ring)
        anchors.append(((left + right) / 2, max(y for _, y in ring)))
        cleaned.append(frame)
    shift_x = round(DUCK_CANVAS[0] / 2 - median(x for x, _ in anchors))
    shift_y = round(DUCK_WATERLINE - median(y for _, y in anchors))
    aligned = []
    for frame in cleaned:
        canvas = Image.new('RGBA', DUCK_CANVAS)
        canvas.paste(frame, (shift_x, shift_y))
        aligned.append(canvas)
    if idle:
        durations = [round(duration * 1.55) for duration in durations]
    return aligned, durations, (0, 0, *DUCK_CANVAS)


def repair_armored_ducky(characters, atlases):
    source = ORIGINAL / 'Zombie.reanim'
    for character_id, name, folder_name, _, _, _ in ZOMBIES:
        if character_id not in DUCK_IDS:
            continue
        folder = CLASSIC / 'Zombies' / folder_name
        character = next((c for c in characters if c['id'] == character_id), None)
        if character is None:
            character = card(character_id, name, folder, 'zombie', source)
            characters.append(character)
        character['actionLabels'] = dict(walk='游泳', attack='啃咬', death='下沉')
        write_duck_clips(folder, character_id, atlases, character)
        add_atlas(atlases, character, 'death', source, 'anim_waterdeath', key='reanim-shared-zombie-waterdeath')
    write_duck_clips(CLASSIC / 'Zombies' / 'DuckyTubeZombie1', 'armored-ducky-bare', atlases)


def write_duck_clips(folder, character_id, atlases, character=None):
    for action, filename in (('idle', 'Walk2.gif'), ('walk', 'Walk2.gif'), ('attack', 'Attack.gif')):
        path = folder / filename
        clip = duck_clip(path, idle=action == 'idle')
        key = f'reanim-{character_id}-{action}'
        atlases[key] = dict(write_atlas(key, path, clip, output_dir=OUTPUT), loop=action != 'attack',
                            battleBodyHeight=103, battleBottom=DUCK_CANVAS[1]-DUCK_WATERLINE)
        if character:
            character['clips'][action] = key
            if action == 'idle':
                pose = clip[0][0]
                pose.crop(pose.getchannel('A').getbbox()).save(OUTPUT / f'{character_id}.png', optimize=True)


def update_catalog(armored_only=False):
    characters_file = CATALOG / 'characters.json'
    atlases_file = CATALOG / 'atlases.json'
    characters = json.loads(characters_file.read_text(encoding='utf-8'))
    atlases = json.loads(atlases_file.read_text(encoding='utf-8'))
    if armored_only:
        repair_armored_ducky(characters, atlases)
        write_catalog(characters_file, atlases_file, characters, atlases)
        return
    characters = [c for c in characters if not c['portrait'].startswith('reanim-previews/')]
    atlases = {key: clip for key, clip in atlases.items() if not clip['file'].startswith('reanim-previews/')}
    OUTPUT.mkdir(exist_ok=True)
    for character_id, name, folder_name, stem, label, action, exit_file in PLANTS:
        folder = CLASSIC / 'Plants' / folder_name
        source = ORIGINAL / f'{stem}.reanim'
        character = card(character_id, name, folder, 'plant', source)
        character['actionLabels'] = dict(attack=label, death='退场')
        add_atlas(atlases, character, 'idle', source, 'anim_idle', loop=True)
        add_atlas(atlases, character, 'attack', source, f'anim_{action}', nextAction='death')
        exit_path = (ORIGINAL if exit_file.endswith('.reanim') else folder) / exit_file
        add_atlas(atlases, character, 'death', exit_path, clearOnEnd=True)
        characters.append(character)
    source = ORIGINAL / 'Zombie.reanim'
    for character_id, name, folder_name, walk, attack, death in ZOMBIES:
        if character_id in DUCK_IDS:
            continue
        folder = CLASSIC / 'Zombies' / folder_name
        character = card(character_id, name, folder, 'zombie', source)
        add_atlas(atlases, character, 'idle', folder / '1.gif', loop=True)
        add_atlas(atlases, character, 'walk', folder / walk, loop=True)
        add_atlas(atlases, character, 'attack', folder / attack)
        add_atlas(atlases, character, 'death', source, f'anim_{death}', key=f'reanim-shared-zombie-{death}')
        characters.append(character)
    repair_armored_ducky(characters, atlases)
    write_catalog(characters_file, atlases_file, characters, atlases)


def write_catalog(characters_file, atlases_file, characters, atlases):
    if len({character['id'] for character in characters}) != len(characters):
        raise ValueError('Duplicate preview character IDs')
    for path, data in ((characters_file, characters), (atlases_file, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    update_catalog(armored_only='--armored-ducky-only' in sys.argv)
