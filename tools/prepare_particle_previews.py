"""Bake source particle effects and existing character frames for the plant menu."""

import hashlib
import json
import math
import random
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from functools import cache

from PIL import Image, ImageChops

from prepare_classic_plant_previews import write_atlas
from prepare_classic_zombie_previews import CATALOG, ROOT, read_clip
from prepare_reanim_previews import CLASSIC, ORIGINAL, card, render_clip, resources


PARTICLES = ORIGINAL.parent / 'particles'
OUTPUT = CATALOG / 'particle-previews'
SIZE = (280, 152)
SPRITES = {
    'IMAGE_EXPLOSIONSPUDOW': PARTICLES / 'ExplosionSpudow.png',
    'IMAGE_POTATOMINEFLASH': PARTICLES / 'PotatoMineFlash.png',
    'IMAGE_MINDCONTROL': PARTICLES / 'MindControl.png',
}


@cache
def curve(text):
    points = []
    for number, position in re.findall(r'(\[[^]]+\]|[-\d.]+)(?:,([\d.]+))?', text):
        low, *values = map(float, number.strip('[]').split())
        points.append((float(position) if position else None, low, values[0] if values else low))
    if len(points) < 2:
        return points
    if points[0][0] is None:
        points[0] = (0, *points[0][1:])
    if points[-1][0] is None:
        points[-1] = (100, *points[-1][1:])
    start = 0
    for end, (position, _, _) in enumerate(points[1:], 1):
        if position is None:
            continue
        for index in range(start + 1, end):
            fraction = (index - start) / (end - start)
            points[index] = (points[start][0] + (position - points[start][0]) * fraction, *points[index][1:])
        start = end
    return points


def value(node, name, progress=0, sample=.5, default=0):
    keys = curve(node.findtext(name, ''))
    if not keys:
        return default
    mix = lambda p: p[1] + (p[2] - p[1]) * sample
    if len(keys) == 1 or progress <= keys[0][0]:
        return mix(keys[0])
    for before, after in zip(keys, keys[1:]):
        if progress <= after[0]:
            return mix(before) + (mix(after) - mix(before)) * (progress - before[0]) / (after[0] - before[0])
    return mix(keys[-1])


@cache
def sprite_cells(image_id, row, count):
    resource = resources().get(image_id, {})
    path = SPRITES.get(image_id) or ROOT / resource['path']
    attributes = resource.get('attributes', {})
    with Image.open(path) as original:
        image = original.convert('RGBA')
    width = image.width // int(attributes.get('cols', count))
    height = image.height // int(attributes.get('rows', 1))
    return [image.crop((i * width, row * height, (i + 1) * width, (row + 1) * height)) for i in range(count)], path


@dataclass
class Particle:
    image: Image.Image
    x: float
    y: float
    vx: float
    vy: float
    duration: int
    angle: float
    sample: float
    age: int = 0


def spawn(node, cells, origin, rng, progress, index, count):
    sample = rng.random()
    speed = value(node, 'LaunchSpeed', progress, rng.random()) * .01
    angle = value(node, 'LaunchAngle', progress, rng.random(), default=rng.uniform(0, 360))
    if node.findtext('EmitterType') == 'CircleEvenSpacing':
        angle = 360 * index / max(1, count)
    radians = math.radians(angle)
    dx, dy = math.sin(radians), math.cos(radians)
    radius = value(node, 'EmitterRadius', progress, rng.random())
    x = origin[0] + value(node, 'EmitterOffsetX', progress, rng.random())
    y = origin[1] + value(node, 'EmitterOffsetY', progress, rng.random())
    x += dx * radius + value(node, 'EmitterBoxX', progress, rng.random())
    y += dy * radius + value(node, 'EmitterBoxY', progress, rng.random())
    spin = value(node, 'ParticleSpinAngle', sample=sample)
    if node.findtext('RandomLaunchSpin') == '1':
        spin += rng.uniform(0, 360)
    if node.findtext('AlignLaunchSpin') == '1':
        spin += angle
    duration = max(1, round(value(node, 'ParticleDuration', progress, rng.random(), default=100)))
    return Particle(rng.choice(cells), x, y, dx * speed, dy * speed, duration, spin, sample)


def draw_particle(canvas, node, particle, system_progress):
    progress = 100 * particle.age / particle.duration
    alpha = value(node, 'ParticleAlpha', progress, particle.sample, 1) * value(node, 'SystemAlpha', system_progress, default=1)
    scale = value(node, 'ParticleScale', progress, particle.sample, 1)
    if alpha <= 0 or scale <= 0:
        return
    image = particle.image
    if node.findtext('FullScreen') == '1':
        image = image.resize(canvas.size)
        center = (canvas.width / 2, canvas.height / 2)
    else:
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.Resampling.BILINEAR)
        if particle.angle % 360:
            image = image.rotate(particle.angle, expand=True, resample=Image.Resampling.BICUBIC)
        center = (particle.x, particle.y)
    rgb = [round(255 * value(node, 'Particle' + channel, progress, particle.sample, 1))
           for channel in ('Red', 'Green', 'Blue')]
    tinted = ImageChops.multiply(image, Image.new('RGBA', image.size, (*rgb, 255)))
    tinted.putalpha(image.getchannel('A').point(lambda p: min(255, round(p * alpha))))
    canvas.alpha_composite(tinted, (round(center[0] - image.width / 2), round(center[1] - image.height / 2)))


def advance(node, particle, rng):
    progress = 100 * particle.age / particle.duration
    particle.x += particle.vx
    particle.y += particle.vy
    for field in node.findall('Field'):
        x = value(field, 'X', progress, particle.sample)
        y = value(field, 'Y', progress, particle.sample)
        field_type = field.findtext('FieldType')
        if field_type == 'Friction':
            particle.vx *= 1 - x
            particle.vy *= 1 - y
        elif field_type == 'Acceleration':
            particle.vx += .01 * x
            particle.vy += .01 * y
        elif field_type == 'Shake':
            particle.x += rng.uniform(-x, x)
            particle.y += rng.uniform(-y, y)
    particle.angle += .01 * value(node, 'ParticleSpinSpeed', progress, particle.sample)
    particle.age += 1


def render_effect(path, origin, ticks, target=None):
    # Particle definitions advance in centiseconds. Sample every fourth tick for the atlas.
    root = ET.fromstring('<particle>' + path.read_text(encoding='utf-8-sig') + '</particle>')
    emitters = []
    dependencies = []
    for node in root.findall('Emitter'):
        image_id = node.findtext('Image').upper()
        cells, source = sprite_cells(image_id, int(node.findtext('ImageRow', '0')), int(node.findtext('ImageFrames', '1')))
        dependencies.append(source)
        emitters.append((node, cells, [], 0))
    rng = random.Random(127)
    frames = []
    durations = []
    for tick in range(ticks):
        canvas = Image.new('RGBA', SIZE) if target is None else target.copy()
        for i, (node, cells, particles, launched) in enumerate(emitters):
            system_duration = value(node, 'SystemDuration', default=ticks)
            progress = min(100, 100 * tick / system_duration)
            particles[:] = [p for p in particles if p.age < p.duration and tick < system_duration]
            minimum = int(value(node, 'SpawnMinActive', progress))
            limit = int(value(node, 'SpawnMaxLaunched', progress, default=10000))
            pending = min(minimum - len(particles), limit - launched)
            if tick < system_duration and pending > 0:
                particles.extend(spawn(node, cells, origin, rng, progress, j, pending) for j in range(pending))
                emitters[i] = node, cells, particles, launched + pending
            for particle in particles:
                if tick % 4 == 0:
                    draw_particle(canvas, node, particle, progress)
                advance(node, particle, rng)
        if tick % 4 == 0:
            frames.append(canvas)
            durations.append(min(4, ticks - tick) * 10)
    return (frames, durations, (0, 0, *SIZE)), dependencies


def shot(image, x, y, height):
    bounds = image.getbbox()
    if bounds:
        image = image.crop(bounds)
        image = image.resize((round(image.width * height / image.height), height), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', SIZE)
    canvas.alpha_composite(image, (x - image.width // 2, y - image.height))
    return canvas


def atlas(atlases, character, action, path, clip, start=0, stop=None, dependencies=(), **options):
    key = f'particle-{character["id"]}-{action}'
    meta = write_atlas(key, path, clip, start, stop, output_dir=OUTPUT)
    meta.update(options)
    if dependencies:
        meta['additionalSources'] = [dict(path=p.relative_to(ROOT).as_posix(), sha256=hashlib.sha256(p.read_bytes()).hexdigest())
                                     for p in sorted(set(dependencies))]
    atlases[key] = meta
    character['clips'][action] = key


def update_catalog():
    characters_path = CATALOG / 'characters.json'
    atlases_path = CATALOG / 'atlases.json'
    characters = json.loads(characters_path.read_text(encoding='utf-8'))
    atlases = json.loads(atlases_path.read_text(encoding='utf-8'))
    characters = [c for c in characters if not c['portrait'].startswith('particle-previews/')]
    atlases = {key: clip for key, clip in atlases.items() if not clip['file'].startswith('particle-previews/')}
    OUTPUT.mkdir(exist_ok=True)
    definitions = (
        ('classic-grave-buster', '墓碑吞噬者', 'GraveBuster', '吞噬', 'GraveBusterDie', (140, 116), 52),
        ('classic-hypno-shroom', '魅惑菇', 'HypnoShroom', '魅惑', 'MindControl', (146, 61), 100),
        ('classic-ice-shroom', '寒冰菇', 'IceShroom', '冻结', 'IceTrap', (140, 70), 40),
        ('classic-potato-mine', '土豆地雷', 'PotatoMine', '引爆', 'PotatoMine', (140, 88), 200),
    )
    for character_id, name, folder_name, label, effect, origin, ticks in definitions:
        folder = CLASSIC / 'Plants' / folder_name
        source = PARTICLES / f'{effect}.xml'
        character = card(character_id, name, folder, 'plant', source, output_dir=OUTPUT)
        character['actionLabels'] = dict(attack=label, death='退场')
        if folder_name == 'GraveBuster':
            idle_path = ORIGINAL / 'Gravebuster.reanim'
            idle, indices = render_clip(idle_path, 'anim_idle')
            atlas(atlases, character, 'idle', idle_path, idle, loop=True, reanimTrack='anim_idle',
                  sourceFrameStart=indices[0], sourceFrameEnd=indices[-1] + 1)
        else:
            idle_path = folder / f'{folder_name}.gif'
            idle = read_clip(idle_path)
            atlas(atlases, character, 'idle', idle_path, idle, loop=True)

        if effect == 'GraveBusterDie':
            attack = folder / 'GraveBuster.gif'
            atlas(atlases, character, 'attack', attack, read_clip(attack), nextAction='death')
            departure, dependencies = render_effect(source, origin, ticks)
            split = 0
        elif effect == 'MindControl':
            attack = CLASSIC / 'Zombies/Zombie/ZombieAttack.gif'
            zombie_frames, durations, _ = read_clip(attack)
            plant = shot(idle[0][0], 105, 135, 65)
            attacks = [Image.alpha_composite(plant, shot(frame, 151, 135, 100)) for frame in zombie_frames[:9]]
            atlas(atlases, character, 'attack', attack, (attacks, durations[:9], (0, 0, *SIZE)),
                  dependencies=(idle_path,), nextAction='death')
            target = shot(zombie_frames[8].transpose(Image.Transpose.FLIP_LEFT_RIGHT), 151, 135, 100)
            departure, dependencies = render_effect(source, origin, ticks, target=target)
            dependencies.append(attack)
            split = 0
        else:
            departure, dependencies = render_effect(source, origin, ticks)
            split = 5 if effect == 'IceTrap' else 18
            atlas(atlases, character, 'attack', source, departure, stop=split,
                  dependencies=dependencies, nextAction='death')
        atlas(atlases, character, 'death', source, departure, start=split, dependencies=dependencies, clearOnEnd=True)
        characters.append(character)
    if len({c['id'] for c in characters}) != len(characters):
        raise ValueError('Duplicate preview character IDs')
    for path, data in ((characters_path, characters), (atlases_path, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    update_catalog()
