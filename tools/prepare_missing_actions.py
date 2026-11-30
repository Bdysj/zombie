"""Recover unused local sprite frames and package the remaining character actions."""
import argparse
import hashlib
import io
import json
import math
import random
import zipfile
from functools import cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageStat

from prepare_classic_plant_previews import write_atlas
from prepare_classic_zombie_previews import CATALOG, ROOT
from prepare_completed_previews import smooth

OUTPUT = CATALOG / 'recovered-actions'
CATALOG_PATH = CATALOG / 'characters.json'
ATLAS_PATH = CATALOG / 'atlases.json'
BASE_PATH = ROOT / 'game/assets/atlases.json'


def read_manifest(path):
    return json.loads(path.read_text(encoding='utf-8'))


@cache
def atlas_image(path):
    with Image.open(path) as image:
        return image.convert('RGBA')


def atlas_frames(meta, base=CATALOG):
    image = atlas_image(base / meta['file'])
    frames = []
    for i in range(meta.get('firstFrame', 0), meta.get('firstFrame', 0) + meta['frameCount']):
        x = i % meta['cols'] * meta['cellWidth'] + meta['padding']
        y = i // meta['cols'] * meta['cellHeight'] + meta['padding']
        frames.append(image.crop((x, y, x + meta['width'], y + meta['height'])))
    return frames


def unpack_image(archive, member):
    with Image.open(io.BytesIO(archive.read(member))) as image:
        return image.convert('RGBA')


def strip(image, width, height):
    return [image.crop((x, y, x + width, y + height))
            for y in range(0, image.height - height + 1, height)
            for x in range(0, image.width - width + 1, width)]


def named_frames(archive, stem):
    path = stem + '.png'
    index = json.loads(archive.read(stem + '.json'))['frames']
    if isinstance(index, dict):
        index = index.values()
    sheet = unpack_image(archive, path)
    frames, durations = [], []
    for entry in index:
        f = entry['frame']
        frames.append(sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])))
        durations.append(entry['duration'])
    return frames, durations


def tempo(count, fps):
    return [round(1000 * (n + 1) / fps) - round(1000 * n / fps) for n in range(count)]


def alpha(frame, opacity):
    result = frame.copy()
    result.putalpha(result.getchannel('A').point(lambda value: round(value * opacity)))
    return result


def finish(frames, durations):
    return (frames + [alpha(frames[-1], level) for level in (.76, .50, .24, 0)],
            durations + [48] * 4)


def resembles(a, b):
    sample = a.crop(a.getbbox()).resize((32, 32), Image.Resampling.BILINEAR)
    target = b.crop(b.getbbox()).resize((32, 32), Image.Resampling.BILINEAR)
    return sum(ImageStat.Stat(ImageChops.difference(sample, target)).mean)


def authored_take(cid, archive):
    if cid == 'woodland-mushroom':
        member = 'mushroom/mushroom-death.png'
        frames, durations = named_frames(archive, member.removesuffix('.png'))
        reference, _ = named_frames(archive, 'mushroom/mushroom-idle')
    elif cid == 'umber-mushroom':
        directory = 'Monsters_Creatures_Fantasy/Mushroom/'
        member = directory + 'Death.png'
        frames = strip(unpack_image(archive, member), 150, 150)
        reference = strip(unpack_image(archive, directory + 'Idle.png'), 150, 150)
        durations = tempo(len(frames), 9)
    elif cid == 'snapping-vine':
        directory = 'Carnivorous Plant/Original/'
        member = directory + 'Sheets/Death.png'
        frames = strip(unpack_image(archive, member), 64, 64)
        reference = strip(unpack_image(archive, directory + 'Sheets/Idle.png'), 64, 64)
        with Image.open(io.BytesIO(archive.read(directory + 'Preview/Death.gif'))) as preview:
            durations = [(preview.seek(i), preview.info['duration'])[1] for i in range(preview.n_frames)]
    elif cid == 'mire-zombie':
        directory = 'Zombie - Fully Animated/Zombie - '
        member = directory + 'Death - Small.png'
        frames = strip(unpack_image(archive, member), 384, 288)
        reference = strip(unpack_image(archive, directory + 'Idle Battle - Small.png'), 384, 288)
        durations = tempo(len(frames), 60)
    elif cid == 'nes-zombie':
        member = 'NES Zombie Free Files/Death/NES_Zombie_Death_West_strip4.png'
        frames = strip(unpack_image(archive, member), 24, 32)
        reference = strip(unpack_image(archive, member.replace('Death', 'Idle')), 16, 32)
        durations = [160, 135, 160, 185]
    else:
        model = 'male' if cid.startswith('male-') else 'female'
        directory = f'png/{model}/'
        member = directory + 'Dead (1).png'
        frames = [unpack_image(archive, directory + f'Dead ({i}).png') for i in range(1, 13)]
        reference = [unpack_image(archive, directory + 'Idle (1).png')]
        durations = [90] * len(frames)
    count = max(i for i, frame in enumerate(frames) if frame.getbbox()) + 1
    return member, frames[:count], durations[:count], reference


def align(frames, authored_idle, idle, pixel=False, match_first=False):
    mirror = Image.Transpose.FLIP_LEFT_RIGHT
    base = authored_idle[0]
    reverse = resembles(base.transpose(mirror), idle) < resembles(base, idle)
    if reverse:
        frames = [frame.transpose(mirror) for frame in frames]
        base = base.transpose(mirror)
    ref = frames[0] if match_first else base
    ax, ay, bx, by = ref.getbbox()
    left, top, right, bottom = idle.getbbox()
    scale = 1 if pixel else (bottom - top) / (by - ay)
    ox = round((left + right - (ax + bx) * scale) / 2)
    oy = round(bottom - by * scale)
    mode = Image.Resampling.NEAREST if pixel else Image.Resampling.LANCZOS
    sized = [f.resize((round(f.width * scale), round(f.height * scale)), mode) for f in frames]
    bounds = [f.getbbox() for f in sized if f.getbbox()]
    xpad = max(0, -min(b[0] for b in bounds) - ox, max(b[2] for b in bounds) + ox - idle.width)
    top_pad = max(0, -min(b[1] for b in bounds) - oy)
    bottom_pad = max(0, max(b[3] for b in bounds) + oy - idle.height)
    size = (idle.width + 2 * xpad, idle.height + top_pad + bottom_pad)
    result = []
    for frame in sized:
        stage = Image.new('RGBA', size)
        stage.alpha_composite(frame, (ox + xpad, oy + top_pad))
        result.append(stage)
    return result, bottom_pad


def glassjaw_departure(idle):
    body = idle.crop(idle.getbbox())
    left, top, right, ground = idle.getbbox()
    width = idle.width + 32
    rng = random.Random(49)
    sparks = [(rng.uniform(-38, 38), rng.uniform(-18, 8), rng.uniform(.12, .41)) for _ in range(16)]
    result = []
    for n in range(21):
        t = n / 20
        drop = smooth((t - .12) / .74)
        lean = math.sin(math.pi * t) * 23
        sprite = body.resize((round(body.width * (1 + drop * .13)), round(body.height * (1 - drop * .70))),
                             Image.Resampling.LANCZOS).rotate(-lean, expand=True, resample=Image.Resampling.BICUBIC)
        stage = Image.new('RGBA', (width, idle.height))
        sprite = alpha(sprite, 1 - smooth((t - .41) / .55))
        center = (left + right) / 2 + 16 + 12 * drop
        stage.alpha_composite(sprite, (round(center - sprite.width / 2), ground - sprite.height))
        draw = ImageDraw.Draw(stage)
        for i, (dx, dy, delay) in enumerate(sparks):
            age = (t - delay) / (1 - delay)
            if 0 < age < 1:
                x, y = center + dx * age, top + body.height * .35 + dy * age + 50 * age * age
                color = (153, 232, 175) if i % 2 else (93, 185, 113)
                draw.polygon([(x-2,y+3),(x+3,y-5),(x+5,y+1)], fill=(*color, round(215 * math.sin(math.pi * age))))
        result.append(stage)
    return result


def difference(a, b):
    alpha_a, alpha_b = a.getchannel('A'), b.getchannel('A')
    diff = ImageChops.difference(alpha_a, alpha_b).histogram()
    return sum(i * n for i, n in enumerate(diff)) / max(
        1, sum(i * n for i, n in enumerate(ImageChops.lighter(alpha_a, alpha_b).histogram())))


def validate(key, frames, durations, action):
    visible = [i for i, f in enumerate(frames) if f.getbbox()]
    if len(durations) != len(frames) or len(set(f.tobytes() for f in frames)) < 3 or not all(d > 0 for d in durations):
        raise ValueError(f'{key}: insufficient poses or invalid timing')
    if visible != list(range(visible[-1] + 1)):
        raise ValueError(f'{key}: empty frame inside playback')
    if action == 'death' and frames[-1].getbbox():
        raise ValueError(f'{key}: departure must clear the stage')
    if action in ('idle', 'walk') and difference(frames[-1], frames[0]) > .37:
        raise ValueError(f'{key}: visible jump at loop seam')


def record(atlases, row, action, frames, durations, idle, source_file, bottom=0, **provenance):
    key = f'{row["id"]}-{action}'
    validate(key, frames, durations, action)
    meta = write_atlas(key, source_file, (frames, durations, (0, 0, *frames[0].size)), output_dir=OUTPUT)
    meta.update(loop=action in ('idle', 'walk'), clearOnEnd=action == 'death',
                battleBodyHeight=idle.height, battleBottom=bottom, **provenance)
    atlases[key] = meta
    row['clips'][action] = key
    print(f'{key}: {len(frames)} frames / {sum(durations)}ms')


def archive_path(source_dir, row, names):
    path = source_dir / names[row['id']]
    if hashlib.sha256(path.read_bytes()).hexdigest() != row['sourceArchiveSha256']:
        raise ValueError(f'{path.name}: does not match the existing asset archive')
    return path


def recover(atlases, row, source_dir):
    cid = row['id']
    meta = atlases[row['clips']['idle']]
    idle = atlas_frames(meta)[0]
    existing = CATALOG / meta['file']
    row.setdefault('actionLabels', {})['death'] = '退场' if row['category'] == 'plant' else '死亡'
    if cid == 'glassjaw-flower':
        frames = glassjaw_departure(idle)
        record(atlases, row, 'death', frames, [54] * len(frames), idle, existing, origin='derived')
        return
    names = {
        'woodland-mushroom': 'mushroom.zip', 'umber-mushroom': 'mushroom-luizmelo.zip',
        'snapping-vine': 'plant-zesh.zip', 'mire-zombie': 'zombie-cethiel.zip',
        'male-cartoon-zombie': 'zombie-couple.zip', 'female-cartoon-zombie': 'zombie-couple.zip',
        'nes-zombie': 'zombie-nes.zip', 'chibi-zombie': 'zombie-stealthix.zip',
    }
    path = archive_path(source_dir, row, names)
    with zipfile.ZipFile(path) as archive:
        if cid == 'chibi-zombie':
            member = 'zombie.png'
            strip_frames = strip(unpack_image(archive, member), 32, 32)
            provenance = archive_metadata(archive, member, row)
            frames, bottom = align(strip_frames[32:40], strip_frames[10:11], idle, pixel=True)
            record(atlases, row, 'walk', frames, [100] * len(frames), idle, existing, bottom,
                   **provenance, sourceFrameStart=32, sourceFrameEnd=40)
            frames, durations = strip_frames[:5], [100] * 5
            reference = strip_frames[10:11]
        else:
            member, frames, durations, reference = authored_take(cid, archive)
            provenance = archive_metadata(archive, member, row)
        frames, bottom = align(frames, reference, idle, row['pixelArt'], match_first='cartoon' in cid or cid=='nes-zombie')
        frames, durations = finish(frames, durations)
        record(atlases, row, 'death', frames, durations, idle, existing, bottom, **provenance)


def archive_metadata(archive, member, row):
    return dict(origin='source', source=row['source'], sourceSha256=hashlib.sha256(archive.read(member)).hexdigest(),
                sourceArchiveSha256=row['sourceArchiveSha256'], sourceArchiveMember=member)


def shell_take(atlases, row, nut):
    for action in ('idle', 'walk', 'attack', 'death'):
        meta = atlases[f'normal-{action}']
        frames = atlas_frames(meta)
        width, height = frames[0].size
        output = []
        for n, body in enumerate(frames):
            progress = n / max(1, len(frames) - 1)
            cycle = math.tau * n / len(frames)
            stage = Image.new('RGBA', (width + 32, height))
            tuck = math.sin(cycle) if action != 'attack' else math.sin(math.pi * progress)
            fall = smooth(progress) if action == 'death' else 0
            shell = nut.rotate(16 - 6 * tuck - 72 * fall, expand=True, resample=Image.Resampling.BICUBIC)
            shell = alpha(shell, 1 - .6 * fall)
            stage.alpha_composite(shell, (round(132 - shell.width / 2 + 25 * fall), round(92 - shell.height + 27 * fall - 2 * tuck)))
            stage.alpha_composite(body, (16, 0))
            output.append(stage)
        duration = meta['durations']
        if action == 'idle':
            idle = output[0]
            idle.crop(idle.getbbox()).save(OUTPUT / 'shell.png', optimize=True)
        if action == 'death':
            output = [idle, Image.blend(idle, output[0], .55), *output]
            output, duration = finish(output, [55, 55, *duration[:-1], 180])
        record(atlases, row, action, output, duration, idle, CATALOG / meta['file'], origin='derived',
               additionalSources=[dict(path='game/assets/nut-atlas.png',
                                       sha256=hashlib.sha256((BASE_PATH.parent / 'nut-atlas.png').read_bytes()).hexdigest())])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archives', type=Path, help='directory containing the original locally cached ZIPs')
    args = parser.parse_args()
    chars = [row for row in read_manifest(CATALOG_PATH) if row['id'] != 'shell']
    atlases = read_manifest(ATLAS_PATH)
    sources = {'woodland-mushroom', 'umber-mushroom', 'snapping-vine', 'glassjaw-flower', 'mire-zombie',
               'chibi-zombie', 'nes-zombie', 'male-cartoon-zombie', 'female-cartoon-zombie'}
    OUTPUT.mkdir(exist_ok=True)
    for row in chars:
        if row['id'] in sources:
            recover(atlases, row, args.archives)
    nut = atlas_frames(read_manifest(BASE_PATH)['nut'], BASE_PATH.parent)[0]
    nut = nut.crop(nut.getbbox())
    nut.thumbnail((51, 55), Image.Resampling.LANCZOS)
    shell = dict(id='shell', name='驮壳僵尸', category='zombie', portrait='recovered-actions/shell.png',
                 facing='left', pixelArt=False, clips={}, source='game/assets/character-catalog/classic-zombies/normal-atlas.png',
                 actionLabels=dict(attack='啃咬', death='倒地脱壳'))
    shell_take(atlases, shell, nut)
    chars.append(shell)
    for path, data in ((CATALOG_PATH, chars), (ATLAS_PATH, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
